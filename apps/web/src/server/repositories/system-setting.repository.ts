import type { Prisma, PrismaClient } from '@prisma/client';
import type { SystemSettingKey } from '../system-settings/constants';

type Tx = PrismaClient | Prisma.TransactionClient;

export async function findAllSettings(
  prisma: Tx,
): Promise<Partial<Record<SystemSettingKey, Prisma.JsonValue>>> {
  const rows = await prisma.system_setting.findMany({
    select: { key: true, value: true },
  });
  const out: Partial<Record<SystemSettingKey, Prisma.JsonValue>> = {};
  for (const r of rows) out[r.key as SystemSettingKey] = r.value as Prisma.JsonValue;
  return out;
}

export async function findSetting(
  prisma: Tx,
  key: SystemSettingKey,
): Promise<Prisma.JsonValue | null> {
  const row = await prisma.system_setting.findUnique({
    where: { key },
    select: { value: true },
  });
  return row ? (row.value as Prisma.JsonValue) : null;
}

export async function upsertSystemSetting(
  prisma: Tx,
  key: SystemSettingKey,
  value: Prisma.InputJsonValue,
  updatedBy: string,
): Promise<void> {
  await prisma.system_setting.upsert({
    where: { key },
    create: { key, value, updatedBy },
    update: { value, updatedBy },
  });
}
