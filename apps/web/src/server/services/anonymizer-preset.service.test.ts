import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../repositories/anonymizer-preset.repository', () => ({
  listPresets: vi.fn(),
  getPreset: vi.fn(),
  createPreset: vi.fn(),
  updatePreset: vi.fn(),
  deletePreset: vi.fn(),
}));

import * as repo from '../repositories/anonymizer-preset.repository';
import {
  listPresetsService,
  getPresetService,
  createPresetService,
  updatePresetService,
  deletePresetService,
  previewService,
} from './anonymizer-preset.service';
import { BadRequestError, ForbiddenError, NotFoundError } from '../http/errors';

function ctx(roles: string[] = ['admin'], userId = 'u1') {
  return { prisma: {} as never, user: roles.length ? { id: userId, roles } : undefined } as never;
}

const VALID_RULE = 'person.firstName';

beforeEach(() => vi.clearAllMocks());

describe('authorization', () => {
  it('listPresetsService forbids a non-admin', async () => {
    await expect(listPresetsService(ctx(['viewer']))).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('createPresetService forbids a non-admin', async () => {
    await expect(createPresetService(ctx(['viewer']), {})).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('previewService forbids a non-admin', async () => {
    await expect(previewService(ctx(['viewer']), {})).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('super_admin is allowed', async () => {
    vi.mocked(repo.listPresets).mockResolvedValue([] as never);
    await expect(listPresetsService(ctx(['super_admin']))).resolves.toBeDefined();
  });
});

describe('listPresetsService', () => {
  it('returns system presets + custom rows', async () => {
    vi.mocked(repo.listPresets).mockResolvedValue([{ id: 'c1' }] as never);
    const res = await listPresetsService(ctx());
    expect(res.custom).toEqual([{ id: 'c1' }]);
    expect(Array.isArray(res.system)).toBe(true);
    expect(res.system.length).toBeGreaterThan(0);
  });
});

describe('getPresetService', () => {
  it('throws NotFound when absent', async () => {
    vi.mocked(repo.getPreset).mockResolvedValue(null);
    await expect(getPresetService(ctx(), 'x')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('returns the row when found', async () => {
    vi.mocked(repo.getPreset).mockResolvedValue({ id: 'p1' } as never);
    await expect(getPresetService(ctx(), 'p1')).resolves.toMatchObject({ id: 'p1' });
  });
});

describe('createPresetService', () => {
  it('rejects an invalid payload', async () => {
    await expect(createPresetService(ctx(), { name: '' })).rejects.toMatchObject({
      constructor: BadRequestError, code: 'invalid_preset_payload',
    });
  });

  it('rejects a rule that fails the faker-rule schema regex', async () => {
    // Uppercase first segment violates FAKER_RULE_REGEX -> schema rejects first.
    await expect(createPresetService(ctx(), { name: 'N', rule: 'Person.firstName' }))
      .rejects.toMatchObject({ code: 'invalid_preset_payload' });
  });

  it('trims fields and forwards createdBy', async () => {
    vi.mocked(repo.createPreset).mockResolvedValue({ id: 'p1' } as never);
    await createPresetService(ctx(), {
      name: '  Name  ', description: '  desc  ', rule: VALID_RULE, icon: '  star  ',
    });
    expect(repo.createPreset).toHaveBeenCalledWith({}, expect.objectContaining({
      name: 'Name', description: 'desc', rule: VALID_RULE, icon: 'star', createdBy: 'u1',
    }));
  });
});

describe('updatePresetService', () => {
  it('rejects an invalid payload', async () => {
    await expect(updatePresetService(ctx(), 'p1', { name: '' })).rejects.toMatchObject({ code: 'invalid_preset_payload' });
  });
  it('throws NotFound when the target is missing', async () => {
    vi.mocked(repo.getPreset).mockResolvedValue(null);
    await expect(updatePresetService(ctx(), 'p1', { name: 'New' })).rejects.toBeInstanceOf(NotFoundError);
  });
  it('applies only the provided fields (partial update)', async () => {
    vi.mocked(repo.getPreset).mockResolvedValue({ id: 'p1' } as never);
    vi.mocked(repo.updatePreset).mockResolvedValue({ id: 'p1' } as never);
    await updatePresetService(ctx(), 'p1', { name: '  Renamed  ', description: null });
    expect(repo.updatePreset).toHaveBeenCalledWith({}, 'p1', { name: 'Renamed', description: null });
  });
});

describe('deletePresetService', () => {
  it('throws NotFound when absent', async () => {
    vi.mocked(repo.getPreset).mockResolvedValue(null);
    await expect(deletePresetService(ctx(), 'p1')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('deletes when present', async () => {
    vi.mocked(repo.getPreset).mockResolvedValue({ id: 'p1' } as never);
    vi.mocked(repo.deletePreset).mockResolvedValue(undefined as never);
    await expect(deletePresetService(ctx(), 'p1')).resolves.toBeUndefined();
    expect(repo.deletePreset).toHaveBeenCalledWith({}, 'p1');
  });
});

describe('previewService', () => {
  it('rejects an invalid rule', async () => {
    await expect(previewService(ctx(), { rule: 'BAD.Rule!!' })).rejects.toMatchObject({ code: 'invalid_rule' });
  });
  it('resolves a real faker value to a non-empty string', async () => {
    const res = await previewService(ctx(), { rule: VALID_RULE });
    expect(res.rule).toBe(VALID_RULE);
    expect(typeof res.value).toBe('string');
    expect(res.value.length).toBeGreaterThan(0);
  });
});
