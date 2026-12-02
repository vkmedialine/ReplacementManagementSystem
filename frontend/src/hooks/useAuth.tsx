import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '../services/api';
import { useSetup } from './useSetup';
import type { AuthUser, CompanySettings } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  company: CompanySettings | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => void;
  hasPermission: (perm: string) => boolean;
  refreshCompany: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setupStatus, setupLoading } = useSetup();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshCompany = useCallback(async () => {
    try {
      const res = await api.get('/settings');
      const data = res.data.data as CompanySettings;
      setCompany(data);
      if (data?.appName || data?.companyName) {
        document.title = data.appName || data.companyName;
      }
    } catch {
      // ignore if unauthenticated
    }
  }, []);

  const loadSession = useCallback(async () => {
    if (setupLoading) return;
    if (!setupStatus?.isCompleted) {
      setUser(null);
      setLoading(false);
      return;
    }

    const token = localStorage.getItem('scms_access_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const [meRes, settingsRes] = await Promise.all([
        api.get('/auth/me'),
        api.get('/settings').catch(() => ({ data: { data: null } })),
      ]);
      setUser(meRes.data.data);
      if (settingsRes.data?.data) {
        const companyData = settingsRes.data.data as CompanySettings;
        setCompany(companyData);
        if (companyData.appName || companyData.companyName) {
          document.title = companyData.appName || companyData.companyName;
        }
      }
    } catch {
      localStorage.removeItem('scms_access_token');
      localStorage.removeItem('scms_refresh_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [setupLoading, setupStatus?.isCompleted]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const login = async (identifier: string, password: string) => {
    const res = await api.post('/auth/login', { identifier, password });
    const { accessToken, refreshToken, user: loggedInUser } = res.data.data;
    localStorage.setItem('scms_access_token', accessToken);
    localStorage.setItem('scms_refresh_token', refreshToken);
    setUser(loggedInUser);
    await refreshCompany();
  };

  const logout = () => {
    localStorage.removeItem('scms_access_token');
    localStorage.removeItem('scms_refresh_token');
    setUser(null);
  };

  const hasPermission = useCallback(
    (perm: string) => {
      if (!user) return false;
      if (user.roleName === 'ADMIN') return true;
      return user.permissions.includes(perm);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{ user, company, loading, login, logout, hasPermission, refreshCompany }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
