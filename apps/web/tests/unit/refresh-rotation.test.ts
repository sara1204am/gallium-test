// AUTH-002 — refresh-token rotation + family revocation.
//
// Unit-level: the repository layer is mocked, so these tests exercise the
// service's rotation / reuse-detection / concurrency logic without a DB.
// The `prisma.$transaction(cb)` is stubbed to invoke its callback with a fake
// `tx` (the same mocked repo functions ignore the client arg).
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ─── Mocks (hoisted before the source import) ─────────────────────────────────

vi.mock('@/server/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() },
}));

const repo = {
  createRefreshToken: vi.fn(),
  findByTokenHash: vi.fn(),
  revokeIfActive: vi.fn(),
  revokeIfActiveWithReplacement: vi.fn(),
  revokeFamily: vi.fn(),
  revokeAllForUser: vi.fn(),
};
vi.mock('@/server/repositories/refresh-token.repository', () => ({
  createRefreshToken: (...a: unknown[]) => repo.createRefreshToken(...a),
  findByTokenHash: (...a: unknown[]) => repo.findByTokenHash(...a),
  revokeIfActive: (...a: unknown[]) => repo.revokeIfActive(...a),
  revokeIfActiveWithReplacement: (...a: unknown[]) =>
    repo.revokeIfActiveWithReplacement(...a),
  revokeFamily: (...a: unknown[]) => repo.revokeFamily(...a),
  revokeAllForUser: (...a: unknown[]) => repo.revokeAllForUser(...a),
}));

// IMP-1: session tracking — mock the session repository so the auth-refresh
// service can call into it without a real Prisma client.
const sessionRepo = {
  upsertSession: vi.fn().mockResolvedValue({}),
  revokeSessionByFamilyId: vi.fn().mockResolvedValue({ count: 0 }),
  revokeAllSessionsForUser: vi.fn().mockResolvedValue({ count: 0 }),
  revokeAllSessionsForBeneficiary: vi.fn().mockResolvedValue({ count: 0 }),
  listActiveSessions: vi.fn().mockResolvedValue({ rows: [], nextCursor: null }),
};
vi.mock('@/server/repositories/session.repository', () => ({
  upsertSession: (...a: unknown[]) => sessionRepo.upsertSession(...a),
  revokeSessionByFamilyId: (...a: unknown[]) => sessionRepo.revokeSessionByFamilyId(...a),
  revokeAllSessionsForUser: (...a: unknown[]) => sessionRepo.revokeAllSessionsForUser(...a),
  revokeAllSessionsForBeneficiary: (...a: unknown[]) => sessionRepo.revokeAllSessionsForBeneficiary(...a),
  listActiveSessions: (...a: unknown[]) => sessionRepo.listActiveSessions(...a),
}));

import {
  CompromiseDetectedError,
  generateRefreshToken,
  revokeAllForUser,
  rotateRefreshToken,
} from '@/server/services/auth-refresh.service';
import { hashToken } from '@/server/auth/refresh';

// Fake prisma whose $transaction simply runs the callback with a sentinel tx.
const tx = { __tx: true };
const prisma = {
  $transaction: vi.fn(async (cb: (t: unknown) => Promise<unknown>) => cb(tx)),
} as never;

const ctx = { userAgent: 'jest', ip: '10.0.0.1' };

function liveRow(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'rt-1',
    userId: 'user-1',
    familyId: 'fam-1',
    tokenHash: 'hash',
    userAgent: 'jest',
    ipHash: 'iphash',
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 86_400_000),
    revokedAt: null,
    revokedReason: null,
    replacedByHash: null,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  repo.createRefreshToken.mockResolvedValue(liveRow());
  // Default: the winner's optimistic UPDATE succeeds (1 row flipped).
  repo.revokeIfActiveWithReplacement.mockResolvedValue(1);
});

