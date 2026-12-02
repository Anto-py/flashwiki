// Découpe le texte d'une carte en blocs affichables, sans JSX : la logique
// est testée par node --test (backend/tests/richtext.test.js).
//
// Sous-ensemble de Markdown reconnu, et rien d'autre :
//   ```python … ```  bloc de code (langage facultatif)
//   `code`           code en ligne
//   **gras**         gras, dans le texte seulement
//   <<réponse>>      trou d'une carte à trous (option holes), texte ET code
//
// Le gras n'est jamais cherché dans le code : en Python, `2 ** 3` est une
// puissance, et deux `**` d'un même bloc formeraient un faux gras.

const FENCE_RE = /```([A-Za-z0-9_+-]*)[^\S\n]*\n?([\s\S]*?)\n?```/g;
const INLINE_RE = /`([^`\n]+)`/g;
const TEXT_MARKS_HOLES = /<<(.+?)>>|\*\*([^*\n]+?)\*\*/g;
const TEXT_MARKS = /\*\*([^*\n]+?)\*\*/g;
const CODE_MARKS_HOLES = /<<(.+?)>>/g;

// Typographie française, dans le texte seulement : espace insécable avant
// « : ; ? ! » et à l'intérieur des guillemets, pour qu'aucune ligne ne
// commence par un deux-points orphelin.
export function frenchSpaces(s) {
  return s.replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
}

// Feuilles d'un segment : texte brut, trou, gras.
function marks(s, re) {
  if (!re) return s ? [{ t: 'text', v: s }] : [];
  const out = [];
  let last = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) });
    if (re === TEXT_MARKS) out.push({ t: 'bold', v: m[1] });
    else if (m[1] !== undefined) out.push({ t: 'hole', v: m[1] });
    else out.push({ t: 'bold', v: m[2] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) });
  return out;
}

function textBlock(s, holes) {
  const trimmed = s.replace(/^\n+|\n+$/g, '');
  if (!trimmed.trim()) return null;
  const textRe = holes ? TEXT_MARKS_HOLES : TEXT_MARKS;
  const codeRe = holes ? CODE_MARKS_HOLES : null;
  const parts = [];
  let last = 0;
  for (const m of trimmed.matchAll(INLINE_RE)) {
    if (m.index > last) parts.push(...marks(frenchSpaces(trimmed.slice(last, m.index)), textRe));
    parts.push({ t: 'code', parts: marks(m[1], codeRe) });
    last = m.index + m[0].length;
  }
  if (last < trimmed.length) parts.push(...marks(frenchSpaces(trimmed.slice(last)), textRe));
  return { kind: 'text', parts };
}

// Découpe les feuilles d'un bloc de code en lignes réelles : chaque ligne est
// affichée à part, pour qu'une ligne trop longue revienne à la ligne en
// retrait sans qu'on la confonde avec la ligne suivante.
export function codeLines(parts) {
  const lines = [[]];
  for (const p of parts) {
    if (p.t !== 'text') {
      lines[lines.length - 1].push(p);
      continue;
    }
    p.v.split('\n').forEach((chunk, i) => {
      if (i > 0) lines.push([]);
      if (chunk) lines[lines.length - 1].push({ t: 'text', v: chunk });
    });
  }
  return lines;
}

// Indentation d'une ligne de code (espaces de tête), retirée du texte : la
// ligne est alors décalée par sa marge, et sa suite, si elle revient à la
// ligne, part de cette indentation et non du bord du bloc.
export function splitIndent(line) {
  const first = line[0];
  if (!first || first.t !== 'text') return { indent: 0, parts: line };
  const indent = first.v.length - first.v.trimStart().length;
  if (indent === 0) return { indent: 0, parts: line };
  const rest = first.v.slice(indent);
  return { indent, parts: rest ? [{ t: 'text', v: rest }, ...line.slice(1)] : line.slice(1) };
}

/**
 * @param {string} text
 * @param {{ holes?: boolean }} [options] holes : interpréter <<…>> (cartes à trous)
 * @returns {Array<{kind: 'text', parts: object[]} | {kind: 'code', lang: string, parts: object[]}>}
 */
export function tokenize(text, { holes = false } = {}) {
  const blocks = [];
  if (!text) return blocks;
  let last = 0;
  for (const m of text.matchAll(FENCE_RE)) {
    const before = textBlock(text.slice(last, m.index), holes);
    if (before) blocks.push(before);
    blocks.push({ kind: 'code', lang: m[1] || '', parts: marks(m[2], holes ? CODE_MARKS_HOLES : null) });
    last = m.index + m[0].length;
  }
  const after = textBlock(text.slice(last), holes);
  if (after) blocks.push(after);
  return blocks;
}
