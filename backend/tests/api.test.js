// Tests d'intégration de l'API, contre une base jetable locale.
// La base flash_wiki_test est recréée à chaque run : rien n'y survit, et
// ni flash_wiki_dev ni la production ne sont touchées.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, '..');
const TEST_DB = process.env.TEST_DATABASE_URL
  ?? 'postgres://antoninbareau@localhost:5432/flash_wiki_test';
const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;

const ALICE = { username: 'alice', password: 'mot-de-passe-alice' };
const BOB = { username: 'bob', password: 'mot-de-passe-bob' };

let server;
const admin = new pg.Client({ connectionString: TEST_DB });

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}$${crypto.scryptSync(plain, salt, 64).toString('hex')}`;
}

async function resetSchema() {
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const dir = path.join(backendDir, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    await admin.query(fs.readFileSync(path.join(dir, file), 'utf8'));
  }
}

async function seedUsers() {
  await admin.query(
    `INSERT INTO users (username, password_hash) VALUES ($1, $2), ($3, $4)`,
    [ALICE.username, hashPassword(ALICE.password), BOB.username, hashPassword(BOB.password)]
  );
  // Chaque compte reçoit son paquet vault (le compte 1 l'a déjà via la migration).
  await admin.query(
    `INSERT INTO decks (user_id, slug, name)
     SELECT id, 'vault', 'Wiki' FROM users
     ON CONFLICT (user_id, slug) DO NOTHING`
  );
  // Compte 2 : sa carte personnelle dans son paquet vault.
  await admin.query(
    `INSERT INTO cards (user_id, deck_id, source_file, type, front, back, state)
     SELECT u.id, d.id, 'Memoire/_wiki/test/bob-1', 'recto_verso', 'question bob', 'réponse bob', 'review'
       FROM users u, decks d
      WHERE u.username = 'bob' AND d.slug = 'vault' AND d.user_id = u.id`
  );
}

async function waitForServer(timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // pas encore prêt
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Le serveur de test n’a pas démarré à temps');
}

async function login(user) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: user.username, password: user.password }),
  });
  return res;
}

before(async () => {
  await admin.connect();
  await resetSchema();
  await seedUsers();
  server = spawn(process.execPath, ['server.js'], {
    cwd: backendDir,
    env: { ...process.env, DATABASE_URL: TEST_DB, PORT: String(PORT), NODE_ENV: 'test' },
    stdio: 'ignore',
  });
  await waitForServer();
});

after(async () => {
  if (server) server.kill();
  await admin.end();
});

test('health répond 200 sans authentification', async () => {
  const res = await fetch(`${BASE}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
});

test('les routes /api hors login exigent une session', async () => {
  const res = await fetch(`${BASE}/api/dashboard`);
  assert.equal(res.status, 401);
});

test('login refusé avec un mauvais mot de passe', async () => {
  const res = await login({ username: ALICE.username, password: 'mauvais' });
  assert.equal(res.status, 401);
});

test('login refusé avec un identifiant inconnu', async () => {
  const res = await login({ username: 'inconnu', password: 'x' });
  assert.equal(res.status, 401);
});

test('les comptes sont isolés en lecture et en écriture', async () => {
  const res = await login(ALICE);
  assert.equal(res.status, 200);
  const { token } = await res.json();
  const auth = { 'X-Auth-Token': token };

  const dash = await (await fetch(`${BASE}/api/dashboard`, { headers: auth })).json();
  assert.equal(dash.due_count, 0, 'le compte alice ne doit voir aucune carte');

  // Alice ne peut pas noter la carte de Bob (id récupéré en base).
  const { rows } = await admin.query(
    `SELECT c.id FROM cards c JOIN users u ON u.id = c.user_id WHERE u.username = 'bob'`
  );
  const bobCardId = rows[0].id;
  const rate = await fetch(`${BASE}/api/session/cards/${bobCardId}/rate`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 3 }),
  });
  assert.equal(rate.status, 404);
});

