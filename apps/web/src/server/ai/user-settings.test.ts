import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ValidationError } from '@/server/http/errors';

vi.mock('@/server/repositories/user-ai-settings.repository', () => ({
  findByUserId: vi.fn(),
  upsertByUserId: vi.fn(),
}));

vi.mock('@/server/crypto/encrypt', () => ({
  encryptSecret: vi.fn((s: string) => `enc(${s})`),
  isEncryptionConfigured: vi.fn(() => true),
}));

import { getUserAiSettings, saveUserAiSettings } from './user-settings';
import { findByUserId, upsertByUserId } from '@/server/repositories/user-ai-settings.repository';
import { encryptSecret, isEncryptionConfigured } from '@/server/crypto/encrypt';
import type { UserAiSettingsPut } from '@/server/http/schemas/user-ai-settings';

const prisma = {} as never;

const FEATURES = {
  navigation: true,
  search: true,
  help: true,
  prefillBeneficiary: true,
  prefillAlert: true,
  voice: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isEncryptionConfigured).mockReturnValue(true);
});

describe('getUserAiSettings', () => {
  it('returns defaults when no row exists', async () => {
    vi.mocked(findByUserId).mockResolvedValue(null);
    const dto = await getUserAiSettings(prisma, 'u1');
    expect(dto.baseUrl).toBe('');
    expect(dto.hasApiKey).toBe(false);
    expect(dto.feedbackOptIn).toBe(true);
    expect(dto.memoryOptIn).toBe(false);
    expect(dto.featuresEnabled).toEqual(FEATURES);
  });

  it('maps a stored row and reports hasApiKey from apiKeyEnc presence', async () => {
    vi.mocked(findByUserId).mockResolvedValue({
      baseUrl: 'https://b',
      model: 'm',
      embeddingModel: 'em',
      featuresEnabled: { search: false },
      feedbackOptIn: false,
      memoryOptIn: true,
      historyOptIn: false,
      apiKeyEnc: 'cipher',
    } as never);
    const dto = await getUserAiSettings(prisma, 'u1');
    expect(dto.baseUrl).toBe('https://b');
    expect(dto.hasApiKey).toBe(true);
    // coerceFeatures keeps the stored boolean and defaults the rest.
    expect(dto.featuresEnabled.search).toBe(false);
    expect(dto.featuresEnabled.navigation).toBe(true);
  });

  it('never exposes the raw key — only hasApiKey', async () => {
    vi.mocked(findByUserId).mockResolvedValue({
      baseUrl: null, model: null, embeddingModel: null, featuresEnabled: {},
      feedbackOptIn: true, memoryOptIn: false, historyOptIn: true, apiKeyEnc: 'secret',
    } as never);
    const dto = await getUserAiSettings(prisma, 'u1');
    expect(JSON.stringify(dto)).not.toContain('secret');
    expect(dto.hasApiKey).toBe(true);
  });
});

describe('saveUserAiSettings', () => {
  const base: UserAiSettingsPut = {
    featuresEnabled: FEATURES,
    feedbackOptIn: true,
    memoryOptIn: false,
    historyOptIn: true,
  };

  beforeEach(() => {
    vi.mocked(findByUserId).mockResolvedValue(null);
  });

  it('encrypts a provided apiKey before persisting', async () => {
    await saveUserAiSettings(prisma, 'u1', { ...base, apiKey: 'sk-123' });
    expect(encryptSecret).toHaveBeenCalledWith('sk-123');
    expect(vi.mocked(upsertByUserId).mock.calls[0]?.[2]).toMatchObject({ apiKeyEnc: 'enc(sk-123)' });
  });

  it('throws ValidationError when encryption is not configured', async () => {
    vi.mocked(isEncryptionConfigured).mockReturnValue(false);
    await expect(saveUserAiSettings(prisma, 'u1', { ...base, apiKey: 'sk-123' })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('sets apiKeyEnc to null when clearApiKey is true', async () => {
    await saveUserAiSettings(prisma, 'u1', { ...base, clearApiKey: true });
    expect(vi.mocked(upsertByUserId).mock.calls[0]?.[2]).toMatchObject({ apiKeyEnc: null });
  });

  it('leaves the stored key untouched (undefined) when no apiKey is given', async () => {
    await saveUserAiSettings(prisma, 'u1', base);
    expect(vi.mocked(upsertByUserId).mock.calls[0]?.[2]?.apiKeyEnc).toBeUndefined();
  });

  it('trims and null-coalesces empty string fields', async () => {
    await saveUserAiSettings(prisma, 'u1', { ...base, baseUrl: '  ', model: ' m ' });
    const payload = vi.mocked(upsertByUserId).mock.calls[0]?.[2];
    expect(payload?.baseUrl).toBeNull();
    expect(payload?.model).toBe('m');
  });
});
