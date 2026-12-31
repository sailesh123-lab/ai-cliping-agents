import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  formatAuthError,
  requestPasswordReset,
  resendCurrentEmailVerification,
  signInWithEmailAccount,
  signInWithGoogleAccount,
  signOutAppAccount,
  signUpWithEmailAccount,
  subscribeAppAuth,
} from '../auth/appAuth';

const GUEST_MODE_KEY = 'aiclip_studio_guest_entered';

interface AuthContextValue {
  user: User | null;
  authLoading: boolean;
  guestEntered: boolean;
  enterAsGuest: () => void;
  loginWithGoogle: () => Promise<User>;
  loginWithEmail: (email: string, password: string) => Promise<User>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<User>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  formatError: (err: unknown) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [guestEntered, setGuestEntered] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUEST_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const unsub = subscribeAppAuth((nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  const enterAsGuest = useCallback(() => {
    setGuestEntered(true);
    try {
      localStorage.setItem(GUEST_MODE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const loginWithGoogle = useCallback(async () => {
    const u = await signInWithGoogleAccount();
    setUser(u);
    return u;
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const u = await signInWithEmailAccount(email, password);
    setUser(u);
    return u;
  }, []);

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const u = await signUpWithEmailAccount({ name, email, password });
    setUser(u);
    return u;
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    await requestPasswordReset(email);
  }, []);

  const resendVerification = useCallback(async () => {
    await resendCurrentEmailVerification();
  }, []);

  const logout = useCallback(async () => {
    await signOutAppAccount();
    setUser(null);
    setGuestEntered(false);
    try {
      localStorage.removeItem(GUEST_MODE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        guestEntered,
        enterAsGuest,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        sendPasswordReset,
        resendVerification,
        logout,
        formatError: formatAuthError,
      }}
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