test('import par jeton : création puis mise à jour idempotente', async () => {
  // Bob émet un jeton d'import avec ses identifiants.
  const tokenRes = await fetch(`${BASE}/api/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: BOB.username, password: BOB.password, name: 'test' }),
  });
  assert.equal(tokenRes.status, 201);
  const { token: importToken } = await tokenRes.json();
  assert.match(importToken, /^fw_imp_/);

  const payload = {
    deck_name: 'Code Académie',
    cards: [
      { external_id: 'python-1-1/memo/1', theme: 'Fonctions', type: 'recto_verso', front: 'question 1', back: 'réponse 1' },
      { external_id: 'python-1-1/glossaire/variable', theme: 'Fonctions', type: 'recto_verso', front: 'variable', back: 'nom attaché à une valeur' },
    ],
  };
  const put = () =>
    fetch(`${BASE}/api/decks/code_academie/cards`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${importToken}` },
      body: JSON.stringify(payload),
    });

  const first = await put();
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json().then((r) => ({ created: r.created, updated: r.updated })), { created: 2, updated: 0 });

  // Texte modifié : mise à jour, pas de doublon.
  payload.cards[0].front = 'question 1 reformulée';
  const second = await put();
  assert.deepEqual(await second.json().then((r) => ({ created: r.created, updated: r.updated })), { created: 0, updated: 2 });

  const { rows } = await admin.query(
    `SELECT COUNT(*)::int AS n FROM cards c
       JOIN decks d ON d.id = c.deck_id
       JOIN users u ON u.id = c.user_id
      WHERE d.slug = 'code_academie' AND u.username = 'bob'`
  );
  assert.equal(rows[0].n, 2);
});

test('ré-import : le texte change, l’état FSRS est conservé', async () => {
  const tokenRes = await fetch(`${BASE}/api/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: BOB.username, password: BOB.password }),
  });
  const { token } = await tokenRes.json();
  const put = (front) =>
    fetch(`${BASE}/api/decks/code_academie/cards`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        deck_name: 'Code Académie',
        cards: [{ external_id: 'python-1-1/memo/fsrs', theme: 'Fonctions', type: 'recto_verso', front, back: 'verso' }],
      }),
    });

  await put('question originale');
  const { rows } = await admin.query(
    `SELECT c.id FROM cards c JOIN decks d ON d.id = c.deck_id
     WHERE d.slug = 'code_academie' AND c.external_id = 'python-1-1/memo/fsrs'`
  );
  const cardId = rows[0].id;

  // Bob se connecte et note la carte.
  const loginRes = await login(BOB);
  const { token: sessionToken } = await loginRes.json();
  const rateRes = await fetch(`${BASE}/api/session/cards/${cardId}/rate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Auth-Token': sessionToken },
    body: JSON.stringify({ rating: 3 }),
  });
  assert.equal(rateRes.status, 200);

  const before = await admin.query('SELECT stability, reps FROM cards WHERE id = $1', [cardId]);
  await put('question reformulée');
  const after = await admin.query('SELECT stability, reps, front FROM cards WHERE id = $1', [cardId]);
  assert.equal(after.rows[0].front, 'question reformulée');
  assert.equal(Number(after.rows[0].stability), Number(before.rows[0].stability));
  assert.equal(after.rows[0].reps, before.rows[0].reps);
});

test('le jeton d’import n’ouvre pas les routes de session', async () => {
  const tokenRes = await fetch(`${BASE}/api/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: ALICE.username, password: ALICE.password }),
  });
  const { token } = await tokenRes.json();
  const res = await fetch(`${BASE}/api/dashboard`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 401);
});

test('une session révoquée par logout est refusée ensuite', async () => {
  const res = await login(ALICE);
  const { token } = await res.json();
  const out = await fetch(`${BASE}/api/auth/logout`, {
    method: 'POST',
    headers: { 'X-Auth-Token': token },
  });
  assert.equal(out.status, 200);
  const after = await fetch(`${BASE}/api/dashboard`, { headers: { 'X-Auth-Token': token } });
  assert.equal(after.status, 401);
});

test('replace_prefix : remplace les cartes d’une leçon, historique compris, sans toucher aux autres', async () => {
  const tokenRes = await fetch(`${BASE}/api/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: BOB.username, password: BOB.password }),
  });
  const { token } = await tokenRes.json();
  const put = (body) =>
    fetch(`${BASE}/api/decks/code_academie/cards`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ deck_name: 'Code Académie', ...body }),
    });
  const carte = (external_id) => ({ external_id, theme: 'Fonctions', type: 'recto_verso', front: external_id, back: 'verso' });

  // Anciennes cartes de deux leçons, dont une notée (historique présent).
  await put({ cards: [carte('python-9-1/memo/1'), carte('python-9-1/memo/2'), carte('python-9-2/memo/1')] });
  const { rows } = await admin.query(`SELECT id FROM cards WHERE external_id = 'python-9-1/memo/1'`);
  const loginRes = await login(BOB);
  const { token: sessionToken } = await loginRes.json();
  const rate = await fetch(`${BASE}/api/session/cards/${rows[0].id}/rate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Auth-Token': sessionToken },
    body: JSON.stringify({ rating: 3 }),
  });
  assert.equal(rate.status, 200);

  // Nouvelles cartes de la leçon 9-1, identifiants stables.
  const res = await put({
    replace_prefix: 'python-9-1/',
    cards: [carte('python-9-1/print-return'), carte('python-9-1/memo/2')],
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual({ created: body.created, updated: body.updated, removed: body.removed }, { created: 1, updated: 1, removed: 1 });

  const ids = await admin.query(
    `SELECT external_id FROM cards WHERE external_id LIKE 'python-9-%' ORDER BY external_id`
  );
  assert.deepEqual(ids.rows.map((r) => r.external_id), ['python-9-1/memo/2', 'python-9-1/print-return', 'python-9-2/memo/1']);
  const log = await admin.query('SELECT COUNT(*)::int AS n FROM review_log WHERE card_id = $1', [rows[0].id]);
  assert.equal(log.rows[0].n, 0);
});

test('replace_prefix : une carte hors du préfixe est refusée', async () => {
  const tokenRes = await fetch(`${BASE}/api/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: BOB.username, password: BOB.password }),
  });
  const { token } = await tokenRes.json();
  const res = await fetch(`${BASE}/api/decks/code_academie/cards`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      replace_prefix: 'python-9-1/',
      cards: [{ external_id: 'python-9-2/x', theme: 'T', type: 'recto_verso', front: 'a', back: 'b' }],
    }),
  });
  assert.equal(res.status, 400);
});

