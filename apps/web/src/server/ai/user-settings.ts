// Per-user AI assistant settings service. Maps the DB row to a DTO that NEVER
// exposes the API key in clear (write-only); the DTO reports `hasApiKey` only.

import type { PrismaClient } from '@prisma/client';
import { ValidationError } from '@/server/http/errors';
import { encryptSecret, isEncryptionConfigured } from '@/server/crypto/encrypt';
import { findByUserId, upsertByUserId } from '@/server/repositories/user-ai-settings.repository';
import type { FeaturesEnabledInput, UserAiSettingsPut } from '@/server/http/schemas/user-ai-settings';

const DEFAULT_FEATURES: FeaturesEnabledInput = {
  navigation: true,
  search: true,
  help: true,
  prefillBeneficiary: true,
  prefillAlert: true,
  voice: true,
};

export interface UserAiSettingsDto {
  baseUrl: string;
  model: string;
  embeddingModel: string;
  featuresEnabled: FeaturesEnabledInput;
  feedbackOptIn: boolean;
  memoryOptIn: boolean;
  historyOptIn: boolean;
  /** Whether a BYO key is stored (the key itself is never returned). */
  hasApiKey: boolean;
}

function coerceFeatures(value: unknown): FeaturesEnabledInput {
  const v = (value ?? {}) as Record<string, unknown>;
  const pick = (k: keyof FeaturesEnabledInput): boolean =>
    typeof v[k] === 'boolean' ? (v[k] as boolean) : DEFAULT_FEATURES[k];
  return {
    navigation: pick('navigation'),
    search: pick('search'),
    help: pick('help'),
    prefillBeneficiary: pick('prefillBeneficiary'),
    prefillAlert: pick('prefillAlert'),
    voice: pick('voice'),
  };
}

export async function getUserAiSettings(prisma: PrismaClient, userId: string): Promise<UserAiSettingsDto> {
  const row = await findByUserId(prisma, userId);
  if (!row) {
    return {
      baseUrl: '',
      model: '',
      embeddingModel: '',
      featuresEnabled: DEFAULT_FEATURES,
      feedbackOptIn: true,
      memoryOptIn: false,
      historyOptIn: true,
      hasApiKey: false,
    };
  }
  return {
    baseUrl: row.baseUrl ?? '',
    model: row.model ?? '',
    embeddingModel: row.embeddingModel ?? '',
    featuresEnabled: coerceFeatures(row.featuresEnabled),
    feedbackOptIn: row.feedbackOptIn,
    memoryOptIn: row.memoryOptIn,
    historyOptIn: row.historyOptIn,
    hasApiKey: Boolean(row.apiKeyEnc),
  };
}

export async function saveUserAiSettings(
  prisma: PrismaClient,
  userId: string,
  input: UserAiSettingsPut,
): Promise<UserAiSettingsDto> {
  let apiKeyEnc: string | null | undefined;
  if (input.clearApiKey) {
    apiKeyEnc = null;
  } else if (input.apiKey && input.apiKey.length > 0) {
    if (!isEncryptionConfigured()) throw new ValidationError('encryption_not_configured');
    apiKeyEnc = encryptSecret(input.apiKey);
  } else {
    apiKeyEnc = undefined; // leave the stored key unchanged
  }

  await upsertByUserId(prisma, userId, {
    apiKeyEnc,
    baseUrl: input.baseUrl?.trim() || null,
    model: input.model?.trim() || null,
    embeddingModel: input.embeddingModel?.trim() || null,
    featuresEnabled: input.featuresEnabled,
    feedbackOptIn: input.feedbackOptIn,
    memoryOptIn: input.memoryOptIn,
    historyOptIn: input.historyOptIn,
  });

  return getUserAiSettings(prisma, userId);
}
