import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, useOutletContext } from 'react-router-dom';
import { getSessionCards, rateCard, isRetriableError } from '../api/client.js';
import Card from '../components/Card.jsx';
import { useOfflineQueue } from '../hooks/useOfflineQueue.js';

const RATING_BUTTONS = [
  { value: 1, label: 'Encore', className: 'rating-again' },
  { value: 2, label: 'Difficile', className: 'rating-hard' },
  { value: 3, label: 'Bon', className: 'rating-good' },
  { value: 4, label: 'Facile', className: 'rating-easy' },
];

export default function ReviewScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { requestEdit, requestCreate } = useOutletContext() || {};
  const theme = params.get('theme');
  const limitParam = Number(params.get('limit')) || null;
  const aheadParam = params.get('ahead') === '1';
  const paquet = params.get('paquet');

  const [cards, setCards] = useState(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const { enqueue, online } = useOfflineQueue();

  useEffect(() => {
    getSessionCards(limitParam ?? 50, theme, aheadParam, paquet)
      .then((res) => {
        setCards(res.cards);
        if (res.cards.length === 0) navigate(paquet ? `/?paquet=${encodeURIComponent(paquet)}` : '/', { replace: true });
      })
      .catch((e) => setError(e.message));
  }, [theme, limitParam, aheadParam, paquet, navigate]);

  if (error) {
    return (
      <div className="screen">
        <button className="retour" onClick={() => navigate(paquet ? `/?paquet=${encodeURIComponent(paquet)}` : '/')}>← Retour</button>
        <div className="error-banner">{error}</div>
      </div>
    );
  }

  if (!cards) {
    return <div className="screen"><p className="dim">Chargement…</p></div>;
  }

  const current = cards[index];
  if (!current) {
    return <div className="screen"><p className="dim">Plus de cartes.</p></div>;
  }

  async function handleRate(rating) {
    if (submitting) return;
    setSubmitting(true);
    const reviewedAt = new Date().toISOString();
    try {
      if (online) {
        await rateCard(current.id, rating, reviewedAt);
      } else {
        await enqueue({ cardId: current.id, rating, reviewedAt });
      }
    } catch (err) {
      if (isRetriableError(err)) {
        await enqueue({ cardId: current.id, rating, reviewedAt });
      } else {
        setError(err.message || 'La notation a échoué');
        setSubmitting(false);
        return;
      }
    } finally {
      const reviewedIds = JSON.parse(sessionStorage.getItem('session-card-ids') || '[]');
      reviewedIds.push(current.id);
      sessionStorage.setItem('session-card-ids', JSON.stringify(reviewedIds));

      if (index + 1 >= cards.length) {
        navigate('/summary');
      } else {
        setIndex(index + 1);
      }
      setSubmitting(false);
    }
  }

  return (
    <div className="screen stack">
      <div className="screen-header">
        <button className="retour" onClick={() => navigate(paquet ? `/?paquet=${encodeURIComponent(paquet)}` : '/')}>
          ← Retour
        </button>
        <span className="dim">{index + 1} / {cards.length}</span>
      </div>

      {!online && (
        <div className="warning-banner">
          Hors ligne — ratings mis en file d'attente
        </div>
      )}

      <Card
        front={current.front}
        back={current.back}
        explanation={current.explanation}
        type={current.type}
      />

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', fontSize: 13 }}>
        <button
          type="button"
          className="btn-fantome"
          onClick={() => requestEdit?.(current)}
        >
          Éditer
        </button>
        <button
          type="button"
          className="btn-fantome"
          onClick={() => requestCreate?.(current.source_file)}
        >
          + sur ce thème
        </button>
      </div>

      <div className="ratings">
        {RATING_BUTTONS.map((b) => (
          <button
            key={b.value}
            className={b.className}
            onClick={() => handleRate(b.value)}
            disabled={submitting}
          >
            {b.label}
          </button>
        ))}
      </div>
    </div>
  );
}
