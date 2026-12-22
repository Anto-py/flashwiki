import { Router } from 'express';
import { pool, query } from '../db/client.js';
import { requireAuth } from '../lib/auth.js';
import { requireImportToken, requireReadToken } from '../lib/tokens.js';
import { recomputeIntroOrder } from '../lib/shuffle.js';

const router = Router();
const MAX_CARDS = 500;

const SLUG_RE = /^[a-z0-9][a-z0-9-_]{0,49}$/;
const TYPES = new Set(['recto_verso', 'cloze']);

// Liste des paquets du compte courant (compteurs de dues inclus).
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT d.slug, d.name,
              COUNT(c.*) FILTER (WHERE c.state != 'new' AND c.due_date <= NOW())::int AS due,
              COUNT(c.*)::int AS total
         FROM decks d
         LEFT JOIN cards c ON c.deck_id = d.id
        WHERE d.user_id = $1
        GROUP BY d.id
        ORDER BY d.id`,
      [req.userId]
    );
    res.json({ decks: rows });
  } catch (err) {
    next(err);
  }
});

// Cartes dues du compte, pour un jeton `lecture` (routine Morning) : des
// compteurs seulement, jamais le texte d'une carte. Même définition que
// l'accueil : carte déjà vue dont l'échéance est passée.
router.get('/due', requireReadToken, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT d.slug, d.name,
              COUNT(c.*) FILTER (WHERE c.state != 'new' AND c.due_date <= NOW())::int AS due
         FROM decks d
         LEFT JOIN cards c ON c.deck_id = d.id AND c.user_id = $1
        WHERE d.user_id = $1
        GROUP BY d.id
        ORDER BY d.id`,
      [req.userId]
    );
    res.json({ due: rows.reduce((sum, d) => sum + d.due, 0), decks: rows, at: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

// Import de paquets depuis une app externe (code_academie).
// Upsert par (deck_id, external_id) : le texte est mis à jour, l'état FSRS
// (stabilité, difficulté, échéance, répétitions) est préservé.
router.put('/:slug/cards', requireImportToken, async (req, res, next) => {
  const slug = String(req.params.slug || '');
  if (!SLUG_RE.test(slug)) {
    return res.status(400).json({ error: 'invalid deck slug' });
  }
  const { deck_name, cards, replace_prefix } = req.body || {};
  if (!Array.isArray(cards) || cards.length === 0) {
    return res.status(400).json({ error: 'cards must be a non-empty array' });
  }
  // replace_prefix (facultatif) : les cartes du paquet dont l'external_id
  // commence par ce préfixe et qui sont absentes de l'envoi sont supprimées,
  // historique de révision compris. Sert à remplacer les cartes d'une leçon.
  let prefix = null;
  if (replace_prefix !== undefined) {
    if (typeof replace_prefix !== 'string' || !replace_prefix.trim() || replace_prefix.length > 200) {
      return res.status(400).json({ error: 'replace_prefix must be a non-empty string (max 200 chars)' });
    }
    prefix = replace_prefix;
  }
  if (cards.length > MAX_CARDS) {
    return res.status(400).json({ error: `too many cards (max ${MAX_CARDS})` });
  }

  const cleaned = [];
  for (const [i, c] of cards.entries()) {
    const externalId = typeof c?.external_id === 'string' ? c.external_id.trim() : '';
    const theme = (typeof c?.theme === 'string' ? c.theme : '').replaceAll('/', '-').trim().slice(0, 120) || 'autres';
    const type = c?.type;
    const front = typeof c?.front === 'string' ? c.front.trim() : '';
    const back = typeof c?.back === 'string' ? c.back.trim() : '';
    const explanation = typeof c?.explanation === 'string' && c.explanation.trim() ? c.explanation.trim() : null;

    const errs = [];
    if (!externalId || externalId.length > 200) errs.push('external_id required (max 200 chars)');
    if (!TYPES.has(type)) errs.push("type must be 'recto_verso' or 'cloze'");
    if (!front) errs.push('front required');
    if (!back) errs.push('back required');
    // Un préfixe ne doit couvrir que les cartes qu'il remplace.
    if (prefix !== null && !externalId.startsWith(prefix)) errs.push('external_id outside replace_prefix');
    if (errs.length) {
      return res.status(400).json({ error: `card ${i}: ${errs.join('; ')}` });
    }
    cleaned.push({ external_id: externalId, theme, type, front, back, explanation });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const deckRes = await client.query(
      `INSERT INTO decks (user_id, slug, name)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, slug)
       DO UPDATE SET name = COALESCE(NULLIF($3, ''), decks.name)
       RETURNING id`,
      [req.userId, slug, typeof deck_name === 'string' ? deck_name.trim() : '']
    );
    const deckId = deckRes.rows[0].id;

    let created = 0;
    let updated = 0;
    for (const c of cleaned) {
      const sourceFile = `CodeAcademie/${c.theme}/${c.external_id}`;
      const result = await client.query(
        `INSERT INTO cards (user_id, deck_id, external_id, source_file, type, front, back, explanation, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'manual')
         ON CONFLICT (deck_id, external_id) WHERE external_id IS NOT NULL
         DO UPDATE SET
           front = EXCLUDED.front,
           back = EXCLUDED.back,
           explanation = EXCLUDED.explanation,
           type = EXCLUDED.type,
           source_file = EXCLUDED.source_file
         RETURNING (xmax = 0) AS inserted`,
        [req.userId, deckId, c.external_id, sourceFile, c.type, c.front, c.back, c.explanation]
      );
      if (result.rows[0].inserted) created += 1;
      else updated += 1;
    }

    let removed = 0;
    if (prefix !== null) {
      const kept = cleaned.map((c) => c.external_id);
      const stale = `SELECT id FROM cards
                      WHERE user_id = $1 AND deck_id = $2
                        AND starts_with(external_id, $3)
                        AND NOT (external_id = ANY($4::text[]))`;
      const params = [req.userId, deckId, prefix, kept];
      // review_log n'est pas en cascade : l'historique part d'abord.
      await client.query(`DELETE FROM review_log WHERE card_id IN (${stale})`, params);
      const del = await client.query(`DELETE FROM cards WHERE id IN (${stale})`, params);
      removed = del.rowCount;
    }

    await client.query('COMMIT');
    await recomputeIntroOrder(req.userId).catch(() => {});
    res.json({ deck_id: deckId, created, updated, removed });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

export default router;
