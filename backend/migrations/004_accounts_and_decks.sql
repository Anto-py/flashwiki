-- Comptes multiples, sessions opaques, paquets (decks) et import par jeton.
-- Idempotente : rejouable sans erreur. Le contenu de production est préservé :
-- compte 1 = compte historique (mot de passe repris de user_settings).

-- 1. Comptes --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Reprise du compte 1 (colonne abandonnée plus bas ; sauté si déjà migré)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'user_settings' AND column_name = 'password_hash') THEN
    INSERT INTO users (id, username, password_hash)
      SELECT 1, 'antonin', password_hash FROM user_settings WHERE id = 1
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

SELECT setval(pg_get_serial_sequence('users', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM users), 1));

-- 2. Sessions opaques -------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Paquets ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS decks (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, slug)
);

INSERT INTO decks (id, user_id, slug, name) VALUES (1, 1, 'vault', 'Wiki')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('decks', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM decks), 1));

-- 4. Colonnes par compte et par paquet --------------------------------------
ALTER TABLE cards ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id);
ALTER TABLE cards ADD COLUMN IF NOT EXISTS deck_id INTEGER NOT NULL DEFAULT 1 REFERENCES decks(id);
ALTER TABLE cards ADD COLUMN IF NOT EXISTS external_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS cards_deck_external_id
  ON cards (deck_id, external_id) WHERE external_id IS NOT NULL;

ALTER TABLE review_log ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id);
ALTER TABLE wiki_files ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id);

ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS user_id INTEGER;
UPDATE user_settings SET user_id = 1 WHERE user_id IS NULL;
ALTER TABLE user_settings ALTER COLUMN user_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS user_settings_user_key ON user_settings (user_id);

-- Le mot de passe vit désormais dans users ; la colonne historique est abandonnée.
ALTER TABLE user_settings DROP COLUMN IF EXISTS password_hash;

-- 5. Jetons d'import (étape 9, posés ici pour que le schéma soit complet) ---
CREATE TABLE IF NOT EXISTS api_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  scope TEXT NOT NULL DEFAULT 'import',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS api_tokens_user_id ON api_tokens (user_id);
