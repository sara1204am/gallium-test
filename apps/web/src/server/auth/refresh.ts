// Opaque refresh-token primitives (Sync v2 / F4, AUTH-004).
//
// Sync v2 replaces the stateless JWT refresh token with an opaque,
// database-backed token that supports rotation + family revocation
// (`auth-refresh.service.ts`). This module owns the low-level crypto so both
// the service and the cookie layer share one definition:
//   - `generateOpaqueToken()` — 48 random bytes, base64url (the value the
//     client receives in the httpOnly cookie).
//   - `generateFamilyId()`    — 16 random bytes, hex (groups all rotations of
//     one login session for cascade revocation).
//   - `hashToken()`           — SHA-256 hex of the opaque token. Only the hash
//     is stored; a DB leak therefore does not expose usable tokens.
//   - `hashIp()`              — SHA-256 hex (truncated) of the client IP, so we
//     can detect coarse session-origin changes without storing raw PII.
//
// SHA-256 (not bcrypt/PBKDF2) is the right choice here: the input is 48 bytes
// of CSPRNG output, so there is nothing to brute-force — a slow KDF would only
// add latency to every refresh with no security gain.
import { createHash, randomBytes } from 'node:crypto';

export function generateOpaqueToken(): string {
  return randomBytes(48).toString('base64url');
}

export function generateFamilyId(): string {
  return randomBytes(16).toString('hex');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function hashIp(ip: string): string {
  return createHash('sha256').update(ip).digest('hex').slice(0, 64);
}
