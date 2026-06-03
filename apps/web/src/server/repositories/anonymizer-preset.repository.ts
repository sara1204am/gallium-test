import type { Prisma, PrismaClient } from '@prisma/client';
import type { AnonymizerPreset } from '@ga10/shared/types/anonymizer';

type Tx = PrismaClient | Prisma.TransactionClient;

function toDto(row: {
  id: string;
  name: string;
  description: string | null;
  rule: string;
  icon: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}): AnonymizerPreset {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    rule: row.rule,
    icon: row.icon,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPresets(prisma: Tx): Promise<AnonymizerPreset[]> {
  const rows = await prisma.anonymizer_preset.findMany({ orderBy: { name: 'asc' } });
  return rows.map(toDto);
}

export async function getPreset(prisma: Tx, id: string): Promise<AnonymizerPreset | null> {
  const row = await prisma.anonymizer_preset.findUnique({ where: { id } });
  return row ? toDto(row) : null;
}

export async function getPresetsByIds(
  prisma: Tx,
  ids: string[],
): Promise<Map<string, AnonymizerPreset>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.anonymizer_preset.findMany({ where: { id: { in: ids } } });
  return new Map(rows.map((r) => [r.id, toDto(r)]));
}

export async function createPreset(
  prisma: Tx,
  input: { name: string; description?: string | null; rule: string; icon?: string | null; createdBy: string },
): Promise<AnonymizerPreset> {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 30);
  const row = await prisma.anonymizer_preset.create({
    data: {
      id,
      name: input.name,
      description: input.description ?? null,
      rule: input.rule,
      icon: input.icon ?? null,
      createdBy: input.createdBy,
    },
  });
  return toDto(row);
}

export async function updatePreset(
  prisma: Tx,
  id: string,
  patch: { name?: string; description?: string | null; rule?: string; icon?: string | null },
): Promise<AnonymizerPreset> {
  const row = await prisma.anonymizer_preset.update({
    where: { id },
    data: {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.rule !== undefined ? { rule: patch.rule } : {}),
      ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
    },
  });
  return toDto(row);
}

export async function deletePreset(prisma: Tx, id: string): Promise<void> {
  await prisma.anonymizer_preset.delete({ where: { id } });
}
