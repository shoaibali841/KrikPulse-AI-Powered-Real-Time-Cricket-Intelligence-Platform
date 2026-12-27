import { z } from 'zod';
export * from './cricket.js';
export * from './realtime.js';
export * from './predictions.js';
export * from './social.js';

export const healthResponseSchema = z.strictObject({ status: z.literal('ok') });
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const AUTH_PATHS = {
  signup: '/api/auth/signup',
  login: '/api/auth/login',
  me: '/api/auth/me',
} as const;
export const AUTH_LIMITS = { name: 100, email: 254, passwordMin: 12, passwordBytes: 72 } as const;
export const roleSchema = z.enum(['fan', 'admin']);
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(AUTH_LIMITS.email));
export const passwordSchema = z
  .string()
  .min(AUTH_LIMITS.passwordMin)
  .max(AUTH_LIMITS.passwordBytes)
  .refine(
    (value) => new TextEncoder().encode(value).length <= AUTH_LIMITS.passwordBytes,
    'Password must be at most 72 UTF-8 bytes',
  );
export const signupRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(AUTH_LIMITS.name),
  email: emailSchema,
  password: passwordSchema,
});
export const loginRequestSchema = signupRequestSchema.omit({ name: true });
export const publicUserSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: emailSchema,
  role: roleSchema,
});
export const authResponseSchema = z.strictObject({
  token: z.string().min(1),
  user: publicUserSchema,
});
export const apiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }),
});
export type Role = z.infer<typeof roleSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;
export type SignupRequest = z.infer<typeof signupRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
