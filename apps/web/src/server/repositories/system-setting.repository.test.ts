import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  findAllSettings,
  findSetting,
  upsertSystemSetting,
} from './system-setting.repository';

const findManyMock = vi.fn();
const findUniqueMock = vi.fn();
const upsertMock = vi.fn();
const prismaMock = {
  system_setting: {
    findMany: findManyMock,
    findUnique: findUniqueMock,
    upsert: upsertMock,
  },
} as unknown as Parameters<typeof findAllSettings>[0];

beforeEach(() => {
  findManyMock.mockReset();
  findUniqueMock.mockReset();
  upsertMock.mockReset();
});

describe('system-setting.repository', () => {
  it('findAllSettings returns object keyed by setting key', async () => {
    findManyMock.mockResolvedValue([
      { key: 'theme_default', value: 'default' },
      { key: 'default_locale', value: 'es' },
    ]);
    const result = await findAllSettings(prismaMock);
    expect(result).toEqual({ theme_default: 'default', default_locale: 'es' });
  });

  it('findSetting returns value for key', async () => {
    findUniqueMock.mockResolvedValue({ key: 'theme_mode', value: 'dark' });
    const v = await findSetting(prismaMock, 'theme_mode');
    expect(v).toBe('dark');
  });

  it('findSetting returns null for missing key', async () => {
    findUniqueMock.mockResolvedValue(null);
    const v = await findSetting(prismaMock, 'theme_mode');
    expect(v).toBeNull();
  });

  it('upsertSystemSetting calls upsert with proper args', async () => {
    upsertMock.mockResolvedValue(undefined);
    await upsertSystemSetting(prismaMock, 'theme_default', 'ocean', 'user-1');
    expect(upsertMock).toHaveBeenCalledWith({
      where: { key: 'theme_default' },
      create: { key: 'theme_default', value: 'ocean', updatedBy: 'user-1' },
      update: { value: 'ocean', updatedBy: 'user-1' },
    });
  });
});
