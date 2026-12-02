// Découpage du texte des cartes (frontend/src/lib/richtext_tokens.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../../frontend/src/lib/richtext_tokens.js';

test('texte simple : un paragraphe, sauts de ligne conservés', () => {
  assert.deepEqual(tokenize('ligne 1\nligne 2'), [
    { kind: 'text', parts: [{ t: 'text', v: 'ligne 1\nligne 2' }] },
  ]);
});

test('code en ligne et gras dans le texte', () => {
  assert.deepEqual(tokenize('`print` **affiche**'), [
    {
      kind: 'text',
      parts: [
        { t: 'code', parts: [{ t: 'text', v: 'print' }] },
        { t: 'text', v: ' ' },
        { t: 'bold', v: 'affiche' },
      ],
    },
  ]);
});

test('bloc de code : langage lu, texte autour séparé', () => {
  const blocks = tokenize('Qu’affiche ce code ?\n\n```python\nx = 2\nprint(x)\n```\nfin');
  assert.equal(blocks.length, 3);
  assert.deepEqual(blocks[1], { kind: 'code', lang: 'python', parts: [{ t: 'text', v: 'x = 2\nprint(x)' }] });
  assert.deepEqual(blocks[2], { kind: 'text', parts: [{ t: 'text', v: 'fin' }] });
});

test('jamais de gras dans le code : ** reste une puissance', () => {
  const [block] = tokenize('```python\nprint(2 ** 3 ** 2)\n```');
  assert.deepEqual(block.parts, [{ t: 'text', v: 'print(2 ** 3 ** 2)' }]);
  const [inline] = tokenize('`2 ** 3` et `4 ** 2`');
  assert.ok(inline.parts.every((p) => p.t !== 'bold'));
});

test('trous : seulement avec holes, dans le texte comme dans le code', () => {
  assert.deepEqual(tokenize('`a <<b>> c`')[0].parts[0].parts, [{ t: 'text', v: 'a <<b>> c' }]);
  const [inline] = tokenize('Python lit `<<return>>` puis <<None>>', { holes: true });
  assert.deepEqual(inline.parts, [
    { t: 'text', v: 'Python lit ' },
    { t: 'code', parts: [{ t: 'hole', v: 'return' }] },
    { t: 'text', v: ' puis ' },
    { t: 'hole', v: 'None' },
  ]);
  const [block] = tokenize('```python\nx = <<len>>("abc")\n```', { holes: true });
  assert.deepEqual(block.parts, [
    { t: 'text', v: 'x = ' },
    { t: 'hole', v: 'len' },
    { t: 'text', v: '("abc")' },
  ]);
});

test('texte vide ou absent : aucun bloc', () => {
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize(null), []);
});