async function readToken(user) {
  const res = await fetch(`${BASE}/api/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: user.username, password: user.password, scope: 'lecture' }),
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.scope, 'lecture');
  assert.match(body.token, /^fw_lec_/);
  return body.token;
}

test('jeton lecture : compteurs de cartes dues du seul compte, sans texte de carte', async () => {
  const bob = await admin.query(`SELECT id FROM users WHERE username = 'bob'`);
  const bobId = bob.rows[0].id;
  // Une carte due hier et une carte due demain dans le paquet vault de Bob.
  await admin.query(
    `INSERT INTO cards (user_id, deck_id, source_file, type, front, back, state, due_date)
     SELECT $1, d.id, 'Memoire/_wiki/test/bob-due', 'recto_verso', 'q', 'r', 'review', v.due
       FROM decks d, (VALUES (NOW() - interval '1 day'), (NOW() + interval '1 day')) AS v(due)
      WHERE d.user_id = $1 AND d.slug = 'vault'`,
    [bobId]
  );
  const expected = await admin.query(
    `SELECT COUNT(*)::int AS n FROM cards
      WHERE user_id = $1 AND state != 'new' AND due_date <= NOW()`,
    [bobId]
  );
  const token = await readToken(BOB);
  const res = await fetch(`${BASE}/api/decks/due`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.due, expected.rows[0].n);
  assert.ok(body.due >= 1);
  assert.ok(body.decks.length >= 1);
  for (const deck of body.decks) {
    assert.deepEqual(Object.keys(deck).sort(), ['due', 'name', 'slug']);
  }
  assert.equal(body.decks.reduce((s, d) => s + d.due, 0), body.due);
});

test('jeton lecture : n’ouvre ni les routes de session ni l’import', async () => {
  const token = await readToken(ALICE);
  const dash = await fetch(`${BASE}/api/dashboard`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(dash.status, 401);
  const imp = await fetch(`${BASE}/api/decks/code_academie/cards`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ cards: [{ external_id: 'x', theme: 'T', type: 'recto_verso', front: 'a', back: 'b' }] }),
  });
  assert.equal(imp.status, 401);
});

test('/api/decks/due refuse une session et un jeton d’import', async () => {
  const session = (await (await login(ALICE)).json()).token;
  const bySession = await fetch(`${BASE}/api/decks/due`, { headers: { Authorization: `Bearer ${session}` } });
  assert.equal(bySession.status, 401);
  const tokenRes = await fetch(`${BASE}/api/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: ALICE.username, password: ALICE.password }),
  });
  const { token: importToken } = await tokenRes.json();
  const byImport = await fetch(`${BASE}/api/decks/due`, { headers: { Authorization: `Bearer ${importToken}` } });
  assert.equal(byImport.status, 401);
  const anonymous = await fetch(`${BASE}/api/decks/due`);
  assert.equal(anonymous.status, 401);
});

test('POST /api/tokens refuse une portée inconnue', async () => {
  const res = await fetch(`${BASE}/api/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: ALICE.username, password: ALICE.password, scope: 'admin' }),
  });
  assert.equal(res.status, 400);
});

test('jeton refusé : la réponse dit la longueur et le début de ce qui a été reçu', async () => {
  const res = await fetch(`${BASE}/api/decks/due`, { headers: { Authorization: 'Bearer Bearer fw_lec_inconnu' } });
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.error, 'invalid lecture token');
  assert.deepEqual(body.received, { length: 'Bearer fw_lec_inconnu'.length, start: 'Bearer ' });
});
