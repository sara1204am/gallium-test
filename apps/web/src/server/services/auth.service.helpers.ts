// Shared bits between auth.service (password login + refresh) and
// passkey.service (passkey authentication) + passkey-recovery.service.
import { signAccessToken, signRefreshToken } from '../auth/jwt';
import { generateCsrfToken } from '../auth/cookies';
import { extractAuthClaims, type UserWithAuth } from '../repositories/user.repository';
import { storage } from '../storage';
import type { AuthTokens, AuthUserDto } from './auth.service';

export function userToDto(user: UserWithAuth): AuthUserDto {
  const { roles, officeIds } = extractAuthClaims(user);
  return {
    id: user.id,
    email: user.email ?? '',
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    profileImage: null,
    roles,
    officeIds,
    firstLoginCompletedAt: user.firstLoginCompletedAt?.toISOString() ?? null,
    staffConsentAcceptedAt: user.staffConsentAcceptedAt?.toISOString() ?? null,
    // Not used for gating on the passkey-login path; the client re-fetches
    // `me()` (which computes this authoritatively) right after auth.
    staffConsentPending: false,
  };
}

export async function issueTokensForUser(user: UserWithAuth): Promise<AuthTokens> {
  const { roles, officeIds } = extractAuthClaims(user);
  const access = await signAccessToken({
    sub: user.id,
    email: user.email ?? '',
    roles,
    officeIds,
  });
  const refresh = await signRefreshToken(user.id);
  const csrf = generateCsrfToken();
  return { access, refresh, csrf };
}

export interface SignedResult {
  user: AuthUserDto;
  tokens: AuthTokens;
}

export async function signAccessTokensForUser(user: UserWithAuth): Promise<SignedResult> {
  const dto = userToDto(user);
  if (user.profileImage) {
    dto.profileImage = await storage.presign(user.profileImage, 'get', 86400);
  }
  return {
    user: dto,
    tokens: await issueTokensForUser(user),
  };
}
