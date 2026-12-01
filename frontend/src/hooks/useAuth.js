import { useCallback, useEffect, useState } from 'react';
import { login as loginRequest, logoutRequest } from '../api/client.js';

const STORAGE_KEY = 'flash_wiki_auth_token';

export function useAuth() {
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (token) localStorage.setItem(STORAGE_KEY, token);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }, [token]);

  const login = useCallback(async (username, password) => {
    const res = await loginRequest(username, password);
    // Écrit localStorage tout de suite : les écrans enfants lisent le jeton
    // dès leur montage, avant l'effet ci-dessus.
    try {
      localStorage.setItem(STORAGE_KEY, res.token);
    } catch {}
    setToken(res.token);
    return res.token;
  }, []);

  const logout = useCallback(() => {
    logoutRequest().catch(() => {});
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    setToken(null);
  }, []);

  return { token, hasToken: !!token, login, logout };
}
