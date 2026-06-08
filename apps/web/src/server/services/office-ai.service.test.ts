import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as aiClient from '../ai/client';
import * as geocoding from './geocoding.service';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../ai/client', () => ({ llm: vi.fn() }));
vi.mock('./geocoding.service', () => ({ geocode: vi.fn() }));
vi.mock('../ai/langfuse', () => ({ getLangfuse: () => null }));

import { officeFillGps, officeStandardizeAddress } from './office-ai.service';
import { BadRequestError, ForbiddenError } from '../http/errors';

const logCreate = vi.fn().mockReturnValue(Promise.resolve());
const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: { ai_prompt_log: { create: logCreate } } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const roles = ['admin'];
const completeMock = vi.fn();

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(aiClient.llm).mockReturnValue({ complete: completeMock } as never);
  vi.mocked(geocoding.geocode).mockReset();
  completeMock.mockReset();
  logCreate.mockClear();
});

describe('office-ai.service — officeFillGps', () => {
  it('throws ForbiddenError when AI read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(officeFillGps(ctx, roles, { address: 'x' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws missing_info when no fields provided', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await expect(officeFillGps(ctx, roles, {})).rejects.toMatchObject({ code: 'missing_info' });
  });

  it('returns gpsCoordinates from geocode result', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(geocoding.geocode).mockResolvedValue({ latitude: 40.4, longitude: -3.7, provider: 'stub' });
    const result = await officeFillGps(ctx, roles, { address: 'Madrid', countryCt: 'ES' });
    expect(result).toEqual({ gpsCoordinates: '40.4,-3.7' });
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('falls back to LLM when geocode returns null', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(geocoding.geocode).mockResolvedValue(null);
    completeMock.mockResolvedValue({ text: '{"lat":48.85,"lng":2.35}', model: 'm', usage: {} });
    const result = await officeFillGps(ctx, roles, { cityCt: 'Paris' });
    expect(result).toEqual({ gpsCoordinates: '48.85,2.35' });
    expect(completeMock).toHaveBeenCalledOnce();
  });

  it('throws gps_unresolved when geocode and LLM both fail', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(geocoding.geocode).mockResolvedValue(null);
    completeMock.mockResolvedValue({ text: 'no idea', model: 'm', usage: {} });
    await expect(officeFillGps(ctx, roles, { cityCt: 'Nowhere' })).rejects.toMatchObject({
      code: 'gps_unresolved',
    });
  });
});

describe('office-ai.service — officeStandardizeAddress', () => {
  it('throws ForbiddenError when AI read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(officeStandardizeAddress(ctx, roles, { address: 'x' })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it('returns parsed fields when LLM returns valid JSON', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({
      text: '{"addressStreet":"Calle Mayor 1","addressCity":"Madrid","addressCountry":"Spain"}',
      model: 'm',
      usage: {},
    });
    const result = await officeStandardizeAddress(ctx, roles, { address: 'calle mayor 1 madrid' });
    expect(result).toMatchObject({
      addressStreet: 'Calle Mayor 1',
      addressCity: 'Madrid',
      addressCountry: 'Spain',
    });
    expect(logCreate).toHaveBeenCalledOnce();
  });

  it('throws ai_invalid_response when LLM returns junk', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: 'not json at all', model: 'm', usage: {} });
    await expect(
      officeStandardizeAddress(ctx, roles, { address: 'x' }),
    ).rejects.toMatchObject({ code: 'ai_invalid_response' });
  });
});
