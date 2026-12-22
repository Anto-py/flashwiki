import crypto from 'node:crypto';
import { query } from '../db/client.js';

// Jetons d'API : créés une fois via /api/tokens, affichés une seule fois,
// stockés uniquement en empreinte. Deux portées :
// - `import` : écrit les cartes d'un paquet (code_academie) ;
// - `lecture` : lit seulement les compteurs de cartes dues (routine Morning).
export const SCOPES = { import: 'fw_imp_', lecture: 'fw_lec_' };

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export async function createToken(userId, scope, name) {
  if (!SCOPES[scope]) throw new Error(`unknown token scope ${scope}`);
  const token = `${SCOPES[scope]}${crypto.randomBytes(32).toString('base64url')}`;
  await query(
    `INSERT INTO api_tokens (user_id, name, token_hash, scope) VALUES ($1, $2, $3, $4)`,
    [userId, name, sha256(token), scope]
  );
  return token;
}

export function createImportToken(userId, name = 'code_academie') {
  return createToken(userId, 'import', name);
}

function requireToken(scope) {
  return async function (req, res, next) {
    const bearer = /^Bearer\s+(.+)$/.exec(req.header('Authorization') || '');
    const token = bearer && bearer[1];
    if (!token) return res.status(401).json({ error: `${scope} token required` });
    try {
      const { rows } = await query(
        `SELECT id, user_id FROM api_tokens
          WHERE token_hash = $1 AND scope = $2 AND revoked_at IS NULL`,
        [sha256(token), scope]
      );
      // Longueur et début de ce qui a été reçu : de quoi diagnostiquer un secret
      // mal posé (valeur collée de travers, préfixe doublé) sans livrer un jeton.
      if (rows.length === 0) {
        return res.status(401).json({
          error: `invalid ${scope} token`,
          received: { length: token.length, start: token.slice(0, 7) },
        });
      }
      req.userId = rows[0].user_id;
      req.tokenId = rows[0].id;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireImportToken = requireToken('import');
export const requireReadToken = requireToken('lecture');
