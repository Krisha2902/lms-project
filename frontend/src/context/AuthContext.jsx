import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('luma_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('luma_token') || null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('luma_token')));

  // Restore and verify session on initial load if token exists
  useEffect(() => {
    const verifySession = async () => {
      const savedToken = localStorage.getItem('luma_token');
      if (!savedToken) {
        setLoading(false);
        return;
      }

      try {
        const res = await api.get('/auth/me');
        if (res.data?.success && res.data?.data?.user) {
          setUser(res.data.data.user);
          localStorage.setItem('luma_user', JSON.stringify(res.data.data.user));
        }
      } catch {
        localStorage.removeItem('luma_token');
        localStorage.removeItem('luma_user');
        setToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    verifySession();
  }, []);

  const persistAuth = (newToken, newUser) => {
    localStorage.setItem('luma_token', newToken);
    localStorage.setItem('luma_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const login = async ({ email, password }) => {
    const res = await api.post('/auth/login', { email, password });
    const { token: receivedToken, user: receivedUser } = res.data.data;
    persistAuth(receivedToken, receivedUser);
    return receivedUser;
  };

  const register = async ({ name, email, password, role }) => {
    const res = await api.post('/auth/register', { name, email, password, role });
    const { token: receivedToken, user: receivedUser } = res.data.data;
    persistAuth(receivedToken, receivedUser);
    return receivedUser;
  };

  const logout = () => {
    localStorage.removeItem('luma_token');
    localStorage.removeItem('luma_user');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(token && user),
        login,
        register,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
