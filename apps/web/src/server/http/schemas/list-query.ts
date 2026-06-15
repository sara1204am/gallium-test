import { z, type ZodTypeAny } from 'zod';
import type { FilterGroupDto, SortDir } from '../../repositories/_list/types';

// Shared building blocks for list-endpoint query schemas. Each entity composes
// its own `*ListQuerySchema` via `createListQuerySchema` and decodes the
// advanced `filter` param (base64 JSON) with `decodeFilterParam`.

const filterOpSchema = z.enum(['eq', 'neq', 'contains', 'not_contains', 'gt', 'gte', 'lt', 'lte']);

const filterConditionSchema = z
  .object({
    field: z.string().min(1).max(64),
    op: filterOpSchema,
    value: z.string().max(500),
  })
  .strict();

const filterGroupSchema = z
  .object({
    operator: z.enum(['AND', 'OR']),
    conditions: z.array(filterConditionSchema).max(50),
  })
  .strict();

export const filterGroupsSchema = z.array(filterGroupSchema).max(20);

export interface CreateListQuerySchemaOptions<F extends Record<string, ZodTypeAny>> {
  /** Entity-specific filter params (e.g. `{ status: z.enum([...]) }`). */
  filters?: F;
  maxLimit?: number;
  defaultLimit?: number;
}

/**
 * Build a `.strict()` Zod schema for a list GET endpoint with the shared
 * `cursor / limit / sort / search / filter` params plus any entity filters.
 * Generic over the filter shape so the inferred query type includes them.
 */
export function createListQuerySchema<F extends Record<string, ZodTypeAny> = Record<string, never>>(
  opts: CreateListQuerySchemaOptions<F> = {},
) {
  const { filters, maxLimit = 100, defaultLimit = 25 } = opts;
  return z
    .object({
      cursor: z.string().max(512).optional(),
      limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
      sort: z
        .string()
        .regex(/^[a-zA-Z]+:(asc|desc)$/)
        .optional(),
      search: z.string().max(200).optional(),
      /** Advanced FilterBuilder groups, base64(JSON of FilterGroupDto[]). */
      filter: z.string().max(8192).optional(),
      ...(filters ?? ({} as F)),
    })
    .strict();
}

/** Parse the `sort` query param (`field:dir`) into a structured value. */
export function parseSort(sort?: string): { field: string; dir: SortDir } | undefined {
  if (!sort) return undefined;
  const [field, dir] = sort.split(':');
  if (!field) return undefined;
  return { field, dir: (dir === 'asc' ? 'asc' : 'desc') as SortDir };
}

/** Decode + validate the base64(JSON) `filter` param into filter groups. */
export function decodeFilterParam(filter?: string): FilterGroupDto[] | undefined {
  if (!filter) return undefined;
  try {
    const json = Buffer.from(filter, 'base64').toString('utf-8');
    const parsed = filterGroupsSchema.safeParse(JSON.parse(json));
    if (!parsed.success || parsed.data.length === 0) return undefined;
    return parsed.data as FilterGroupDto[];
  } catch {
    return undefined;
  }
}
