import { Router } from 'express';
import { query } from '../db/client.js';
import { THEME_SQL } from '../lib/themes.js';

const router = Router();

router.get('/', async (req, res, next) => {
  const paquet = typeof req.query.paquet === 'string' && /^[a-z0-9][a-z0-9-_]{0,49}$/.test(req.query.paquet)
    ? req.query.paquet
    : null;

  try {
    // Résolution du paquet demandé (null = tous les paquets du compte)
    let deck = null;
    if (paquet) {
      const deckRes = await query(
        'SELECT id, slug, name FROM decks WHERE user_id = $1 AND slug = $2',
        [req.userId, paquet]
      );
      if (deckRes.rows.length === 0) {
        return res.status(404).json({ error: 'paquet inconnu' });
      }
      deck = deckRes.rows[0];
    }
    const deckFilter = deck ? 'AND deck_id = $2' : '';
    const deckParams = deck ? [req.userId, deck.id] : [req.userId];

    const settingsRes = await query(
      'SELECT new_cards_per_day FROM user_settings WHERE user_id = $1',
      [req.userId]
    );
    const newCardsPerDay = settingsRes.rows[0]?.new_cards_per_day ?? 20;

    const dueRes = await query(
      `SELECT COUNT(*)::int AS count FROM cards
        WHERE user_id = $1 AND state != 'new' AND due_date <= NOW() ${deckFilter}`,
      deckParams
    );
    const dueCount = dueRes.rows[0].count;

    const introRes = await query(
      `SELECT COUNT(DISTINCT rl.card_id)::int AS count
         FROM review_log rl
         JOIN cards c ON c.id = rl.card_id
        WHERE rl.user_id = $1
          ${deck ? 'AND c.deck_id = $2' : ''}
          AND rl.reviewed_at::date = CURRENT_DATE
          AND rl.id = (SELECT MIN(id) FROM review_log rl2 WHERE rl2.card_id = rl.card_id)`,
      deckParams
    );
    const introducedToday = introRes.rows[0].count;
    const newQuotaLeft = Math.max(0, newCardsPerDay - introducedToday);

    const newInStockRes = await query(
      `SELECT COUNT(*)::int AS count FROM cards WHERE user_id = $1 AND state = 'new' ${deckFilter}`,
      deckParams
    );
    const newInStock = newInStockRes.rows[0].count;
    const newAvailable = Math.min(newQuotaLeft, newInStock);

    const aheadRes = await query(
      `SELECT COUNT(*)::int AS count FROM cards
        WHERE user_id = $1 AND state != 'new' AND due_date > NOW() ${deckFilter}`,
      deckParams
    );
    const aheadCount = aheadRes.rows[0].count;

    const totalAvailable = dueCount + newAvailable;
    const estimatedMinutes = Math.round((totalAvailable * 15) / 60);

    const weekRes = await query(
      `SELECT DISTINCT reviewed_at::date AS d
         FROM review_log
        WHERE user_id = $1
          AND reviewed_at >= date_trunc('week', CURRENT_DATE)`,
      [req.userId]
    );
    const reviewedDates = new Set(weekRes.rows.map((r) => r.d.toISOString().slice(0, 10)));
    const weekStart = new Date();
    const day = (weekStart.getDay() + 6) % 7;
    weekStart.setDate(weekStart.getDate() - day);
    const daysReviewedThisWeek = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + i);
      daysReviewedThisWeek.push(reviewedDates.has(d.toISOString().slice(0, 10)));
    }

    const themesRes = await query(
      `SELECT ${THEME_SQL} AS theme,
              COUNT(*) FILTER (WHERE state != 'new' AND due_date <= NOW())::int AS due,
              COUNT(*)::int AS total
         FROM cards
        WHERE user_id = $1 ${deckFilter}
        GROUP BY theme
        ORDER BY due DESC, theme ASC`,
      deckParams
    );

    const decksRes = await query(
      `SELECT d.slug, d.name,
              COUNT(c.*) FILTER (WHERE c.state != 'new' AND c.due_date <= NOW())::int AS due,
              COUNT(c.*)::int AS total
         FROM decks d
         LEFT JOIN cards c ON c.deck_id = d.id AND c.user_id = $1
        WHERE d.user_id = $1
        GROUP BY d.id
        ORDER BY d.id`,
      [req.userId]
    );

    res.json({
      due_count: dueCount,
      new_available: newAvailable,
      ahead_count: aheadCount,
      estimated_minutes: estimatedMinutes,
      days_reviewed_this_week: daysReviewedThisWeek,
      themes: themesRes.rows,
      decks: decksRes.rows,
      selected_deck: deck ? deck.slug : null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
