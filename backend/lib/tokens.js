import crypto from 'node:crypto';
import { query } from '../db/client.js';

// Jetons d'import (portée `import`) : créés une fois via /api/tokens,
// affichés une seule fois, stockés uniquement en empreinte.
export async function createImportToken(userId, name = 'code_academie') {
  const token = `fw_imp_${crypto.randomBytes(32).toString('base64url')}`;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await query(
    `INSERT INTO api_tokens (user_id, name, token_hash, scope) VALUES ($1, $2, $3, 'import')`,
    [userId, name, tokenHash]
  );
  return token;
}

export async function requireImportToken(req, res, next) {
  const bearer = /^Bearer\s+(.+)$/.exec(req.header('Authorization') || '');
  const token = bearer && bearer[1];
  if (!token) return res.status(401).json({ error: 'import token required' });
  try {
    const { rows } = await query(
      `SELECT id, user_id FROM api_tokens
        WHERE token_hash = $1 AND scope = 'import' AND revoked_at IS NULL`,
      [crypto.createHash('sha256').update(token).digest('hex')]
    );
    if (rows.length === 0) return res.status(401).json({ error: 'invalid import token' });
    req.userId = rows[0].user_id;
    req.importTokenId = rows[0].id;
    next();
  } catch (err) {
    next(err);
  }
}
