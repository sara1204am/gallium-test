import type { PrismaClient } from '@prisma/client';

export async function listAiSettings(prisma: PrismaClient, officeId: string | null) {
  const [capabilities, overrides] = await Promise.all([
    prisma.ai_capability.findMany({ orderBy: [{ tier: 'asc' }, { key: 'asc' }] }),
    prisma.office_ai_settings.findMany({ where: { officeId } }),
  ]);

  // Global defaults (officeId=null) — needed to check if global blocks office override
  const globals =
    officeId !== null
      ? await prisma.office_ai_settings.findMany({ where: { officeId: null } })
      : [];

  const overrideMap = new Map(overrides.map((o) => [o.capKey, o.enabled]));
  const globalMap = new Map(globals.map((g) => [g.capKey, g.enabled]));

  return capabilities.map((cap) => {
    const globalEnabled = globalMap.get(cap.key) ?? cap.defaultEnabled;
    const officeOverride = overrideMap.get(cap.key);
    const enabled =
      !globalEnabled
        ? false // global false blocks office overrides
        : (officeOverride ?? cap.defaultEnabled);

    return {
      key: cap.key,
      tier: cap.tier,
      description: cap.description,
      visibility: cap.visibility,
      defaultEnabled: cap.defaultEnabled,
      globalEnabled,
      enabled,
      overridden: officeOverride !== undefined,
      globallyDisabled: !globalEnabled && globalMap.has(cap.key),
    };
  });
}

export async function upsertAiSetting(
  prisma: PrismaClient,
  officeId: string | null,
  capKey: string,
  enabled: boolean,
  updatedBy: string,
) {
  return prisma.office_ai_settings.upsert({
    where: { officeId_capKey: { officeId: officeId as string, capKey } },
    update: { enabled, updatedBy, updatedAt: new Date() },
    create: { officeId, capKey, enabled, updatedBy },
  });
}

export async function deleteAiSetting(
  prisma: PrismaClient,
  officeId: string | null,
  capKey: string,
) {
  await prisma.office_ai_settings.deleteMany({ where: { officeId, capKey } });
}
