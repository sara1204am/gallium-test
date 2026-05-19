import type { PrismaClient } from '@prisma/client';

export type BrowserPresetRow = {
  id: string;
  userId: string;
  moduleId: string;
  name: string;
  filters: unknown;
  sort: unknown;
  hiddenColumns: unknown;
  isDefault: boolean;
  createdAt: Date;
};

export async function listPresets(
  prisma: PrismaClient,
  userId: string,
  moduleId: string,
): Promise<BrowserPresetRow[]> {
  return prisma.user_browser_preset.findMany({
    where: { userId, moduleId },
    orderBy: { createdAt: 'asc' },
  }) as unknown as BrowserPresetRow[];
}

export async function createPreset(
  prisma: PrismaClient,
  data: {
    userId: string;
    moduleId: string;
    name: string;
    filters: unknown;
    sort?: unknown;
    hiddenColumns: string[];
    isDefault: boolean;
  },
): Promise<BrowserPresetRow> {
  if (data.isDefault) {
    await prisma.user_browser_preset.updateMany({
      where: { userId: data.userId, moduleId: data.moduleId, isDefault: true },
      data: { isDefault: false },
    });
  }
  return prisma.user_browser_preset.create({
    data: {
      userId: data.userId,
      moduleId: data.moduleId,
      name: data.name,
      filters: data.filters as never,
      sort: data.sort as never ?? null,
      hiddenColumns: data.hiddenColumns as never,
      isDefault: data.isDefault,
    },
  }) as unknown as BrowserPresetRow;
}

export async function deletePreset(prisma: PrismaClient, id: string, userId: string): Promise<void> {
  await prisma.user_browser_preset.deleteMany({ where: { id, userId } });
}
