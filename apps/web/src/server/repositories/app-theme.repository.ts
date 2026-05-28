// NOTE: app_theme table was dropped in system-settings migration.
// This file is kept as a stub so theme.service.ts compiles until the legacy
// theme module is retired in Wave 3 of the system-settings feature.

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPrisma = any; // AI: any allowed because app_theme is dropped; stub until Wave 3 cleanup

export async function findTheme(
  _prisma: AnyPrisma,
  _officeId: string | null,
): Promise<ThemeRow | null> {
  return null;
}

export async function findGlobalTheme(_prisma: AnyPrisma): Promise<ThemeRow | null> {
  return null;
}

export async function upsertTheme(
  _prisma: AnyPrisma,
  _officeId: string | null,
  _data: Omit<ThemeRow, 'id' | 'officeId' | 'updatedAt'>,
): Promise<ThemeRow> {
  throw new Error('app_theme table removed — use system_setting repository instead');
}
