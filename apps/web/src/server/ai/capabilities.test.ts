import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as repo from '../repositories/office-ai-settings.repository';

vi.mock('../repositories/office-ai-settings.repository', () => ({
  listAiSettings: vi.fn(),
}));

import { getAICapabilities, isCapabilityEnabled } from './capabilities';
import type { RequestContext } from '../http/context';

type Setting = Awaited<ReturnType<typeof repo.listAiSettings>>[number];

function setting(overrides: Partial<Setting> & Pick<Setting, 'key'>): Setting {
  return {
    key: overrides.key,
    tier: overrides.tier ?? 1,
    description: overrides.description ?? '',
    visibility: overrides.visibility ?? 'disabled-message',
    defaultEnabled: overrides.defaultEnabled ?? false,
    globalEnabled: overrides.globalEnabled ?? true,
    enabled: overrides.enabled ?? false,
    overridden: overrides.overridden ?? false,
    globallyDisabled: overrides.globallyDisabled ?? false,
  };
}

function makeCtx(officeIds: string[]): RequestContext {
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma: {} as never,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: {} as never,
    user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds },
  };
}

beforeEach(() => {
  vi.mocked(repo.listAiSettings).mockReset();
});

describe('getAICapabilities', () => {
  it('scopes to the user primary office and maps enabled+visibility from the merge', async () => {
    vi.mocked(repo.listAiSettings).mockResolvedValue([
      setting({ key: 'ai.form-builder-nl', enabled: true, visibility: 'disabled-message' }),
      setting({ key: 'ai.databrowser', enabled: false, visibility: 'hidden' }),
    ]);

    const ctx = makeCtx(['office-1', 'office-2']);
    const map = await getAICapabilities(ctx);

    expect(repo.listAiSettings).toHaveBeenCalledWith(ctx.prisma, 'office-1');
    expect(map).toEqual({
      'ai.form-builder-nl': { enabled: true, visibility: 'disabled-message' },
      'ai.databrowser': { enabled: false, visibility: 'hidden' },
    });
  });

  it('falls back to officeId=null when the user has no office', async () => {
    vi.mocked(repo.listAiSettings).mockResolvedValue([]);
    const ctx = makeCtx([]);
    await getAICapabilities(ctx);
    expect(repo.listAiSettings).toHaveBeenCalledWith(ctx.prisma, null);
  });
});

describe('isCapabilityEnabled', () => {
  it('returns the merged enabled flag for the requested capability', async () => {
    vi.mocked(repo.listAiSettings).mockResolvedValue([
      setting({ key: 'ai.form-builder-nl', enabled: true }),
    ]);
    await expect(isCapabilityEnabled(makeCtx(['office-1']), 'ai.form-builder-nl')).resolves.toBe(
      true,
    );
  });

  it('returns false for an unknown capability key', async () => {
    vi.mocked(repo.listAiSettings).mockResolvedValue([
      setting({ key: 'ai.form-builder-nl', enabled: true }),
    ]);
    await expect(isCapabilityEnabled(makeCtx(['office-1']), 'ai.unknown')).resolves.toBe(false);
  });
});
