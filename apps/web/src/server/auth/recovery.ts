// Recovery-code generation + magic-link signing.
//
// Codes are 16-char base32-ish (Crockford alphabet, no 0/O/1/I) so they're
// easy to read and unambiguous. Eight codes per user, stored as bcrypt hashes
// (cost 12 — matches user.password). Each code is single-use; on
// successful consumption its hash is removed from the array.
//
// Magic-link tokens are jose-signed JWTs with `aud="passkey-recovery"` and a
// 15-minute TTL. The DB stores sha256(token) so a leaked db dump cannot be
// used as-is to consume an outstanding request.
//
// IMP-3: signed with JWT_SECRET_STAFF (recovery is a staff-facing flow).
// Legacy JWT_SECRET is accepted as a dev fallback during the Tier 1
// deprecation window (removed in Tier 2 / Q3 2026).
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify, errors as joseErrors } from 'jose';
import { createHash, randomBytes } from 'node:crypto';
import { env } from '../env';
import { UnauthorizedError } from '../http/errors';

if (!env.JWT_SECRET_STAFF && !env.JWT_SECRET) {
  throw new Error('JWT_SECRET_STAFF or legacy JWT_SECRET required (recovery)');
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 16;
const CODE_COUNT = 8;
export const RECOVERY_TOKEN_TTL_MIN = env.PASSKEY_RECOVERY_TTL_MIN;
const RECOVERY_TOKEN_AUDIENCE = 'passkey-recovery';

export function generateRecoveryCodes(): string[] {
  const codes: string[] = [];
  for (let n = 0; n < CODE_COUNT; n++) {
    const bytes = randomBytes(CODE_LENGTH);
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      // biome-ignore lint/style/noNonNullAssertion: bytes has CODE_LENGTH elements, i is within bounds
      code += ALPHABET[bytes[i]! % ALPHABET.length];
    }
    codes.push(code);
  }
  return codes;
}

export async function hashRecoveryCodes(codes: string[]): Promise<string[]> {
  return Promise.all(codes.map((c) => bcrypt.hash(c, 12)));
}

// Returns the index of the matching hash (so the caller can splice it out), or
// -1. Comparison is bcrypt-side constant-time per pair; total time scales with
// the number of remaining codes (acceptable — capped at 8).
export async function findMatchingCodeIndex(plaintext: string, hashes: string[]): Promise<number> {
  for (let i = 0; i < hashes.length; i++) {
    // biome-ignore lint/style/noNonNullAssertion: i < hashes.length, always within bounds
    if (await bcrypt.compare(plaintext, hashes[i]!)) return i;
  }
  return -1;
}

const secret = new TextEncoder().encode(env.JWT_SECRET_STAFF ?? env.JWT_SECRET ?? '');

export async function signRecoveryToken(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setAudience(RECOVERY_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${RECOVERY_TOKEN_TTL_MIN}m`)
    .sign(secret);
}

export async function verifyRecoveryToken(token: string): Promise<{ sub: string }> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
      audience: RECOVERY_TOKEN_AUDIENCE,
    });
    if (typeof payload.sub !== 'string') throw new UnauthorizedError('recovery_token_invalid');
    return { sub: payload.sub };
  } catch (e) {
    if (e instanceof joseErrors.JWTExpired) throw new UnauthorizedError('recovery_token_expired');
    if (e instanceof UnauthorizedError) throw e;
    throw new UnauthorizedError('recovery_token_invalid');
  }
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
