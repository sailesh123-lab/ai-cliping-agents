import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  formatAuthError,
  requestPasswordReset,
  resendCurrentEmailVerification,
  signInWithGoogleAccount,
  signOutAppAccount,
  subscribeAppAuth,
} from '../auth/appAuth';

const GUEST_MODE_KEY = 'aiclip_studio_guest_entered';

export interface AppAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  provider: 'firebase' | 'studio';
}

interface AuthContextValue {
  user: AppAuthUser | null;
  authLoading: boolean;
  guestEntered: boolean;
  enterAsGuest: () => void;
  loginWithGoogle: () => Promise<AppAuthUser>;
  loginWithEmail: (email: string, password: string) => Promise<AppAuthUser>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<AppAuthUser>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  formatError: (err: unknown) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppAuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const sessionTokenRef = useRef<string | null>(null);
  const [guestEntered, setGuestEntered] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUEST_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let active = true;
    let firebaseResolved = false;
    let studioResolved = false;
    let firebaseUser: AppAuthUser | null = null;
    let studioUser: AppAuthUser | null = null;

    const sync = () => {
      if (!active) return;
      setUser(firebaseUser ?? studioUser);
      if (firebaseResolved && studioResolved) {
        setAuthLoading(false);
      }
    };

    const unsub = subscribeAppAuth((fbUser) => {
      firebaseResolved = true;
      firebaseUser = fbUser
        ? {
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName,
            photoURL: fbUser.photoURL,
            emailVerified: fbUser.emailVerified,
            provider: 'firebase',
          }
        : null;
      sync();
    });

    fetch('/api/auth/me', {
      credentials: 'include',
      headers: sessionTokenRef.current
        ? { Authorization: `Bearer ${sessionTokenRef.current}` }
        : undefined,
    })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((data: { user?: AppAuthUser | null }) => {
        studioUser = data.user ?? null;
      })
      .catch(() => {
        studioUser = null;
      })
      .finally(() => {
        studioResolved = true;
        sync();
      });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const enterAsGuest = useCallback(() => {
    setGuestEntered(true);
    try {
      localStorage.setItem(GUEST_MODE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const loginWithGoogle = useCallback(async (): Promise<AppAuthUser> => {
    const fbUser = await signInWithGoogleAccount();
    const mapped: AppAuthUser = {
      uid: fbUser.uid,
      email: fbUser.email,
      displayName: fbUser.displayName,
      photoURL: fbUser.photoURL,
      emailVerified: fbUser.emailVerified,
      provider: 'firebase',
    };
    setUser(mapped);
    return mapped;
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string): Promise<AppAuthUser> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const data = (await res.json()) as { user?: AppAuthUser; token?: string; error?: string };
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Incorrect email or password.');
    }
    if (data.token) sessionTokenRef.current = data.token;
    setUser(data.user);
    return data.user;
  }, []);

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string): Promise<AppAuthUser> => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          name: name.trim() || email.split('@')[0],
          email: email.trim(),
          password,
        }),
      });
      const data = (await res.json()) as { user?: AppAuthUser; token?: string; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Could not create account.');
      }
      if (data.token) sessionTokenRef.current = data.token;
      setUser(data.user);
      return data.user;
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await requestPasswordReset(email);
  }, []);

  const resendVerification = useCallback(async () => {
    await resendCurrentEmailVerification();
  }, []);

  const logout = useCallback(async () => {
    sessionTokenRef.current = null;
    await Promise.allSettled([
      signOutAppAccount(),
      fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      }),
    ]);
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
