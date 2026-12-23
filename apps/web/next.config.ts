import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const rootEnv = resolve(process.cwd(), '../../.env');
if (process.env.NODE_ENV === 'development' && existsSync(rootEnv)) {
  const local = parseEnv(readFileSync(rootEnv, 'utf8'));
  for (const key of ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_WS_URL', 'NEXT_PUBLIC_AUTH_TIMEOUT_MS']) {
    const value = local[key];
    if (value !== undefined) process.env[key] ??= value;
  }
}

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
};
export default config;
