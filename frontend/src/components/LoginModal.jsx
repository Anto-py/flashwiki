import { useState } from 'react';

export default function LoginModal({ onLogin, onClose, canCancel = true, gate = false }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onLogin(username.trim().toLowerCase(), password);
      onClose?.();
    } catch (err) {
      setError(err.message || 'Mot de passe incorrect');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={gate ? 'gate' : 'modal-voile'}
      onClick={(e) => {
        if (canCancel && e.target === e.currentTarget) onClose?.();
      }}
    >
      <form onSubmit={onSubmit} className="modal">
        <h2 className="screen-title" style={{ margin: 0 }}>{canCancel ? 'Connexion' : 'FlashWiki'}</h2>
        <p className="dim" style={{ margin: 0, fontSize: 14 }}>
          {canCancel
            ? 'Identifiant et mot de passe requis pour créer, éditer ou supprimer des cartes.'
            : 'Identifiant et mot de passe requis pour accéder à l\'application.'}
        </p>
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Identifiant"
          autoComplete="username"
          autoFocus
          required
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mot de passe"
          autoComplete="current-password"
          required
        />
        {error && (
          <p style={{ color: 'var(--danger)', margin: 0, fontSize: 14 }}>{error}</p>
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          {canCancel && (
            <button type="button" onClick={onClose} disabled={busy}>Annuler</button>
          )}
          <button type="submit" className="primary" disabled={busy}>{busy ? '…' : 'Se connecter'}</button>
        </div>
      </form>
    </div>
  );
}
