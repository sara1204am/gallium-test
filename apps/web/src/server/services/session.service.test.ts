// Unit tests for session.service.ts (AUTH-005). Mocks the acl boundary and the
// session / refresh-token repositories; drives the service against a fake ctx.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as sessionRepo from '../repositories/session.repository';
import * as refreshRepo from '../repositories/refresh-token.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/session.repository', () => ({
  findSessionByFamilyId: vi.fn(),
  listActiveSessions: vi.fn(),
  revokeSessionByFamilyId: vi.fn(),
  upsertSession: vi.fn(),
}));

vi.mock('../repositories/refresh-token.repository', () => ({ revokeFamily: vi.fn() }));

import {
  generateSessionFamilyId,
  recordSessionRefresh,
  listActiveSessionsService,
  listOwnSessionsService,
  revokeSessionService,
  revokeOwnSessionService,
  revokeAllSessionsForUser,
} from './session.service';
import { ForbiddenError, NotFoundError } from '../http/errors';
import type { SessionWithRelations } from '../repositories/session.repository';

function makeCtx(roles: string[] = ['admin']) {
  const tx = {} as never;
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma: {
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    } as never,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
    user: { id: 'me', email: 'me@test.com', roles, officeIds: [] },
  };
}

const staffSession = {
  familyId: 'fam-1',
  kind: 'STAFF',
  beneficiaryId: null,
} as unknown as SessionWithRelations;

const portalSession = {
  familyId: 'fam-p',
  kind: 'PORTAL',
  beneficiaryId: 'ben-1',
} as unknown as SessionWithRelations;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(sessionRepo.findSessionByFamilyId).mockReset();
  vi.mocked(sessionRepo.listActiveSessions).mockReset();
  vi.mocked(sessionRepo.revokeSessionByFamilyId).mockReset();
  vi.mocked(sessionRepo.upsertSession).mockReset();
  vi.mocked(refreshRepo.revokeFamily).mockReset();
});

describe('generateSessionFamilyId', () => {
  it('returns a 32-char hex string (16 random bytes)', () => {
    const id = generateSessionFamilyId();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
  });

  it('returns a different value each call', () => {
    expect(generateSessionFamilyId()).not.toBe(generateSessionFamilyId());
  });
});

describe('recordSessionRefresh', () => {
  it('delegates to upsertSession with the input', async () => {
    vi.mocked(sessionRepo.upsertSession).mockResolvedValue({} as never);
    const db = {} as never;
    const input = { familyId: 'f', kind: 'STAFF' as const, expiresAt: new Date() };
    await recordSessionRefresh(db, input);
    expect(sessionRepo.upsertSession).toHaveBeenCalledWith(db, input);
  });
});

