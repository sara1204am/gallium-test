import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { BadRequestError } from '../http/errors';
import { findByEmail, findById, extractAuthClaims } from '../repositories/user.repository';
import {
  createResetToken,
  findActiveByTokenHash,
} from '../repositories/password-reset.repository';
import { send } from '../mailer';
import { renderPasswordReset } from '../mailer/templates/password-reset';
import { env } from '../env';
import { signAccessToken, signRefreshToken } from '../auth/jwt';
import { generateCsrfToken } from '../auth/cookies';
import type { LoginResult } from './auth.service';

const RESET_EXPIRES_MINUTES = env.PASSWORD_RESET_TTL_MIN;

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

// Always resolves regardless of whether the email exists (prevents enumeration).
export async function requestPasswordReset(ctx: RequestContext, email: string): Promise<void> {
  const user = await findByEmail(ctx.prisma, email);
  if (!user) return;

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + RESET_EXPIRES_MINUTES * 60 * 1000);
  await createResetToken(ctx.prisma, user.id, hashToken(rawToken), expiresAt, ctx.ip);

  const resetUrl = `${env.NEXT_PUBLIC_APP_URL}/reset-password/${rawToken}`;
  const mail = renderPasswordReset({
    userFirstName: user.firstName,
    resetUrl,
    expiresMinutes: RESET_EXPIRES_MINUTES,
    requestIp: ctx.ip,
  });
  await send({ to: email, ...mail });
}

export async function resetPassword(
  ctx: RequestContext,
  rawToken: string,
  newPassword: string,
): Promise<LoginResult> {
  const record = await findActiveByTokenHash(ctx.prisma, hashToken(rawToken));
  if (!record) throw new BadRequestError('token_invalid');

  const user = await findById(ctx.prisma, record.userId);
  if (!user || user.status !== 'active') throw new BadRequestError('token_invalid');

  const hashedPassword = await bcrypt.hash(newPassword, 12);
  await ctx.prisma.$transaction([
    ctx.prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        // Invalidate every JWT issued before this reset (H4 watermark).
        passwordChangedAt: new Date(),
        updatedAt: Date.now(),
      },
    }),
    ctx.prisma.password_reset_token.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    }),
  ]);

  // Re-fetch so role claims reflect current state.
  const refreshed = await findById(ctx.prisma, user.id);
  if (!refreshed) throw new BadRequestError('token_invalid');

  const { roles, officeIds } = extractAuthClaims(refreshed);
  const access = await signAccessToken({
    sub: refreshed.id,
    email: refreshed.email ?? '',
    roles,
    officeIds,
  });
  const refresh = await signRefreshToken(refreshed.id);
  const csrf = generateCsrfToken();

  return {
    user: {
      id: refreshed.id,
      email: refreshed.email ?? '',
      username: refreshed.username,
      firstName: refreshed.firstName,
      lastName: refreshed.lastName,
      profileImage: null,
      roles,
      officeIds,
      firstLoginCompletedAt: refreshed.firstLoginCompletedAt?.toISOString() ?? null,
      staffConsentAcceptedAt: refreshed.staffConsentAcceptedAt?.toISOString() ?? null,
      // Not a gating path; the client re-fetches `me()` (authoritative) after auth.
      staffConsentPending: false,
    },
    tokens: { access, refresh, csrf },
  };
}
