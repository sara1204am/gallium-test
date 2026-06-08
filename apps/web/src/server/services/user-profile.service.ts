import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../http/errors';
import { findById, findByIdSafe } from '../repositories/user.repository';
import { setPreference } from '../repositories/user-configuration.repository';
import { PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_MIME_TYPES } from '../http/schemas/user';
import { storage } from '../storage';

/** Return the current user's profile with a presigned photo URL. */
export async function getUserProfile(ctx: RequestContext, userId: string) {
  const user = await findByIdSafe(ctx.prisma, userId);
  if (!user) throw new NotFoundError('user_not_found');
  let profileImage: string | null = null;
  if (user.profileImage) {
    profileImage = await storage.presign(user.profileImage, 'get', 86400);
  }
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified ?? false,
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.username,
    address: user.address,
    phone: user.phone,
    // Expose the birth date as a calendar string (YYYY-MM-DD) for <input type="date">.
    birthDate: user.birthDate ? user.birthDate.toISOString().slice(0, 10) : null,
    profileImage,
  };
}

export async function updateProfile(
  ctx: RequestContext,
  userId: string,
  data: {
    firstName?: string;
    lastName?: string;
    address?: string | null;
    phone?: string | null;
    birthDate?: string | null;
  },
): Promise<void> {
  await ctx.prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.firstName !== undefined ? { firstName: data.firstName } : {}),
      ...(data.lastName !== undefined ? { lastName: data.lastName } : {}),
      ...(data.address !== undefined ? { address: data.address } : {}),
      ...(data.phone !== undefined ? { phone: data.phone } : {}),
      ...(data.birthDate !== undefined
        ? { birthDate: data.birthDate ? new Date(`${data.birthDate}T00:00:00Z`) : null }
        : {}),
      updatedAt: Date.now(),
    },
  });
}

export async function changePassword(
  ctx: RequestContext,
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await findById(ctx.prisma, userId);
  if (!user) throw new UnauthorizedError('user_not_found');
  if (!user.password) throw new BadRequestError('no_password_set');

  const match = await bcrypt.compare(currentPassword, user.password);
  if (!match) throw new BadRequestError('wrong_current_password');

  const hashed = await bcrypt.hash(newPassword, 12);
  await ctx.prisma.user.update({
    where: { id: userId },
    data: {
      password: hashed,
      // Watermark for session invalidation — every JWT issued before this
      // instant is rejected at requireAuth → assertTokenStillFresh.
      passwordChangedAt: new Date(),
      updatedAt: Date.now(),
    },
  });
}

export async function setUserPreference(
  ctx: RequestContext,
  userId: string,
  type: 'theme' | 'language' | 'mode',
  value: string,
): Promise<void> {
  await setPreference(ctx.prisma, userId, 'preference', type, value);
}

export async function completeWelcome(ctx: RequestContext, userId: string): Promise<void> {
  await ctx.prisma.user.update({
    where: { id: userId },
    data: { firstLoginCompletedAt: new Date(), updatedAt: Date.now() },
  });
}

export async function acceptStaffConsent(
  ctx: RequestContext,
  userId: string,
  version: string,
): Promise<void> {
  // Idempotent: a second POST for the same user+version (e.g. from a
  // double-fire useEffect or a fast double-click) is a no-op thanks to the
  // @@unique([userId, version]) constraint. We keep the earliest row.
  await ctx.prisma.staff_consent_agreement.upsert({
    where: { userId_version: { userId, version } },
    update: {},
    create: { userId, version, ipAddress: ctx.ip },
  });
}

export async function updateProfilePhoto(
  ctx: RequestContext,
  userId: string,
  file: File,
): Promise<string> {
  if (!PROFILE_PHOTO_MIME_TYPES.includes(file.type as typeof PROFILE_PHOTO_MIME_TYPES[number])) {
    throw new BadRequestError('invalid_mime');
  }
  if (file.size > PROFILE_PHOTO_MAX_BYTES) {
    throw new BadRequestError('file_too_large');
  }

  const ext = file.type === 'image/webp' ? 'webp' : file.type === 'image/png' ? 'png' : 'jpg';
  const key = `default/profile/${userId}/${randomUUID()}.${ext}`;

  const buffer = Buffer.from(await file.arrayBuffer());
  await storage.put(key, buffer, file.type);

  const current = await ctx.prisma.user.findUnique({
    where: { id: userId },
    select: { profileImage: true },
  });
  if (current?.profileImage) {
    await storage.delete(current.profileImage).catch(() => {});
  }

  await ctx.prisma.user.update({
    where: { id: userId },
    data: { profileImage: key, updatedAt: Date.now() },
  });

  return storage.presign(key, 'get', 86400);
}

export async function deleteProfilePhoto(ctx: RequestContext, userId: string): Promise<void> {
  const current = await ctx.prisma.user.findUnique({
    where: { id: userId },
    select: { profileImage: true },
  });
  if (current?.profileImage) {
    await storage.delete(current.profileImage).catch(() => {});
  }
  await ctx.prisma.user.update({
    where: { id: userId },
    data: { profileImage: null, updatedAt: Date.now() },
  });
}
