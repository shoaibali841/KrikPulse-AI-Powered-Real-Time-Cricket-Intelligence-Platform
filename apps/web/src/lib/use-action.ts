'use client';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { useAuth } from '../components/auth-provider';
import { api, RequestFailure, failureMessage } from './api';

export function useAction() {
  const { session, expire } = useAuth();
  const [pending, setPending] = useState(false),
    [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  async function run<T>(path: string, schema: z.ZodType<T>, body: unknown): Promise<T | undefined> {
    if (active.current || !session) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError('');
    try {
      const result = await api(path, schema, {
        token: session.token,
        body,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) return result;
    } catch (e) {
      if (!controller.signal.aborted) {
        if (e instanceof RequestFailure && e.status === 401) expire(session.token);
        setError(failureMessage(e));
      }
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setPending(false);
      }
    }
  }
  return { run, pending, error };
}
