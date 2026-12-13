import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, setToken, getToken } from '../api/client.js';
import { offlineDB } from '../utils/db';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (getToken()) {
      api.me().then(setUser).catch(() => { setToken(null); setUser(null); }).finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await api.login(email, password);
    setToken(res.token);
    setUser(res.user);
    return res;
  }, []);

  const register = useCallback(async (email, password, name) => {
    const res = await api.register(email, password, name);
    setToken(res.token);
    setUser(res.user);
    return res;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    // La caché del service worker y la cola offline sobreviven al logout por
    // defecto; en un equipo de club eso deja los inscritos del anterior.
    try { navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_CACHE' }); } catch {}
    offlineDB.cacheClear().catch(() => {});
    offlineDB.queueClear().catch(() => {});
  }, []);

  return <AuthContext.Provider value={{ user, loading, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }
