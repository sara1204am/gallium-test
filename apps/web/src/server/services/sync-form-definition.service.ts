// REG-011 — formDefinition version-aware pull.
//
// A form definition is a USEFUL read-only cache entity (REG-006). Unlike
// office-scoped entities it is pulled with a COMPOSITE cursor `(updatedAt,
// version)`: when an admin publishes a new version the `version` bumps even if
// two definitions share the same `updatedAt` millisecond, so the client must be
// able to resume on the (updatedAt, version) pair to avoid skipping a freshly
// published version. The renderer then sees the new `version` on the next pull
// tick (≤ pull interval).
//
// Schema reality (trusted over the phase doc, which referenced `lastSyncedAt`/
// `softDelete` columns that `form_definition` does not have): the freshness
// cursor is `updatedAt` (Float epoch seconds, legacy convention) and the
// soft-delete equivalent is `status` (active vs archived/draft-removed).
import type { RequestContext } from '../http/context';

export interface FormDefinitionCursor {
  /** `updatedAt` epoch (Float seconds) of the last row the client has seen. */
  updatedAt: number | null;
  /** `version` of the last row at that `updatedAt` (tie-breaker). */
  version: number | null;
}

export interface FormDefinitionPullOptions extends FormDefinitionCursor {
  limit: number;
}

export interface PulledFormDefinition {
  id: string;
  version: number;
  updatedAt: number;
  data: Record<string, unknown>;
}

export interface FormDefinitionPullPage {
  items: PulledFormDefinition[];
  /** Next composite cursor, or null when caught up. */
  cursor: FormDefinitionCursor | null;
  hasMore: boolean;
}

/**
 * Pull form definitions newer than the composite `(updatedAt, version)` cursor.
 * Ordered by `(updatedAt asc, version asc)` so the client resumes deterministically
 * across versions published within the same `updatedAt` tick.
 */
export async function pullFormDefinitions(
  ctx: RequestContext,
  opts: FormDefinitionPullOptions,
): Promise<FormDefinitionPullPage> {
  const since = opts.updatedAt ?? 0;
  const sinceVersion = opts.version ?? 0;

  // Composite cursor: strictly-newer updatedAt OR same updatedAt with a higher
  // version. Active definitions only (status gates the soft-delete equivalent).
  const rows = await ctx.prisma.form_definition.findMany({
    where: {
      status: 'active',
      OR: [
        { updatedAt: { gt: since } },
        { updatedAt: since, version: { gt: sinceVersion } },
      ],
    },
    orderBy: [{ updatedAt: 'asc' }, { version: 'asc' }],
    take: opts.limit + 1,
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const items: PulledFormDefinition[] = page.map((r) => ({
    id: r.id,
    version: r.version,
    updatedAt: r.updatedAt,
    data: {
      slug: r.slug,
      name: r.name,
      description: r.description,
      version: r.version,
      fields: r.fields,
      status: r.status,
    },
  }));

  const last = items[items.length - 1];
  return {
    items,
    cursor: last ? { updatedAt: last.updatedAt, version: last.version } : null,
    hasMore,
  };
}
