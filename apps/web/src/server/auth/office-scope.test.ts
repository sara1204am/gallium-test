import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../http/context';

const enforce = vi.fn();
const getOfficeIdsWithDescendants = vi.fn();

vi.mock('./acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: (...a: unknown[]) => getOfficeIdsWithDescendants(...a),
}));

import { createOfficeScopeResolver } from './office-scope';

function ctxFor(roles: string[], officeIds: string[]): RequestContext {
  return { user: { id: 'u1', email: 'u@x', roles, officeIds }, prisma: {} } as unknown as RequestContext;
}

afterEach(() => {
  enforce.mockReset();
  getOfficeIdsWithDescendants.mockReset();
});

describe('createOfficeScopeResolver', () => {
  it('expands descendants once across multiple resources (memoized CTE)', async () => {
    enforce.mockResolvedValue(false); // not admin on any resource
    getOfficeIdsWithDescendants.mockResolvedValue(['o1', 'o2']);
    const resolve = createOfficeScopeResolver(ctxFor(['viewer'], ['o1']));

    const a = await resolve('beneficiary:*');
    const b = await resolve('dms:*');
    const c = await resolve('office:*');

    expect(a).toEqual(['o1', 'o2']);
    expect(b).toEqual(['o1', 'o2']);
    expect(c).toEqual(['o1', 'o2']);
    // The expensive recursive CTE runs ONCE, not once per resource.
    expect(getOfficeIdsWithDescendants).toHaveBeenCalledTimes(1);
    // The cheap per-resource admin check still runs each time.
    expect(enforce).toHaveBeenCalledTimes(3);
  });

  it('returns undefined for an admin without touching the CTE', async () => {
    enforce.mockResolvedValue(true); // admin
    const resolve = createOfficeScopeResolver(ctxFor(['admin'], ['o1']));
    expect(await resolve('beneficiary:*')).toBeUndefined();
    expect(getOfficeIdsWithDescendants).not.toHaveBeenCalled();
  });

  it('fails closed with an empty scope when the user has no offices', async () => {
    enforce.mockResolvedValue(false);
    const resolve = createOfficeScopeResolver(ctxFor(['viewer'], []));
    expect(await resolve('beneficiary:*')).toEqual([]);
    expect(getOfficeIdsWithDescendants).not.toHaveBeenCalled();
  });
});
