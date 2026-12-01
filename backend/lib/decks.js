import { query } from '../db/client.js';

// Paquet par défaut d'un compte : `vault` (alimenté par /flash_sync).
export async function getDefaultDeckId(userId) {
  const { rows } = await query(
    `INSERT INTO decks (user_id, slug, name) VALUES ($1, 'vault', 'Wiki')
     ON CONFLICT (user_id, slug) DO UPDATE SET slug = EXCLUDED.slug
     RETURNING id`,
    [userId]
  );
  return rows[0].id;
}

export async function findDeckBySlug(userId, slug) {
  const { rows } = await query(
    'SELECT id, slug, name FROM decks WHERE user_id = $1 AND slug = $2',
    [userId, slug]
  );
  return rows[0] ?? null;
}

export async function upsertDeck(userId, slug, name) {
  const { rows } = await query(
    `INSERT INTO decks (user_id, slug, name) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, slug)
     DO UPDATE SET name = COALESCE(NULLIF(EXCLUDED.name, ''), decks.name)
     RETURNING id`,
    [userId, slug, name]
  );
  return rows[0].id;
}
