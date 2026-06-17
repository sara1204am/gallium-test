/**
 * Tests for report-acl.service (P1-3). Each `requireX` helper must:
 *  - throw ForbiddenError when enforceForUser returns false (role WITHOUT tuple)
 *  - resolve (no throw) when enforceForUser returns true (role WITH tuple)
 * and must call enforceForUser with the exact seeded (object, action) pair and
 * the UNPREFIXED roles array.
 *
 * Boundary mocks: the `prisma` singleton + the `enforceForUser` ACL helper.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/prisma', () => ({ prisma: {} }));
vi.mock('@/server/auth/acl', () => ({ enforceForUser: vi.fn() }));

import { enforceForUser } from '@/server/auth/acl';
import { ForbiddenError } from '@/server/http/errors';
import {
  requireSchedule,
  requireBroadcast,
  requireApiKeyAdmin,
  requirePkiAdmin,
  requireDatasourceAdmin,
  isReportPublisher,
} from './report-acl.service';

const enforce = enforceForUser as unknown as ReturnType<typeof vi.fn>;

const EDITOR = { userId: 'u-editor', roles: ['editor'] };
const VIEWER = { userId: 'u-viewer', roles: ['viewer'] };

beforeEach(() => {
  vi.clearAllMocks();
});

describe.each([
  ['requireSchedule', requireSchedule, 'report:schedule', 'write'] as const,
  ['requireBroadcast', requireBroadcast, 'report:broadcast', 'write'] as const,
  ['requireApiKeyAdmin', requireApiKeyAdmin, 'report:apikey', 'admin'] as const,
  ['requirePkiAdmin', requirePkiAdmin, 'report:pki', 'admin'] as const,
  ['requireDatasourceAdmin', requireDatasourceAdmin, 'datasource:*', 'admin'] as const,
])('%s', (_name, fn, obj, act) => {
  it(`throws ForbiddenError when the role lacks ${obj}:${act}`, async () => {
    enforce.mockResolvedValue(false);
    await expect(fn(VIEWER)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it(`resolves and enforces the exact (${obj}, ${act}) tuple with unprefixed roles`, async () => {
    enforce.mockResolvedValue(true);
    await expect(fn(EDITOR)).resolves.toBeUndefined();
    expect(enforce).toHaveBeenCalledWith(expect.anything(), 'u-editor', ['editor'], obj, act);
  });
});

describe('isReportPublisher', () => {
  it('returns false (no throw) when the role lacks report:publish write', async () => {
    enforce.mockResolvedValue(false);
    await expect(isReportPublisher(EDITOR)).resolves.toBe(false);
    expect(enforce).toHaveBeenCalledWith(expect.anything(), 'u-editor', ['editor'], 'report:publish', 'write');
  });

  it('returns true when the role holds report:publish write', async () => {
    enforce.mockResolvedValue(true);
    await expect(isReportPublisher({ userId: 'u-admin', roles: ['admin'] })).resolves.toBe(true);
  });
});
