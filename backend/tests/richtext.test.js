// Découpage du texte des cartes (frontend/src/lib/richtext_tokens.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeLines, splitIndent, tokenize } from '../../frontend/src/lib/richtext_tokens.js';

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

test('codeLines : une ligne réelle par saut de ligne, trous gardés, ligne vide comprise', () => {
  const [block] = tokenize('```python\ndef f(n):\n    return <<n>>\n\nprint(f(2))\n```', { holes: true });
  assert.deepEqual(codeLines(block.parts), [
    [{ t: 'text', v: 'def f(n):' }],
    [{ t: 'text', v: '    return ' }, { t: 'hole', v: 'n' }],
    [],
    [{ t: 'text', v: 'print(f(2))' }],
  ]);
});

test('splitIndent : l’indentation devient une marge, le texte la perd', () => {
  assert.deepEqual(splitIndent([{ t: 'text', v: '    return ' }, { t: 'hole', v: 'n' }]), {
    indent: 4,
    parts: [{ t: 'text', v: 'return ' }, { t: 'hole', v: 'n' }],
  });
  assert.deepEqual(splitIndent([{ t: 'text', v: '    ' }, { t: 'hole', v: 'return' }]), {
    indent: 4,
    parts: [{ t: 'hole', v: 'return' }],
  });
  assert.deepEqual(splitIndent([{ t: 'text', v: 'x = 1' }]), { indent: 0, parts: [{ t: 'text', v: 'x = 1' }] });
  assert.deepEqual(splitIndent([]), { indent: 0, parts: [] });
});

test('espaces insécables avant : ; ? ! dans le texte, jamais dans le code', () => {
  const [block] = tokenize('vaut `None` : `print` montre ? « oui »');
  assert.deepEqual(block.parts, [
    { t: 'text', v: 'vaut ' },
    { t: 'code', parts: [{ t: 'text', v: 'None' }] },
    { t: 'text', v: '\u00a0: ' },
    { t: 'code', parts: [{ t: 'text', v: 'print' }] },
    { t: 'text', v: ' montre\u00a0? «\u00a0oui\u00a0»' },
  ]);
  const [code] = tokenize('```python\nprint("Prix : 9")\n```');
  assert.deepEqual(code.parts, [{ t: 'text', v: 'print("Prix : 9")' }]);
});
