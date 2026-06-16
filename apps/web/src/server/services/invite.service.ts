import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { existsByEmail, createUser, findById, extractAuthClaims } from '../repositories/user.repository';
import {
  createInvitation,
  findActiveByTokenHash,
  consumeInvitation,
} from '../repositories/invitation.repository';
import {
  addRoleToUser,
  addOfficeToUser,
  listRoles,
} from '../repositories/admin-user.repository';
import { send } from '../mailer';
import { renderInvitation } from '../mailer/templates/invitation';
import { env } from '../env';
import { signAccessToken, signRefreshToken } from '../auth/jwt';
import { generateCsrfToken } from '../auth/cookies';
import type { LoginResult } from './auth.service';

const INVITE_EXPIRES_HOURS = env.INVITE_EXPIRES_HOURS;

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export async function sendInvitationService(
  ctx: RequestContext,
  data: { email: string; roleId?: string; officeId?: string },
): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'user:*', 'admin'))) throw new ForbiddenError('forbidden');

  if (await existsByEmail(ctx.prisma, data.email)) {
    throw new ConflictError('email_already_registered');
  }

  if (data.roleId) {
    const allRoles = await listRoles(ctx.prisma);
    if (!allRoles.find((r) => r.id === data.roleId)) throw new NotFoundError('role_not_found');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + INVITE_EXPIRES_HOURS * 60 * 60 * 1000);

  await createInvitation(ctx.prisma, {
    inviterId: ctx.user?.id ?? '',
    email: data.email,
    tokenHash: hashToken(rawToken),
    roleId: data.roleId,
    officeId: data.officeId,
    expiresAt,
  });

  const inviterUser = ctx.user?.id ? await findById(ctx.prisma, ctx.user.id) : null;
  const inviterName =
    inviterUser
      ? [inviterUser.firstName, inviterUser.lastName].filter(Boolean).join(' ') || null
      : null;

  const inviteUrl = `${env.NEXT_PUBLIC_APP_URL}/accept-invite/${rawToken}`;
  const mail = renderInvitation({ inviterName, inviteUrl, expiresHours: INVITE_EXPIRES_HOURS });
  await send({ to: data.email, ...mail });
}

export async function acceptInvitationService(
  ctx: RequestContext,
  data: { token: string; firstName: string; lastName: string; password: string },
): Promise<LoginResult> {
  const invitation = await findActiveByTokenHash(ctx.prisma, hashToken(data.token));
  if (!invitation) throw new BadRequestError('invite_invalid');

  if (await existsByEmail(ctx.prisma, invitation.email)) {
    throw new ConflictError('email_already_registered');
  }

  const hashedPassword = await bcrypt.hash(data.password, 12);

  const newUser = await ctx.prisma.$transaction(async (tx) => {
    const user = await createUser(tx as Parameters<typeof createUser>[0], {
      email: invitation.email,
      hashedPassword,
      firstName: data.firstName,
      lastName: data.lastName,
    });

    if (invitation.roleId) {
      await addRoleToUser(tx as Parameters<typeof addRoleToUser>[0], user.id, invitation.roleId);
    }
    if (invitation.officeId) {
      await addOfficeToUser(tx as Parameters<typeof addOfficeToUser>[0], user.id, invitation.officeId);
    }

    await consumeInvitation(tx as Parameters<typeof consumeInvitation>[0], invitation.id);
    return user;
  });

  const refreshed = await findById(ctx.prisma, newUser.id);
  if (!refreshed) throw new BadRequestError('invite_invalid');

  const { roles: userRoles, officeIds } = extractAuthClaims(refreshed);
  const access = await signAccessToken({
    sub: refreshed.id,
    email: refreshed.email ?? '',
    roles: userRoles,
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
      roles: userRoles,
      officeIds,
      firstLoginCompletedAt: null,
      staffConsentAcceptedAt: null,
      // Not a gating path; the client re-fetches `me()` (authoritative) after auth.
      staffConsentPending: false,
    },
    tokens: { access, refresh, csrf },
  };
}
