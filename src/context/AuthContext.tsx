import React, { createContext, useCallback, useContext, useState } from 'react';
import { api, setAuthToken } from '../lib/api';
import { userHasAnyPermission, userHasPermission, type PermissionKey } from '../../shared/permissions';
import type { SafeUser } from '../types';

interface AuthContextValue {
  user: SafeUser | null;
  login: (username: string, password: string) => Promise<SafeUser>;
  setupAdmin: (fullName: string, username: string, password: string) => Promise<SafeUser>;
  switchUser: (userId: number, password: string) => Promise<SafeUser>;
  logout: () => Promise<void>;
  refreshUser: (updated: SafeUser) => void;
  hasPermission: (permission: PermissionKey) => boolean;
  hasAnyPermission: (permissions: PermissionKey[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.login({ username, password });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const setupAdmin = useCallback(async (fullName: string, username: string, password: string) => {
    const res = await api.setupAdmin({ fullName, username, password });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const switchUser = useCallback(async (userId: number, password: string) => {
    const res = await api.switchUser({ userId, password });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // ignore session error on logout
    } finally {
      setAuthToken(null);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback((updated: SafeUser) => {
    setUser((prev) => (prev && prev.id === updated.id ? updated : prev));
  }, []);

  const hasPermission = useCallback(
    (permission: PermissionKey) => userHasPermission(user, permission),
    [user]
  );

  const hasAnyPermission = useCallback(
    (permissions: PermissionKey[]) => userHasAnyPermission(user, permissions),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        setupAdmin,
        switchUser,
        logout,
        refreshUser,
        hasPermission,
        hasAnyPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
