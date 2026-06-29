import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory casbin_rule table the mocked prisma reads from.
const { state } = vi.hoisted(() => ({ state: { rules: [] as Array<Record<string, string>> } }));

vi.mock('../prisma', () => ({
  prisma: {
    casbin_rule: {
      findMany: vi.fn(async ({ where }: { where: { ptype: string } }) =>
        state.rules.filter((r) => r.ptype === where.ptype),
      ),
      findFirst: vi.fn(async ({ where }: { where: Record<string, string> }) =>
        state.rules.find((r) =>
          Object.entries(where).every(([k, v]) => r[k] === v),
        ) ?? null,
      ),
    },
  },
}));

// redis.duplicate().subscribe()/on() — a no-op fake so init() doesn't hit Redis.
vi.mock('../redis', () => {
  const sub = { subscribe: vi.fn().mockResolvedValue(undefined), on: vi.fn() };
  return { redis: { duplicate: () => sub } };
});

import { enforce, enforceForUser, reload } from './acl';
import { prisma } from '../prisma';

beforeEach(() => {
  state.rules = [
    { ptype: 'p', v0: 'role:admin', v1: 'beneficiary:*', v2: 'admin' },
    { ptype: 'p', v0: 'role:viewer', v1: 'beneficiary:list', v2: 'read' },
  ];
});

describe('enforce (role-based)', () => {
  it('denies immediately when the user has no roles', async () => {
    expect(await enforce([], 'beneficiary:list', 'read')).toBe(false);
  });

  it('allows a matching role + wildcard object + admin action', async () => {
    // admin policy action "admin" matches any request action.
    expect(await enforce(['admin'], 'beneficiary:42', 'write')).toBe(true);
  });

  it('allows an exact read policy', async () => {
    expect(await enforce(['viewer'], 'beneficiary:list', 'read')).toBe(true);
  });

  it('denies when no role policy matches', async () => {
    expect(await enforce(['viewer'], 'beneficiary:42', 'write')).toBe(false);
  });
});

describe('enforceForUser (user grants/denies layered on roles)', () => {
  it('hard-denies when a p_deny row matches, even if a role would allow', async () => {
    state.rules.push({ ptype: 'p_deny', v0: 'user:u1', v1: 'beneficiary:42', v2: 'write' });
    await reload();
    expect(await enforceForUser(prisma, 'u1', ['admin'], 'beneficiary:42', 'write')).toBe(false);
  });

  it('allows when a user-level grant matches', async () => {
    state.rules.push({ ptype: 'p', v0: 'user:u2', v1: 'special:thing', v2: 'read' });
    expect(await enforceForUser(prisma, 'u2', [], 'special:thing', 'read')).toBe(true);
  });

  it('falls through to role-based enforce when no user rows match', async () => {
    expect(await enforceForUser(prisma, 'u3', ['viewer'], 'beneficiary:list', 'read')).toBe(true);
  });
});

describe('reload', () => {
  it('returns the loaded policy count', async () => {
    const count = await reload();
    expect(count).toBe(2);
  });
});
