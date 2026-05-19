import type { PrismaClient } from '@prisma/client';

export interface ThemeRow {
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
  updatedAt: Date;
  updatedBy: string;
}

const SELECT = {
  id: true,
  officeId: true,
  primary: true,
  primaryFg: true,
  bg: true,
  fg: true,
  border: true,
  muted: true,
  danger: true,
  radius: true,
  updatedAt: true,
  updatedBy: true,
} as const;

export async function findTheme(
  prisma: PrismaClient,
  officeId: string | null,
): Promise<ThemeRow | null> {
  return prisma.app_theme.findFirst({
    where: { officeId: officeId ?? null },
    select: SELECT,
  }) as Promise<ThemeRow | null>;
}

export async function findGlobalTheme(prisma: PrismaClient): Promise<ThemeRow | null> {
  return prisma.app_theme.findFirst({
    where: { officeId: null },
    select: SELECT,
  }) as Promise<ThemeRow | null>;
}

export async function upsertTheme(
  prisma: PrismaClient,
  officeId: string | null,
  data: Omit<ThemeRow, 'id' | 'officeId' | 'updatedAt'>,
): Promise<ThemeRow> {
  const existing = await prisma.app_theme.findFirst({ where: { officeId: officeId ?? null } });
  if (existing) {
    return prisma.app_theme.update({
      where: { id: existing.id },
      data: { ...data, updatedAt: new Date() },
      select: SELECT,
    }) as Promise<ThemeRow>;
  }
  return prisma.app_theme.create({
    data: { officeId: officeId ?? null, ...data },
    select: SELECT,
  }) as Promise<ThemeRow>;
}
