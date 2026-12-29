import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, session, setUnauthorizedHandler } from './api/client.js';
import { clearCache } from './hooks.js';
import { onReturn } from './platform.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');

  const logout = useCallback(() => {
    session.set(null);
    clearCache();
    setUser(null);
  }, []);

  // Only a refused token signs someone out. Having no signal does not.
  const refresh = useCallback(async () => {
    if (!session.get()) return;
    const { user: me } = await api('/me');
    setUser(me);
  }, []);

  const start = useCallback(async () => {
    setStatus('loading');
    try {
      await session.load();
      await refresh();
      setStatus('ready');
    } catch (err) {
      setStatus(err.status === 401 ? 'ready' : 'failed');
    }
  }, [refresh]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    start();
    // Coming back to the app counts as being here, the same as opening it.
    return onReturn(() => { refresh().catch(() => {}); });
  }, [logout, refresh, start]);

  const signIn = async (path, body) => {
    const data = await api(`/auth/${path}`, { method: 'POST', body });
    // Two-step sign-in: the password was right but a code is still needed.
    if (!data.token) return data;
    clearCache();
    await session.set(data.token);
    setUser(data.user);
    return data;
  };

  return <AuthContext.Provider value={{ user, setUser, status, retry: start, logout, signIn }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
