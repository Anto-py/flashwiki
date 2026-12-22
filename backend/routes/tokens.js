import { Router } from 'express';
import { findUserByCredentials } from '../lib/auth.js';
import { createToken, SCOPES } from '../lib/tokens.js';

const router = Router();
const DEFAULT_NAMES = { import: 'code_academie', lecture: 'morning' };

// Émet un jeton d'API, portée `import` par défaut, ou `lecture`.
// Identifiants à chaque appel : le jeton n'est affiché qu'une fois et ne
// peut pas être regénéré « reconnecté ».
router.post('/', async (req, res, next) => {
  const { username, password, name, scope = 'import' } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' ||
      username.length === 0 || password.length === 0) {
    return res.status(400).json({ error: 'username and password required' });
  }
  if (typeof scope !== 'string' || !Object.hasOwn(SCOPES, scope)) {
    return res.status(400).json({ error: `scope must be one of ${Object.keys(SCOPES).join(', ')}` });
  }
  try {
    const user = await findUserByCredentials(username.trim().toLowerCase(), password);
    if (!user) return res.status(401).json({ error: 'invalid credentials' });
    const label = typeof name === 'string' && name.trim() ? name.trim() : DEFAULT_NAMES[scope];
    const token = await createToken(user.id, scope, label);
    res.status(201).json({ token, scope });
  } catch (err) {
    next(err);
  }
});

export default router;
