import { codeLines, splitIndent, tokenize } from './richtext_tokens.js';

// Affiche le texte d'une carte : paragraphes, code en ligne, blocs de code,
// gras et trous. `holes` : interpréter <<…>> ; `reveal` : montrer la réponse
// d'un trou (verso) au lieu d'un blanc (recto).
export function renderRich(text, { holes = false, reveal = false } = {}) {
  return tokenize(text, { holes }).map((block, i) =>
    block.kind === 'code' ? (
      <pre key={i} className="rich-code-block">
        <code>
          {codeLines(block.parts).map((line, j) => {
            const { indent, parts } = splitIndent(line);
            return (
              <span key={j} className="rich-code-line" style={{ marginLeft: `${indent}ch` }}>
                {parts.length ? leaves(parts, reveal) : ' '}
              </span>
            );
          })}
        </code>
      </pre>
    ) : (
      <p key={i} className="rich-p">
        {block.parts.map((p, j) =>
          p.t === 'code' ? (
            <code key={j} className="rich-code">
              {leaves(p.parts, reveal)}
            </code>
          ) : (
            leaf(p, j, reveal)
          )
        )}
      </p>
    )
  );
}

function leaves(parts, reveal) {
  return parts.map((p, i) => leaf(p, i, reveal));
}

function leaf(p, key, reveal) {
  if (p.t === 'bold') {
    return (
      <strong key={key} style={{ color: 'var(--accent)' }}>
        {p.v}
      </strong>
    );
  }
  if (p.t === 'hole') {
    return reveal ? (
      <strong key={key} className="rich-hole-revealed">
        {p.v}
      </strong>
    ) : (
      <span key={key} className="rich-hole">
        &nbsp;
      </span>
    );
  }
  return <span key={key}>{p.v}</span>;
}
