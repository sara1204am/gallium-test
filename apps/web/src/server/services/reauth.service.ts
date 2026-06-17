// Step-up re-authentication (ConfirmActionDialog). Token-less: it verifies the
// already-authenticated user's identity for a single sensitive action and does
// NOT issue login cookies (unlike the email-scoped /api/auth/passkey/* flows).
// Scoped to the current session via the userId from the verified JWT.
//
// Three methods, two of which exist today (password + passkey). `totp` is part
// of the contract so the modal can render it once TOTP enrollment lands, but it
// is always `false` here — see the plan's 2FA seam.
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { BadRequestError, UnauthorizedError } from '../http/errors';
import { finishAuthentication, startAuthentication } from '../auth/passkey';
import {
  consumeChallenge,
  countForUser,
  findById as findCredentialById,
  listForUser as listCredentialsForUser,
  storeChallenge,
  updateCounterAndUsage,
} from '../repositories/passkey.repository';
import { findById as findUserById } from '../repositories/user.repository';
import type { AuthenticationResponseJSON } from '@simplewebauthn/types';
import type { ReauthInput } from '../http/schemas/reauth';

export interface ReauthMethods {
  /** A password is set on the account (bcrypt verify available). */
  password: boolean;
  /** The user has at least one enrolled passkey credential. */
  passkey: boolean;
  /** TOTP/2FA. Always false today — reserved for the enrollment seam. */
  totp: false;
}

/** Which step-up methods the current user can use. Drives the modal UI. */
export async function getReauthMethods(ctx: RequestContext, userId: string): Promise<ReauthMethods> {
  const [user, passkeyCount] = await Promise.all([
    findUserById(ctx.prisma, userId),
    countForUser(ctx.prisma, userId),
  ]);
  if (!user) throw new UnauthorizedError('user_not_found');
  return {
    password: Boolean(user.password),
    passkey: passkeyCount > 0,
    totp: false,
  };
}

/**
 * Generate WebAuthn assertion options for a step-up passkey check, scoped to
 * the current user. The challenge is stored under the dedicated `'reauth'` type
 * so it can't be cross-consumed by the login flow.
 */
export async function startReauthPasskey(ctx: RequestContext, userId: string) {
  const creds = await listCredentialsForUser(ctx.prisma, userId);
  if (creds.length === 0) throw new BadRequestError('no_passkey');
  const opts = await startAuthentication(creds);
  await storeChallenge(ctx.prisma, userId, 'reauth', opts.challenge);
  return opts;
}

/**
 * Verify a step-up attempt. Returns `{ verified: true }` on success and throws
 * a typed error otherwise. The caller maps the throw to a rate-limit failure
 * record; this function does not touch cookies or tokens.
 */
export async function verifyReauth(
  ctx: RequestContext,
  userId: string,
  input: ReauthInput,
): Promise<{ verified: true }> {
  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new UnauthorizedError('user_not_found');

  if (input.method === 'password') {
    if (!user.password) throw new BadRequestError('no_password_set');
    const ok = await bcrypt.compare(input.password, user.password);
    if (!ok) throw new UnauthorizedError('verification_failed');
    return { verified: true };
  }

  // method === 'passkey'
  const expectedChallenge = await consumeChallenge(ctx.prisma, userId, 'reauth');
  if (!expectedChallenge) throw new UnauthorizedError('challenge_expired');

  const response = input.response as unknown as AuthenticationResponseJSON;
  const credentialId = response.id;
  const stored = await findCredentialById(ctx.prisma, credentialId);
  if (!stored || stored.userId !== userId) {
    throw new UnauthorizedError('credential_unknown');
  }

  const verification = await finishAuthentication({
    response,
    expectedChallenge,
    credential: stored.credential,
  });
  if (!verification.verified) throw new UnauthorizedError('verification_failed');

  // Anti-replay: only accept a forward counter move (same guard as login).
  const moved = await updateCounterAndUsage(
    ctx.prisma,
    credentialId,
    verification.authenticationInfo.newCounter,
  );
  if (!moved) throw new UnauthorizedError('counter_rollback');

  return { verified: true };
}
