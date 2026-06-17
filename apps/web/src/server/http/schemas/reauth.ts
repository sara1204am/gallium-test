// Zod input schema for the step-up re-authentication endpoint
// (`POST /api/auth/reauth`). A discriminated union on `method` so adding a
// future TOTP variant is one more member (see the plan's 2FA seam). Strict
// boundaries; the WebAuthn `response` is opaque JSON handed to @simplewebauthn,
// which does its own structural verification (mirrors schemas/passkey.ts).
import { z } from 'zod';

const webauthnResponseSchema = z.object({}).passthrough();

export const reauthSchema = z.discriminatedUnion('method', [
  z
    .object({
      method: z.literal('password'),
      password: z.string().min(1).max(255),
    })
    .strict(),
  z
    .object({
      method: z.literal('passkey'),
      response: webauthnResponseSchema,
    })
    .strict(),
]);

export type ReauthInput = z.infer<typeof reauthSchema>;