describe('generateRefreshToken', () => {
  it('issues a token in a new family with an expiry ~30 days out', async () => {
    const out = await generateRefreshToken(prisma, {
      userId: 'user-1',
      userAgent: 'jest',
      ip: '10.0.0.1',
    });
    expect(out.token).toMatch(/^[A-Za-z0-9_-]+$/); // base64url
    expect(out.familyId).toMatch(/^[0-9a-f]{32}$/);
    const days = (out.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThanOrEqual(30.001);
    // The stored hash must equal SHA-256 of the returned token.
    const created = repo.createRefreshToken.mock.calls[0]?.[1] as { tokenHash: string };
    expect(created.tokenHash).toBe(hashToken(out.token));
  });
});

describe('rotateRefreshToken — happy path', () => {
  it('revokes the old token (reason=rotated) with the new-token chain link and issues a new one in the same family', async () => {
    repo.findByTokenHash.mockResolvedValue(liveRow());
    repo.revokeIfActiveWithReplacement.mockResolvedValue(1); // won the race

    const out = await rotateRefreshToken(prisma, 'old-token', ctx);

    expect(out.userId).toBe('user-1');
    expect(out.familyId).toBe('fam-1');
    // The old row is revoked AND stamped with the hash of the returned token
    // (the rotation-chain link).
    expect(repo.revokeIfActiveWithReplacement).toHaveBeenCalledWith(
      tx,
      hashToken('old-token'),
      hashToken(out.token),
      'rotated',
      expect.any(Date),
    );
    expect(repo.revokeIfActive).not.toHaveBeenCalled();
    expect(repo.createRefreshToken).toHaveBeenCalledTimes(1);
    expect(repo.revokeFamily).not.toHaveBeenCalled();
  });
});

describe('rotateRefreshToken — reuse detection', () => {
  it('throws + revokes the family (compromised) when the token is already revoked', async () => {
    repo.findByTokenHash.mockResolvedValue(liveRow({ revokedAt: new Date() }));

    await expect(rotateRefreshToken(prisma, 'reused', ctx)).rejects.toBeInstanceOf(
      CompromiseDetectedError,
    );
    expect(repo.revokeFamily).toHaveBeenCalledWith(tx, 'fam-1', 'compromised', expect.any(Date));
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });

  it('throws + revokes the family when the token is expired', async () => {
    repo.findByTokenHash.mockResolvedValue(
      liveRow({ expiresAt: new Date(Date.now() - 1000) }),
    );

    await expect(rotateRefreshToken(prisma, 'stale', ctx)).rejects.toBeInstanceOf(
      CompromiseDetectedError,
    );
    expect(repo.revokeFamily).toHaveBeenCalledWith(tx, 'fam-1', 'compromised', expect.any(Date));
  });

  it('throws (no family known) when the token does not exist at all', async () => {
    repo.findByTokenHash.mockResolvedValue(null);

    await expect(rotateRefreshToken(prisma, 'ghost', ctx)).rejects.toBeInstanceOf(
      CompromiseDetectedError,
    );
    expect(repo.revokeFamily).not.toHaveBeenCalled();
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });
});

describe('rotateRefreshToken — concurrency', () => {
  it('the loser of a same-token race gets a sibling token, not a compromise (00337fc0)', async () => {
    // Both callers see a live row...
    repo.findByTokenHash.mockResolvedValue(liveRow());
    // ...but only the winner flips revoked_at (count===1); loser sees count===0.
    repo.revokeIfActiveWithReplacement
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);

    const winner = await rotateRefreshToken(prisma, 'shared', ctx);
    expect(winner.token).toBeTruthy();

    // Losing the optimistic UPDATE is a benign CONCURRENT rotation, not theft:
    // the loser is handed a fresh sibling token in the same family instead of
    // having the whole session killed. Real reuse (a token already revoked by
    // an earlier rotation) is still caught by the revokedAt read above.
    const loser = await rotateRefreshToken(prisma, 'shared', ctx);
    expect(loser.token).toBeTruthy();
    expect(loser.familyId).toBe('fam-1');
    expect(repo.revokeFamily).not.toHaveBeenCalled();
    // Both callers minted a token (winner via the normal path, loser as a sibling).
    expect(repo.createRefreshToken).toHaveBeenCalledTimes(2);
  });

  it('a duplicate of a JUST-rotated token (read AFTER the prior commit) within the grace window mints a sibling, not a compromise', async () => {
    // Staggered concurrency: the prior rotation already committed, so this
    // caller's read observes revokedAt set with reason='rotated'. Under READ
    // COMMITTED this is the common case (a second browser window — incognito
    // shares cookies — or the two client refresh single-flights, or a network
    // retry). It must NOT kill the family; the legitimate client just gets a
    // fresh sibling token. Regression guard for the prod "session expired right
    // after entering" bug.
    repo.findByTokenHash.mockResolvedValue(
      liveRow({ revokedAt: new Date(), revokedReason: 'rotated' }),
    );

    const out = await rotateRefreshToken(prisma, 'just-rotated', ctx);

    expect(out.token).toBeTruthy();
    expect(out.familyId).toBe('fam-1');
    expect(repo.revokeFamily).not.toHaveBeenCalled();
    expect(repo.createRefreshToken).toHaveBeenCalledTimes(1);
  });

  it('a token rotated LONG ago (outside the grace window) is still treated as theft and revokes the family', async () => {
    repo.findByTokenHash.mockResolvedValue(
      liveRow({ revokedAt: new Date(Date.now() - 3_600_000), revokedReason: 'rotated' }),
    );

    await expect(rotateRefreshToken(prisma, 'stale-rotated', ctx)).rejects.toBeInstanceOf(
      CompromiseDetectedError,
    );
    expect(repo.revokeFamily).toHaveBeenCalledWith(tx, 'fam-1', 'compromised', expect.any(Date));
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });
});

