import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { findGlobalTheme, findTheme, upsertTheme } from '../repositories/app-theme.repository';
import type { ThemeUpsertInput } from '../http/schemas/theme';
import { redis } from '../redis';

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface ThemeDto {
  id: string;
  officeId: string | null;
  primary: string;
  primaryFg: string;
  bg: string;
  fg: string;
  border: string;
  muted: string;
  danger: string;
  radius: string;
  updatedAt: string;
  updatedBy: string;
}

const DEFAULT_THEME: Omit<ThemeDto, 'id' | 'officeId' | 'updatedAt' | 'updatedBy'> = {
  primary: '#2563eb',
  primaryFg: '#ffffff',
  bg: '#ffffff',
  fg: '#0f172a',
  border: '#e2e8f0',
  muted: '#64748b',
  danger: '#ef4444',
  radius: '6px',
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function requireAdmin(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'theme:*', 'admin'))) throw new ForbiddenError('theme_admin_denied');
}

function toDto(row: Awaited<ReturnType<typeof findGlobalTheme>>): ThemeDto {
  if (!row) throw new Error('unexpected null theme row');
  return {
    id: row.id,
    officeId: row.officeId,
    primary: row.primary,
    primaryFg: row.primaryFg,
    bg: row.bg,
    fg: row.fg,
    border: row.border,
    muted: row.muted,
    danger: row.danger,
    radius: row.radius,
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.updatedBy,
  };
}

const REDIS_CHANNEL = (officeId: string | null) =>
  `theme:updated:${officeId ?? 'global'}`;

// ─── Service ─────────────────────────────────────────────────────────────────

export async function getTheme(
  ctx: RequestContext,
  officeId: string | null,
): Promise<ThemeDto | null> {
  const row = officeId
    ? ((await findTheme(ctx.prisma, officeId)) ?? (await findGlobalTheme(ctx.prisma)))
    : await findGlobalTheme(ctx.prisma);

  if (!row) return null;
  return toDto(row);
}

export async function getEffectiveTheme(
  ctx: RequestContext,
  officeId: string | null,
): Promise<typeof DEFAULT_THEME & { id?: string; officeId: string | null; updatedAt?: string; updatedBy?: string }> {
  const dto = await getTheme(ctx, officeId);
  if (!dto) return { ...DEFAULT_THEME, officeId };
  return dto;
}

export async function upsertThemeService(
  ctx: RequestContext,
  roles: string[],
  officeId: string | null,
  userId: string,
  input: ThemeUpsertInput,
): Promise<ThemeDto> {
  await requireAdmin(roles);
  const row = await upsertTheme(ctx.prisma, officeId, { ...input, updatedBy: userId });
  const dto = toDto(row);

  // Publish so SSE/WS clients can hot-reload CSS vars
  await redis.publish(REDIS_CHANNEL(officeId), JSON.stringify(dto)).catch(() => null);

  return dto;
}
