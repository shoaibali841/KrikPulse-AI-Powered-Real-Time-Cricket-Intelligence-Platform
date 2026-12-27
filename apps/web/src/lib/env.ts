import { z } from 'zod';

function endpoint(protocol: 'https:' | 'wss:', local: string, production: boolean) {
  const schema = z.url().refine((value) => {
    const url = URL.parse(value);
    return (
      url &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.protocol === protocol || (!production && url.protocol === protocol.replace('s:', ':')))
    );
  });
  return production ? schema.optional() : schema.default(local);
}
export function publicSchema(production: boolean) {
  return z.object({
    NEXT_PUBLIC_LIVE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
    NEXT_PUBLIC_RECONNECT_BASE_MS: z.coerce.number().int().min(100).max(5000).default(500),
    NEXT_PUBLIC_RECONNECT_MAX_MS: z.coerce.number().int().min(5000).max(60000).default(15000),
    NEXT_PUBLIC_HISTORY_LIMIT: z.coerce.number().int().min(20).max(500).default(100),
    NEXT_PUBLIC_AUTH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
    NEXT_PUBLIC_API_URL: endpoint('https:', 'http://localhost:4000', production),
    NEXT_PUBLIC_WS_URL: endpoint('wss:', 'ws://localhost:4000/ws', production),
  });
}
export const publicEnvSchema = publicSchema(process.env.NODE_ENV === 'production');
// Explicit allowlist; never import the server configuration into client code.
export const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_LIVE_TIMEOUT_MS: process.env.NEXT_PUBLIC_LIVE_TIMEOUT_MS,
  NEXT_PUBLIC_RECONNECT_BASE_MS: process.env.NEXT_PUBLIC_RECONNECT_BASE_MS,
  NEXT_PUBLIC_RECONNECT_MAX_MS: process.env.NEXT_PUBLIC_RECONNECT_MAX_MS,
  NEXT_PUBLIC_HISTORY_LIMIT: process.env.NEXT_PUBLIC_HISTORY_LIMIT,
  NEXT_PUBLIC_AUTH_TIMEOUT_MS: process.env.NEXT_PUBLIC_AUTH_TIMEOUT_MS,
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
});
