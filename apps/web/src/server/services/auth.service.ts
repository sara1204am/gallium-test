// Auth service — pure business logic for login / refresh / logout / me.
// HTTP concerns (cookies, headers, status codes) live in the route handlers.
// Throws typed errors; route handlers translate to responses.
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../http/errors';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../auth/jwt';
import { generateCsrfToken } from '../auth/cookies';
import { isJtiRevoked, revokeJti } from '../auth/revocation';
import {
  createUser,
  existsByEmail,
  extractAuthClaims,
  findByEmail,
  findById,
  type UserWithAuth,
} from '../repositories/user.repository';
import { activeStaffAgreementExists } from '../repositories/consent.repository';
import type { SignupInput } from '../http/schemas/auth';
import { storage } from '../storage';

export interface AuthTokens {
  access: string;
  refresh: string;
  csrf: string;
}

export interface AuthUserDto {
  id: string;
  email: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  profileImage: string | null;
  roles: string[];
  officeIds: string[];
  firstLoginCompletedAt: string | null;
  staffConsentAcceptedAt: string | null;
  // True only when an active staff agreement exists AND this user hasn't
  // accepted it. Authoritative only on the `me()` path (the shell gate reads
  // it); other builders leave it `false` since their response is never used
  // for gating (the client re-fetches `me()` after auth).
  staffConsentPending: boolean;
}

export interface LoginResult {
  user: AuthUserDto;
  tokens: AuthTokens;
}

export interface RefreshResult {
  user: AuthUserDto;
  tokens: AuthTokens;
}

function toDto(user: UserWithAuth): AuthUserDto {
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
    staffConsentPending: false,
  };
}

async function setProfileImageUrl(dto: AuthUserDto, key: string | null): Promise<void> {
  if (!key) return;
  // Some profile images are already absolute URLs (seeded demo avatars from
  // i.pravatar.cc, OAuth/imported avatars) rather than MinIO object keys.
  // Presigning those produces an invalid object name (MinIO rejects keys with
  // '://', '?', etc. → XMinioInvalidObjectName) and a broken image. Return an
  // absolute URL as-is; only presign real storage keys.
  if (/^https?:\/\//i.test(key)) {
    dto.profileImage = key;
    return;
  }
  dto.profileImage = await storage.presign(key, 'get', 86400);
}

async function issueTokens(user: UserWithAuth): Promise<AuthTokens> {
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

export async function login(
  ctx: RequestContext,
  input: { email: string; password: string },
): Promise<LoginResult> {
  const user = await findByEmail(ctx.prisma, input.email);
  if (!user?.password) {
    // Same error for "no user" and "no password set" to avoid enumeration.
    throw new UnauthorizedError('invalid_credentials');
  }
  if (user.status !== 'active') {
    throw new ForbiddenError('account_disabled');
  }
  const ok = await bcrypt.compare(input.password, user.password);
  if (!ok) {
    throw new UnauthorizedError('invalid_credentials');
  }

  const dto = toDto(user);
  await setProfileImageUrl(dto, user.profileImage);
  const tokens = await issueTokens(user);
  return { user: dto, tokens };
}

export async function refresh(
  ctx: RequestContext,
  refreshToken: string,
): Promise<RefreshResult> {
  const { sub, jti, exp } = await verifyRefreshToken(refreshToken);
  // Reject a refresh token that was revoked — by logout, or already consumed
  // by an earlier rotation (refresh tokens are single-use).
  if (await isJtiRevoked(ctx.redis, jti)) throw new UnauthorizedError('refresh_invalid');
  const user = await findById(ctx.prisma, sub);
  if (!user) throw new UnauthorizedError('refresh_invalid');
  if (user.status !== 'active') throw new ForbiddenError('account_disabled');

  const dto = toDto(user);
  await setProfileImageUrl(dto, user.profileImage);
  const tokens = await issueTokens(user);
  // Rotate: invalidate the refresh token just consumed so a captured copy
  // cannot mint further sessions (reuse-prevention).
  await revokeJti(ctx.redis, jti, exp);
  return { user: dto, tokens };
}

// Sync v2 (F4): mint a fresh access JWT + CSRF token for an already-identified
// user (the opaque refresh rotation in `/api/auth/refresh` has already proven
// possession of a valid refresh token). Returns the user DTO so the route can
// echo it. Throws if the user vanished or was disabled between login and
// refresh.
export async function issueAccessForUser(
  ctx: RequestContext,
  userId: string,
): Promise<{ user: AuthUserDto; access: string; csrf: string }> {
  const user = await findById(ctx.prisma, userId);
  if (!user) throw new UnauthorizedError('refresh_invalid');
  if (user.status !== 'active') throw new ForbiddenError('account_disabled');
  const { roles, officeIds } = extractAuthClaims(user);
  const access = await signAccessToken({
    sub: user.id,
    email: user.email ?? '',
    roles,
    officeIds,
  });
  const csrf = generateCsrfToken();
  const dto = toDto(user);
  await setProfileImageUrl(dto, user.profileImage);
  return { user: dto, access, csrf };
}

export async function me(ctx: RequestContext, userId: string): Promise<AuthUserDto> {
  const user = await findById(ctx.prisma, userId);
  if (!user) throw new UnauthorizedError('user_not_found');
  const dto = toDto(user);
  await setProfileImageUrl(dto, user.profileImage);
  // Authoritative staff-consent gate signal for the shell: pending only when an
  // active staff agreement exists and this user hasn't accepted it.
  dto.staffConsentPending =
    !user.staffConsentAcceptedAt && (await activeStaffAgreementExists(ctx.prisma));
  return dto;
}

export async function signup(
  ctx: RequestContext,
  input: SignupInput,
): Promise<LoginResult> {
  const taken = await existsByEmail(ctx.prisma, input.email);
  if (taken) throw new ConflictError('email_taken');

  const hashedPassword = await bcrypt.hash(input.password, 12);

  // Create user. Assign viewer role if it exists in the DB; fail open (no role)
  // if not — admin can assign roles manually.
  const user = await createUser(ctx.prisma, {
    email: input.email,
    hashedPassword,
    firstName: input.firstName,
    lastName: input.lastName,
  });

  const viewerRole = await ctx.prisma.role.findFirst({ where: { name: 'viewer', softDelete: false } });
  if (viewerRole) {
    await ctx.prisma.role_mapping.create({
      data: { roleId: viewerRole.id, userId: user.id, status: true, updatedAt: Date.now() },
    });
  }

  // Re-fetch with relations so JWT claims include the viewer role.
  const userWithRoles = await findById(ctx.prisma, user.id);
  if (!userWithRoles) throw new UnauthorizedError('signup_failed');

  const tokens = await issueTokens(userWithRoles);
  return { user: toDto(userWithRoles), tokens };
}