describe('listActiveSessionsService', () => {
  it('throws ForbiddenError when log read is denied', async () => {
    const ctx = makeCtx([]);
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listActiveSessionsService(ctx, { limit: 20 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('lists sessions when permitted', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(sessionRepo.listActiveSessions).mockResolvedValue({ rows: [staffSession], nextCursor: null });
    const result = await listActiveSessionsService(ctx, { limit: 20 });
    expect(result.rows).toHaveLength(1);
    expect(sessionRepo.listActiveSessions).toHaveBeenCalledWith(ctx.prisma, { limit: 20 });
  });
});

describe('listOwnSessionsService', () => {
  it('scopes the listing to the beneficiaryId with no ACL gate', async () => {
    const ctx = makeCtx([]);
    vi.mocked(sessionRepo.listActiveSessions).mockResolvedValue({ rows: [portalSession], nextCursor: null });
    const result = await listOwnSessionsService(ctx, 'ben-1', { limit: 10 });
    expect(result.rows).toHaveLength(1);
    expect(acl.enforce).not.toHaveBeenCalled();
    expect(sessionRepo.listActiveSessions).toHaveBeenCalledWith(ctx.prisma, {
      beneficiaryId: 'ben-1',
      cursor: undefined,
      limit: 10,
    });
  });
});

describe('revokeSessionService', () => {
  it('throws ForbiddenError when log read denied', async () => {
    const ctx = makeCtx([]);
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(revokeSessionService(ctx, 'fam-1', 'admin_action')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when write grant is missing (read-only log access)', async () => {
    const ctx = makeCtx();
    // First enforce (log:* read) passes, second (user:* write) fails.
    vi.mocked(acl.enforce)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await expect(revokeSessionService(ctx, 'fam-1', 'admin_action')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the session does not exist', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(sessionRepo.findSessionByFamilyId).mockResolvedValue(null);
    await expect(revokeSessionService(ctx, 'missing', 'admin_action')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('revokes a STAFF session and cascades the refresh-token family', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(sessionRepo.findSessionByFamilyId).mockResolvedValue(staffSession);
    vi.mocked(sessionRepo.revokeSessionByFamilyId).mockResolvedValue({ count: 1 });
    vi.mocked(refreshRepo.revokeFamily).mockResolvedValue(3);
    const result = await revokeSessionService(ctx, 'fam-1', 'admin_action');
    expect(result).toMatchObject({ revokedSession: true, revokedRefreshTokens: 3 });
    expect(refreshRepo.revokeFamily).toHaveBeenCalled();
  });

  it('does NOT cascade refresh tokens for a PORTAL session', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(sessionRepo.findSessionByFamilyId).mockResolvedValue(portalSession);
    vi.mocked(sessionRepo.revokeSessionByFamilyId).mockResolvedValue({ count: 1 });
    const result = await revokeSessionService(ctx, 'fam-p', 'admin_action');
    expect(result.revokedRefreshTokens).toBe(0);
    expect(refreshRepo.revokeFamily).not.toHaveBeenCalled();
  });

  it('throws NotFoundError if the row vanishes after revoke (refetch miss)', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(sessionRepo.findSessionByFamilyId)
      .mockResolvedValueOnce(staffSession) // initial existence check
      .mockResolvedValueOnce(null); // refetch after revoke
    vi.mocked(sessionRepo.revokeSessionByFamilyId).mockResolvedValue({ count: 1 });
    vi.mocked(refreshRepo.revokeFamily).mockResolvedValue(0);
    await expect(revokeSessionService(ctx, 'fam-1', 'admin_action')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('revokeOwnSessionService', () => {
  it('throws NotFoundError when the session does not exist', async () => {
    const ctx = makeCtx([]);
    vi.mocked(sessionRepo.findSessionByFamilyId).mockResolvedValue(null);
    await expect(revokeOwnSessionService(ctx, 'ben-1', 'fam-p', 'self')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns 404 (not 403) when the session belongs to another beneficiary', async () => {
    const ctx = makeCtx([]);
    vi.mocked(sessionRepo.findSessionByFamilyId).mockResolvedValue(portalSession); // beneficiaryId ben-1
    await expect(revokeOwnSessionService(ctx, 'other-ben', 'fam-p', 'self')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('revokes the caller own session (no refresh cascade)', async () => {
    const ctx = makeCtx([]);
    vi.mocked(sessionRepo.findSessionByFamilyId).mockResolvedValue(portalSession);
    vi.mocked(sessionRepo.revokeSessionByFamilyId).mockResolvedValue({ count: 1 });
    const result = await revokeOwnSessionService(ctx, 'ben-1', 'fam-p', 'self');
    expect(result).toMatchObject({ revokedSession: true, revokedRefreshTokens: 0 });
    expect(refreshRepo.revokeFamily).not.toHaveBeenCalled();
  });
});

describe('revokeAllSessionsForUser', () => {
  it('revokes every active STAFF family and sums the counts', async () => {
    const prisma = {
      session: {
        findMany: vi.fn().mockResolvedValue([{ familyId: 'fam-1' }, { familyId: 'fam-2' }]),
      },
    } as never;
    vi.mocked(sessionRepo.revokeSessionByFamilyId)
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    const count = await revokeAllSessionsForUser(prisma, 'u1', 'kill_switch');
    expect(count).toBe(2);
    expect(sessionRepo.revokeSessionByFamilyId).toHaveBeenCalledTimes(2);
  });

  it('returns 0 when the user has no active STAFF sessions', async () => {
    const prisma = { session: { findMany: vi.fn().mockResolvedValue([]) } } as never;
    const count = await revokeAllSessionsForUser(prisma, 'u1', 'kill_switch');
    expect(count).toBe(0);
    expect(sessionRepo.revokeSessionByFamilyId).not.toHaveBeenCalled();
  });
});
