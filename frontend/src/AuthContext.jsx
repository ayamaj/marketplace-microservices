import React, { createContext, useContext, useMemo, useState, useEffect } from 'react';
import { api, setSession, getProfile } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [profile, setProfile] = useState(() => getProfile());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = localStorage.getItem('token');
    if (!t) return;
    setLoading(true);
    api('/auth/profile')
      .then((p) => {
        setProfile(p);
        setSession(t, p);
      })
      .catch(() => {
        setSession(null, null);
        setProfile(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo(
    () => ({
      profile,
      loading,
      async login(email, password) {
        const data = await api('/auth/login', { method: 'POST', body: { email, password } });
        setSession(data.token, null);
        const p = await api('/auth/profile');
        setProfile(p);
        setSession(data.token, p);
        return p;
      },
      async register(payload) {
        await api('/auth/register', { method: 'POST', body: payload });
      },
      logout() {
        setSession(null, null);
        setProfile(null);
      },
    }),
    [profile, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth hors AuthProvider');
  return ctx;
}
