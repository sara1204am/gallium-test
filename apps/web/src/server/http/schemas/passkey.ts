// Zod input schemas for the passkey + recovery endpoints. Tight `.strict()`
// boundaries; WebAuthn response payloads from the browser are large and
// nested — we accept them as opaque JSON and hand them to @simplewebauthn,
// which does its own structural verification.
import { z } from 'zod';

const webauthnResponseSchema = z.object({}).passthrough();

export const passkeyRegisterFinishSchema = z
  .object({
    response: webauthnResponseSchema,
    nickname: z.string().max(100).optional(),
  })
  .strict();

export const passkeyAuthenticateStartSchema = z
  .object({ email: z.string().email().max(255) })
  .strict();

export const passkeyAuthenticateFinishSchema = z
  .object({
    email: z.string().email().max(255),
    response: webauthnResponseSchema,
  })
  .strict();

export const recoveryUseSchema = z
  .object({
    email: z.string().email().max(255),
    code: z.string().regex(/^[A-Z0-9]{16}$/, 'invalid_code'),
    password: z.string().min(1).max(255),
  })
  .strict();

export const recoveryRequestLinkSchema = z
  .object({ email: z.string().email().max(255) })
  .strict();

export const recoveryCompleteSchema = z
  .object({
    token: z.string().min(1).max(4096),
    password: z.string().min(1).max(255),
  })
  .strict();
