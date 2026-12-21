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
    NEXT_PUBLIC_API_URL: endpoint('https:', 'http://localhost:4000', production),
    NEXT_PUBLIC_WS_URL: endpoint('wss:', 'ws://localhost:4000/ws', production),
  });
}
export const publicEnvSchema = publicSchema(process.env.NODE_ENV === 'production');
// Explicit allowlist; never import the server configuration into client code.
export const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
});
