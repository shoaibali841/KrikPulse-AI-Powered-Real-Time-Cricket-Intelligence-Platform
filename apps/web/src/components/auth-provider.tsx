'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { type AuthResponse } from '@krikpulse/contracts';

type Session = AuthResponse & { expiresAt: number };
const AuthContext = createContext<{
  session: Session | null;
  signIn: (value: AuthResponse) => void;
  logout: () => void;
  expire: (token: string) => void;
} | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState('');
  function logout() {
    setSession(null);
    setNotice('You have logged out on this tab.');
  }
  function signIn(value: AuthResponse) {
    // Used only to clear browser state on expiry; authorization stays on the API.
    const part = value.token.split('.')[1];
    if (!part) throw new Error('Invalid authentication response');
    const claims = z
      .object({ exp: z.number().int().positive() })
      .parse(JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))));
    setSession({ ...value, expiresAt: claims.exp * 1000 });
    setNotice('You are signed in.');
  }
  function expire(token: string) {
    setSession((current) => (current?.token === token ? null : current));
    setNotice('Your session expired. Please log in again.');
  }
  useEffect(() => {
    if (!session) return;
    const expire = () => {
      setSession(null);
      setNotice('Your session expired. Please log in again.');
    };
    const timer = setTimeout(expire, Math.max(0, session.expiresAt - Date.now()));
    const check = () => {
      if (Date.now() >= session.expiresAt) expire();
    };
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [session]);
  return (
    <AuthContext.Provider value={{ session, signIn, logout, expire }}>
      {children}
      <p className="session-notice" role="status">
        {notice}
      </p>
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('Authentication provider missing');
  return context;
}
export function AuthNavigation() {
  const { session, logout } = useAuth();
  return (
    <nav className="auth-nav" aria-label="Account">
      {session ? (
        <>
          <span>
            Signed in as {session.user.name} <small>({session.user.role})</small>
          </span>
          <button onClick={logout}>Log out</button>
        </>
      ) : (
        <>
          <Link href="/login">Log in</Link>
          <Link href="/signup">Sign up</Link>
        </>
      )}
    </nav>
  );
}
