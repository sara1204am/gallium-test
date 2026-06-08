import type { Prisma, PrismaClient } from '@prisma/client';

export function findByUserId(prisma: PrismaClient, userId: string) {
  return prisma.user_ai_settings.findUnique({ where: { userId } });
}

export interface UpsertUserAiSettingsData {
  /** `undefined` leaves the stored key unchanged; `null` clears it. */
  apiKeyEnc?: string | null;
  baseUrl: string | null;
  model: string | null;
  embeddingModel: string | null;
  featuresEnabled: Prisma.InputJsonValue;
  feedbackOptIn: boolean;
  memoryOptIn: boolean;
  historyOptIn: boolean;
}

export function upsertByUserId(prisma: PrismaClient, userId: string, data: UpsertUserAiSettingsData) {
  const { apiKeyEnc, ...rest } = data;
  const keyPatch = apiKeyEnc === undefined ? {} : { apiKeyEnc };
  return prisma.user_ai_settings.upsert({
    where: { userId },
    create: { userId, ...rest, ...keyPatch },
    update: { ...rest, ...keyPatch },
  });
}
