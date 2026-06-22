import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '../../http/context';
import { ForbiddenError } from '../../http/errors';
import { enforce } from '../../auth/acl';
import { resolveOfficeScope } from '../../auth/office-scope';
import { decodeFilterParam, parseSort } from '../../http/schemas/list-query';
import { getHiddenColumnsForRole, pickEffectiveRole, stripHiddenColumns } from '../browser-column-permissions';
import type { FilterGroupDto, ListResult, SortDir } from '../../repositories/_list/types';
import { getRuntimeValue } from '../../system-settings/runtime';
import type { NumericRuntimeKey } from '../../system-settings/constants';

// Factory for the repeated list-service template:
//   enforce(ACL) → resolveOfficeScope → buildParams → (cache) → repoList.
// Each entity supplies only `buildParams` (query → repo params, incl. office
// scope) and `repoList`. Column ACL stripping is layered on in Phase E1.

/** Shared shape of the parsed list query (entity schemas extend this). */
export interface ListQueryBase {
  cursor?: string;
  limit: number;
  sort?: string;
  search?: string;
  filter?: string;
}

export interface BuildParamsInput<Q> {
  query: Q;
  /** Office allowlist (undefined = admin/cross-office). */
  scope: string[] | undefined;
  sort?: { field: string; dir: SortDir };
  filterGroups?: FilterGroupDto[];
}

export interface CreateListServiceOptions<Q extends ListQueryBase, Row, P> {
  /** ACL resource, e.g. `beneficiary:*`. */
  resource: string;
  /** ACL action, default `read`. */
  action?: string;
  /** Query-cache namespace (e.g. `beneficiary`). Omit to disable caching. */
  cacheEntity?: string;
  /** Cache TTL in seconds (default 60). */
  ttl?: number;
  /**
   * Runtime setting key whose value overrides {@link ttl} per request (D8):
   * read via `getRuntimeValue`, falling back to the key's code default. Use this
   * instead of `ttl` to make the TTL admin-configurable.
   */
  ttlSettingKey?: NumericRuntimeKey;
  /** Column-ACL module key (browser-column-permissions). Strips PII by role. */
  columnModule?: string;
  /** Map the parsed query (+ scope/sort/filterGroups) to repository params. */
  buildParams: (input: BuildParamsInput<Q>) => P;
  /** Repository list function returning `{ rows, nextCursor, total }`. */
  repoList: (prisma: PrismaClient, params: P) => Promise<ListResult<Row>>;
}

export function createListService<Q extends ListQueryBase, Row, P>(
  opts: CreateListServiceOptions<Q, Row, P>,
): (ctx: RequestContext, query: Q) => Promise<ListResult<Row>> {
  const action = opts.action ?? 'read';
  // Clean error code from the resource: `beneficiary:*` → `beneficiary_read_denied`.
  const deniedCode = `${opts.resource.split(':')[0]}_${action}_denied`;
  return async (ctx, query) => {
    if (!(await enforce(ctx.user?.roles ?? [], opts.resource, action))) {
      throw new ForbiddenError(deniedCode);
    }
    const scope = await resolveOfficeScope(ctx, opts.resource);
    const params = opts.buildParams({
      query,
      scope,
      sort: parseSort(query.sort),
      filterGroups: decodeFilterParam(query.filter),
    });
    const run = () => opts.repoList(ctx.prisma, params);
    const ttl = opts.ttlSettingKey
      ? await getRuntimeValue(ctx, opts.ttlSettingKey)
      : (opts.ttl ?? 60);
    const result = opts.cacheEntity
      ? await ctx.qc.wrap(ctx.qc.key(opts.cacheEntity, params), ttl, run)
      : await run();

    // Column ACL: strip PII fields the caller's role may not see. Applied after
    // the cache so a single cached payload serves every role correctly.
    if (opts.columnModule) {
      const hidden = getHiddenColumnsForRole(opts.columnModule, pickEffectiveRole(ctx.user?.roles));
      if (hidden.length > 0) {
        return { ...result, rows: stripHiddenColumns(result.rows as Array<Record<string, unknown>>, hidden) as Row[] };
      }
    }
    return result;
  };
}
