import { useNavigate } from 'react-router-dom';

export default function ThemeList({ themes, paquet = null }) {
  const navigate = useNavigate();
  if (!themes?.length) return <p className="dim">Aucune fiche pour l'instant.</p>;

  return (
    <div className="stack">
      {themes.map((t) => {
        const ratio = t.total > 0 ? Math.min(1, t.due / t.total) : 0;
        return (
          <button
            key={t.theme}
            onClick={() => navigate(`/review?theme=${encodeURIComponent(t.theme)}${paquet ? `&paquet=${encodeURIComponent(paquet)}` : ''}`)}
            className="theme-item"
          >
            <div className="theme-row">
              <strong>{t.theme}</strong>
              <span className="dim">{t.due} / {t.total}</span>
            </div>
            <div className="progress-track">
              <div
                className={ratio > 0 ? 'progress-fill dues' : 'progress-fill'}
                style={{ width: `${ratio * 100}%` }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}
