'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AUTH_LIMITS,
  AUTH_PATHS,
  apiErrorSchema,
  authResponseSchema,
  signupRequestSchema,
  loginRequestSchema,
} from '@krikpulse/contracts';
import { publicEnv } from '../lib/env';
import { useAuth } from './auth-provider';

export function AuthForm({ mode }: { mode: 'signup' | 'login' }) {
  const signup = mode === 'signup';
  const title = signup ? 'Join the crowd.' : 'Welcome back.';
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { signIn, session, logout } = useAuth();
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = {
      email: data.get('email'),
      password: data.get('password'),
      ...(signup ? { name: data.get('name') } : {}),
    };
    const parsed = (signup ? signupRequestSchema : loginRequestSchema).safeParse(input);
    if (!parsed.success) {
      setError(
        parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('. '),
      );
      return;
    }
    if (!publicEnv.NEXT_PUBLIC_API_URL) {
      setError('Authentication is unavailable: API endpoint is not configured.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(new URL(AUTH_PATHS[mode], publicEnv.NEXT_PUBLIC_API_URL), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
        cache: 'no-store',
        signal: AbortSignal.timeout(publicEnv.NEXT_PUBLIC_AUTH_TIMEOUT_MS),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const failure = apiErrorSchema.safeParse(body);
        setError(
          failure.success
            ? failure.data.error.message
            : 'Authentication is unavailable. Please try again.',
        );
        return;
      }
      signIn(authResponseSchema.parse(body));
      form.reset();
      router.push('/');
    } catch {
      setError(
        navigator.onLine
          ? 'Unable to reach authentication. Please try again.'
          : 'You are offline. Reconnect and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="shell">
      <header className="auth-header">
        <Link className="brand" href="/">
          KrikPulse<span className="brand-dot">.</span>
        </Link>
        <Link href="/">Back to home</Link>
      </header>
      <main id="main" className="auth-panel">
        <p className="eyebrow">EVERY BALL. EVERY FAN. IN SYNC.</p>
        <h1>{title}</h1>
        {session ? (
          <>
            <p>You are signed in as {session.user.name}.</p>
            <button onClick={logout}>Log out</button>
          </>
        ) : (
          <>
            <p>
              {signup
                ? 'Create your fan account. Live match features are still in development.'
                : 'Log in to your KrikPulse account.'}
            </p>
            <form onSubmit={submit} aria-busy={busy}>
              <fieldset disabled={busy}>
                {signup && (
                  <label>
                    Name
                    <input name="name" autoComplete="name" maxLength={AUTH_LIMITS.name} required />
                  </label>
                )}
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={AUTH_LIMITS.email}
                    required
                  />
                </label>
                <label htmlFor="password">Password</label>
                <div className="password-field">
                  <input
                    id="password"
                    name="password"
                    type={visible ? 'text' : 'password'}
                    autoComplete={signup ? 'new-password' : 'current-password'}
                    minLength={AUTH_LIMITS.passwordMin}
                    maxLength={AUTH_LIMITS.passwordBytes}
                    aria-describedby="password-help"
                    required
                  />
                  <button type="button" onClick={() => setVisible(!visible)} aria-pressed={visible}>
                    {visible ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p id="password-help" className="form-help">
                  At least 12 characters, at most 72 UTF-8 bytes. Spaces are preserved.
                </p>
                <button className="auth-submit" type="submit">
                  {busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'}
                </button>
              </fieldset>
              <p role="alert" className="form-error">
                {error}
              </p>
              <p role="status">{busy ? 'Contacting authentication service…' : ''}</p>
            </form>
            <p>
              {signup ? 'Already have an account?' : 'New to KrikPulse?'}{' '}
              <Link href={signup ? '/login' : '/signup'}>{signup ? 'Log in' : 'Sign up'}</Link>
            </p>
            <p className="form-help">
              Your session stays in this tab until it expires. Reloading or closing the tab logs you
              out. No refresh tokens are used.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
