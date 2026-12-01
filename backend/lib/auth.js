import crypto from 'node:crypto';
import { query } from '../db/client.js';

export function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}$${hash}`;
}

export function verifyPassword(plain, stored) {
  if (!stored || typeof stored !== 'string' || !stored.includes('$')) return false;
  const [salt, hashHex] = stored.split('$');
  const computed = crypto.scryptSync(plain, salt, 64).toString('hex');
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(hashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export async function findUserByCredentials(username, password) {
  const { rows } = await query('SELECT id, username, password_hash FROM users WHERE username = $1', [username]);
  const user = rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) return null;
  return user;
}

export async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await query('INSERT INTO sessions (token_hash, user_id) VALUES ($1, $2)', [sha256(token), userId]);
  return token;
}

export async function destroySession(token) {
  await query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

export async function requireAuth(req, res, next) {
  const header = req.header('X-Auth-Token') || '';
  const bearer = /^Bearer\s+(.+)$/.exec(req.header('Authorization') || '');
  const token = header || (bearer && bearer[1]) || '';
  if (!token) return res.status(401).json({ error: 'auth required' });
  try {
    const { rows } = await query(
      'SELECT user_id FROM sessions WHERE token_hash = $1',
      [sha256(token)]
    );
    if (rows.length === 0) return res.status(401).json({ error: 'invalid token' });
    req.userId = rows[0].user_id;
    next();
  } catch (err) {
    next(err);
  }
}
