import { useState, useEffect } from 'react';
import { renderRich } from '../lib/richtext.jsx';

export default function Card({ front, back, explanation, type, onFlip }) {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    setFlipped(false);
  }, [front, back]);

  const toggle = () => {
    const next = !flipped;
    setFlipped(next);
    if (next && onFlip) onFlip();
  };

  return (
    <div
      onClick={toggle}
      style={{
        perspective: 1200,
        cursor: 'pointer',
        minHeight: 280,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          minHeight: 280,
          transformStyle: 'preserve-3d',
          transition: 'transform 0.55s cubic-bezier(0.4, 0, 0.2, 1)',
          transform: flipped ? 'rotateY(180deg)' : 'rotateY(0)',
        }}
      >
        <Face front>
          <div>{renderRich(front, { holes: type === 'cloze' })}</div>
        </Face>
        <Face>
          {/* Verso d'une carte à trous : `**réponse**` (cartes du vault) ou
              `<<réponse>>` révélé (cartes importées, sûr dans le code). */}
          <div>{renderRich(back, { holes: type === 'cloze', reveal: true })}</div>
          {explanation && (
            <div className="rich-explanation">{renderRich(explanation)}</div>
          )}
        </Face>
      </div>
      <p className="dim center" style={{ marginTop: 12, fontSize: 13 }}>
        {flipped ? 'Comment c\'est passé ?' : 'Tape pour révéler'}
      </p>
    </div>
  );
}

function Face({ front, children }) {
  return (
    <div
      className="face"
      style={{
        position: front ? 'relative' : 'absolute',
        top: 0, left: 0, width: '100%', minHeight: 280,
        backfaceVisibility: 'hidden',
        transform: front ? 'rotateY(0)' : 'rotateY(180deg)',
      }}
    >
      {children}
    </div>
  );
}
