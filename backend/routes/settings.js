import { Router } from 'express';
import { query } from '../db/client.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      `INSERT INTO user_settings (user_id, new_cards_per_day)
       VALUES ($1, 20)
       ON CONFLICT (user_id) DO NOTHING
       RETURNING new_cards_per_day`,
      [req.userId]
    );
    if (rows.length > 0) return res.json({ new_cards_per_day: rows[0].new_cards_per_day });
    const existing = await query(
      'SELECT new_cards_per_day FROM user_settings WHERE user_id = $1',
      [req.userId]
    );
    res.json(existing.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.put('/', async (req, res, next) => {
  const value = Number(req.body?.new_cards_per_day);
  if (!Number.isInteger(value) || value < 0 || value > 500) {
    return res.status(400).json({ error: 'new_cards_per_day must be an integer between 0 and 500' });
  }
  try {
    await query(
      `INSERT INTO user_settings (user_id, new_cards_per_day)
       VALUES ($1, $2)
       ON CONFLICT (user_id)
       DO UPDATE SET new_cards_per_day = EXCLUDED.new_cards_per_day, updated_at = NOW()`,
      [req.userId, value]
    );
    res.json({ new_cards_per_day: value });
  } catch (err) {
    next(err);
  }
});

export default router;