describe('rotateRefreshToken — chain-aware reuse detection', () => {
  it('a reused rotated token whose replacement is STILL ACTIVE mints a sibling (no compromise) past the time grace but within the chain window', async () => {
    // The presented token was rotated ~60s ago: past REFRESH_ROTATION_GRACE_SEC
    // (default 30s) so the time-grace fallback does NOT apply, but still within
    // the bounded chain window (ROTATION_CHAIN_MAX_MS = 10x the grace = ~5min).
    // It carries a `replacedByHash` link and the replacement row is still active
    // (alive chain head) — a legit duplicate/retry on a slow client, not theft.
    // Follow the chain → mint a sibling, family NOT revoked.
    repo.findByTokenHash.mockImplementation(async (_db: unknown, hash: string) => {
      if (hash === 'replacement-hash') {
        return liveRow({ id: 'rt-2', tokenHash: 'replacement-hash' }); // active
      }
      return liveRow({
        revokedAt: new Date(Date.now() - 60_000), // 60s ago: past grace, within chain window
        revokedReason: 'rotated',
        replacedByHash: 'replacement-hash',
      });
    });

    const out = await rotateRefreshToken(prisma, 'reused-but-chain-alive', ctx);

    expect(out.token).toBeTruthy();
    expect(out.familyId).toBe('fam-1');
    expect(repo.revokeFamily).not.toHaveBeenCalled();
    expect(repo.createRefreshToken).toHaveBeenCalledTimes(1);
  });

  it('a reused rotated token with an ALIVE chain head but rotated LONG ago (past the chain window) is theft → family revoked', async () => {
    // Security bound: an alive chain head proves the session is alive, not that
    // this token wasn't stolen. A replay an hour after rotation is past
    // ROTATION_CHAIN_MAX_MS, so the chain check must NOT save it — it is treated
    // as stolen-token replay and the family is revoked.
    repo.findByTokenHash.mockImplementation(async (_db: unknown, hash: string) => {
      if (hash === 'replacement-hash') {
        return liveRow({ id: 'rt-2', tokenHash: 'replacement-hash' }); // still active
      }
      return liveRow({
        revokedAt: new Date(Date.now() - 3_600_000), // an hour ago: past the chain window
        revokedReason: 'rotated',
        replacedByHash: 'replacement-hash',
      });
    });

    await expect(
      rotateRefreshToken(prisma, 'reused-chain-alive-but-old', ctx),
    ).rejects.toBeInstanceOf(CompromiseDetectedError);
    expect(repo.revokeFamily).toHaveBeenCalledWith(tx, 'fam-1', 'compromised', expect.any(Date));
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });

  it('a reused rotated token whose replacement is ALSO revoked AND outside the grace is theft → family revoked', async () => {
    // Same shape, but the chain head is dead (revoked) and we are outside the
    // time grace — neither benign condition holds, so this is genuine replay.
    repo.findByTokenHash.mockImplementation(async (_db: unknown, hash: string) => {
      if (hash === 'replacement-hash') {
        return liveRow({
          id: 'rt-2',
          tokenHash: 'replacement-hash',
          revokedAt: new Date(Date.now() - 1_800_000), // replacement also revoked
          revokedReason: 'rotated',
        });
      }
      return liveRow({
        revokedAt: new Date(Date.now() - 3_600_000), // outside grace
        revokedReason: 'rotated',
        replacedByHash: 'replacement-hash',
      });
    });

    await expect(
      rotateRefreshToken(prisma, 'reused-chain-dead', ctx),
    ).rejects.toBeInstanceOf(CompromiseDetectedError);
    expect(repo.revokeFamily).toHaveBeenCalledWith(tx, 'fam-1', 'compromised', expect.any(Date));
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });
});

describe('revokeAllForUser', () => {
  it('delegates to the repository with the given reason', async () => {
    repo.revokeAllForUser.mockResolvedValue(3);
    await revokeAllForUser(prisma, 'user-9', 'force_logout');
    expect(repo.revokeAllForUser).toHaveBeenCalledWith(
      prisma,
      'user-9',
      'force_logout',
      expect.any(Date),
    );
  });
});
