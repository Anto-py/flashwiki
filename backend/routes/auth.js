import { Router } from 'express';
import {
  findUserByCredentials,
  createSession,
  destroySession,
  requireAuth,
} from '../lib/auth.js';

const router = Router();

router.post('/login', async (req, res, next) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' ||
      username.length === 0 || password.length === 0) {
    return res.status(400).json({ error: 'username and password required' });
  }
  try {
    const user = await findUserByCredentials(username.trim().toLowerCase(), password);
    if (!user) return res.status(401).json({ error: 'invalid credentials' });
    const token = await createSession(user.id);
    res.json({ ok: true, token, username: user.username });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const header = req.header('X-Auth-Token') || '';
    const bearer = /^Bearer\s+(.+)$/.exec(req.header('Authorization') || '');
    await destroySession(header || (bearer && bearer[1]) || '');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
