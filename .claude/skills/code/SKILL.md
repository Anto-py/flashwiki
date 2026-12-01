---
name: code
description: "Écrire ou modifier du code applicatif dans flash_wiki (Express + React JSX, SQL brut). À utiliser dès qu'il s'agit d'implémenter une fonctionnalité, corriger un comportement ou retoucher un fichier de backend/ ou frontend/src/. Impose la clôture par npm run verify."
---

# Code (flash_wiki)

Les règles métier, les décisions d'architecture et les interdits font foi dans `AGENTS.md`, à la racine (stack, tables, routes, pièges Postgres 16, workflow d'usage). Cette skill porte la manière de travailler, pas les règles du produit : elle ne les répète pas.

## 0. Avant d'écrire
- Reformuler en une phrase ce qui va être fait et dans quels fichiers.
- Chercher l'existant avant d'écrire du neuf.
- Si la demande a plusieurs lectures valables, poser la question.
- Écrire le minimum qui résout le problème.
- Sur du code existant, ne toucher que ce que la tâche exige.

## 1. Où va quoi

| Dossier | Contenu |
|---|---|
| `backend/routes/` | Routes Express, une ressource par fichier |
| `backend/lib/` | Logique hors HTTP (auth, FSRS, shuffle) |
| `backend/migrations/` | SQL idempotent, rejoué à chaque démarrage : `IF NOT EXISTS` partout, jamais de suppression de données sans migration dédiée actée |
| `backend/tests/` | Tests `node --test`, nommés d'après le module testé |
| `frontend/src/screens/` | Un écran par fichier (Dashboard, Review, Summary, Settings) |
| `frontend/src/components/` | Briques partagées |
| `frontend/src/styles/global.css` | Toute la charte ; aucune couleur en dur hors `:root` |

## 2. Règles de forme
- SQL brut, jamais d'ORM ; toute requête paramétrée (`$1`, jamais de concaténation).
- Toute lecture ou écriture touchant des cartes est filtrée par l'utilisateur de la session dès que le multi-comptes existe ; ne jamais réintroduire une requête non filtrée.
- Pas de couleur en dur dans les composants : tout passe par les variables de `global.css`.
- Le frontend n'appelle l'API que via `src/api/client.js`.
- Secrets : jamais dans le code ; `user_settings.password_hash` ne sort jamais par une route.

## 3. Tests
- Toute fonction nouvelle appelle un test, signalé avant d'écrire, pas après.
- Pour une correction de bug, d'abord un test qui reproduit le bug.
- Ne jamais modifier un test pour qu'il passe.
- Les tests tapent `flash_wiki_test` ; ils posent eux-mêmes leurs données. Jamais `flash_wiki_dev` ni la production.

## 4. Clôture, obligatoire
1. `npm run verify`
2. `npm run review:file -- <fichier>` sur chaque fichier retouché en profondeur
3. Rapporter le résultat tel quel, y compris l'échec

Si un contrôle échoue à cause d'une dette déjà connue, recensée dans `AGENTS.md`, le dire au lieu de la noyer. S'il échoue à cause du travail en cours, le corriger avant de conclure.
