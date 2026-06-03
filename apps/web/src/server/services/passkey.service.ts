// Passkey registration + authentication. Pure business logic; HTTP and
// cookies handled in route handlers.
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../http/errors';
import {
  finishAuthentication,
  finishRegistration,
  startAuthentication,
  startRegistration,
  type ExistingCredentialSummary,
} from '../auth/passkey';
import {
  consumeChallenge,
  createCredential,
  deleteByIdForUser,
  findById as findCredentialById,
  listForUser as listCredentialsForUser,
  listWithMetaForUser,
  storeChallenge,
  updateCounterAndUsage,
} from '../repositories/passkey.repository';
import { findByEmail, findById as findUserById } from '../repositories/user.repository';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/types';
import { signAccessTokensForUser, type SignedResult } from './auth.service.helpers';

export async function startRegistrationForUser(ctx: RequestContext, userId: string) {
  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new UnauthorizedError('user_not_found');

  const existing = await listCredentialsForUser(ctx.prisma, userId);
  const opts = await startRegistration({
    userId,
    email: user.email ?? userId,
    displayName:
      [user.firstName, user.lastName].filter(Boolean).join(' ') || (user.email ?? 'User'),
    existing,
  });
  await storeChallenge(ctx.prisma, userId, 'register', opts.challenge);
  return opts;
}

export async function finishRegistrationForUser(
  ctx: RequestContext,
  userId: string,
  response: RegistrationResponseJSON,
  nickname?: string,
) {
  const expectedChallenge = await consumeChallenge(ctx.prisma, userId, 'register');
  if (!expectedChallenge) throw new BadRequestError('challenge_expired');

  const verification = await finishRegistration({ response, expectedChallenge });
  if (!verification.verified || !verification.registrationInfo) {
    throw new BadRequestError('registration_failed');
  }
  const info = verification.registrationInfo;
  await createCredential(ctx.prisma, {
    id: info.credential.id,
    userId,
    publicKey: info.credential.publicKey,
    counter: info.credential.counter,
    transports: info.credential.transports,
    aaguid: info.aaguid,
    credentialDeviceType: info.credentialDeviceType,
    credentialBackedUp: info.credentialBackedUp,
    nickname,
  });
  return { credentialId: info.credential.id };
}

export async function startAuthenticationForEmail(ctx: RequestContext, email: string) {
  const user = await findByEmail(ctx.prisma, email);
  if (!user) {
    // Equalise timing with the registered-user branch so the response time
    // doesn't leak whether the email is enrolled. We do the same shape of
    // DB I/O (one read on passkey_credential, one no-op write on
    // passkey_challenge) without touching real rows.
    await listCredentialsForUser(ctx.prisma, 'enumeration-decoy');
    const allow: ExistingCredentialSummary[] = [];
    const opts = await startAuthentication(allow);
    // No-op write — deleteMany on a nonexistent userId is a single
    // round-trip with the same network/transaction cost as the create path,
    // and doesn't hit the userId foreign-key constraint.
    await ctx.prisma.passkey_challenge.deleteMany({
      where: { userId: 'enumeration-decoy', type: 'authenticate' },
    });
    return opts;
  }
  const creds = await listCredentialsForUser(ctx.prisma, user.id);
  const opts = await startAuthentication(creds);
  await storeChallenge(ctx.prisma, user.id, 'authenticate', opts.challenge);
  return opts;
}

export async function finishAuthenticationForEmail(
  ctx: RequestContext,
  email: string,
  response: AuthenticationResponseJSON,
): Promise<SignedResult> {
  const user = await findByEmail(ctx.prisma, email);
  if (!user) throw new UnauthorizedError('invalid_credentials');
  if (user.status !== 'active') throw new UnauthorizedError('account_disabled');

  const expectedChallenge = await consumeChallenge(ctx.prisma, user.id, 'authenticate');
  if (!expectedChallenge) throw new UnauthorizedError('challenge_expired');

  const credentialId = response.id;
  const stored = await findCredentialById(ctx.prisma, credentialId);
  if (!stored || stored.userId !== user.id) {
    throw new UnauthorizedError('credential_unknown');
  }

  const verification = await finishAuthentication({
    response,
    expectedChallenge,
    credential: stored.credential,
  });
  if (!verification.verified) throw new UnauthorizedError('verification_failed');

  // Conditional update — fails if a parallel auth already moved the counter
  // forward, which means we're either racing ourselves or replaying. Reject
  // either way; the user can retry from the start.
  const moved = await updateCounterAndUsage(
    ctx.prisma,
    credentialId,
    verification.authenticationInfo.newCounter,
  );
  if (!moved) throw new UnauthorizedError('counter_rollback');

  return signAccessTokensForUser(user);
}

/**
 * Passkey list + whether the user has recovery codes, so the UI can warn
 * before removing the last remaining sign-in method.
 */
export async function getPasskeyOverview(ctx: RequestContext, userId: string) {
  const [passkeys, user] = await Promise.all([
    listWithMetaForUser(ctx.prisma, userId),
    ctx.prisma.user.findUnique({
      where: { id: userId },
      select: { passkeyRecoveryCodesHash: true },
    }),
  ]);
  return {
    passkeys,
    hasRecoveryCodes: (user?.passkeyRecoveryCodesHash?.length ?? 0) > 0,
  };
}

/**
 * Delete a single passkey owned by the user. Re-authenticates with the current
 * password (when the account has one) because this is a security-sensitive
 * action — the confirm dialog alone is not sufficient.
 */
export async function deletePasskeyForUser(
  ctx: RequestContext,
  userId: string,
  passkeyId: string,
  currentPassword: string,
): Promise<void> {
  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new UnauthorizedError('user_not_found');

  // Re-auth with the password when one is set. Accounts without a password
  // (passkey-only) fall back to the confirm dialog already enforced client-side.
  if (user.password) {
    const ok = await bcrypt.compare(currentPassword, user.password);
    if (!ok) throw new BadRequestError('wrong_current_password');
  }

  const removed = await deleteByIdForUser(ctx.prisma, userId, passkeyId);
  if (removed === 0) throw new NotFoundError('passkey_not_found');
}
