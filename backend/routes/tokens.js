import { Router } from 'express';
import { findUserByCredentials } from '../lib/auth.js';
import { createImportToken } from '../lib/tokens.js';

const router = Router();

// Émet un jeton d'import. Identifiants à chaque appel : le jeton n'est
// affiché qu'une fois et ne peut pas être regénéré « reconnecté ».
router.post('/', async (req, res, next) => {
  const { username, password, name } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' ||
      username.length === 0 || password.length === 0) {
    return res.status(400).json({ error: 'username and password required' });
  }
  try {
    const user = await findUserByCredentials(username.trim().toLowerCase(), password);
    if (!user) return res.status(401).json({ error: 'invalid credentials' });
    const token = await createImportToken(user.id, typeof name === 'string' && name.trim() ? name.trim() : 'code_academie');
    res.status(201).json({ token, scope: 'import' });
  } catch (err) {
    next(err);
  }
});

export default router;
