// Query whitelist. Adding a new data source = add a file here and wire it in
// the map below. No user-supplied SQL ever reaches Prisma.
import type { PrismaClient } from '@prisma/client';
import type { ColumnMeta } from '@ga10/shared';
import * as dmsStats from './queries/dms-stats';
import * as beneficiaryList from './queries/beneficiary-list';
import * as officeList from './queries/office-list';
import { env } from '../env';
import { DynamicQueryBuilderService } from './queries/dynamic-query-builder';
import { customQueryDefinitionSchema, type CustomQueryDefinition } from '@ga10/shared';


type RunFn = (prisma: PrismaClient, params: Record<string, unknown>) => Promise<unknown>;

interface QueryEntry {
  label: string;
  // AI: any allowed because each query file has a distinct Zod inferred type
  paramsSchema: { parse(v: unknown): unknown }; // eslint-disable-line @typescript-eslint/no-explicit-any
  run: RunFn;
  /** Bindable-column descriptors for the designer inspector and AI suggester. */
  columns: ColumnMeta[];
}

const QUERIES: Record<string, QueryEntry> = {
  'dms-stats': {
    label: 'DMS — document list',
    paramsSchema: dmsStats.paramsSchema,
    run: dmsStats.run as RunFn,
    columns: [
      { key: 'id',        label: 'reports.columns.id',       dataType: 'string' },
      { key: 'name',      label: 'reports.columns.name',     dataType: 'string' },
      { key: 'category',  label: 'reports.columns.category', dataType: 'string' },
      { key: 'fileName',  label: 'reports.columns.fileName', dataType: 'string' },
      { key: 'mime',      label: 'reports.columns.mime',     dataType: 'string' },
      { key: 'sizeMb',    label: 'reports.columns.sizeMb',   dataType: 'number', aggregatable: true },
      { key: 'createdAt', label: 'reports.columns.createdAt',dataType: 'datetime' },
    ],
  },
  'beneficiary-list': {
    label: 'Beneficiaries — full list',
    paramsSchema: beneficiaryList.paramsSchema,
    run: beneficiaryList.run as RunFn,
    columns: [
      { key: 'id',        label: 'reports.columns.id',        dataType: 'string' },
      { key: 'firstName', label: 'reports.columns.firstName',  dataType: 'string' },
      { key: 'lastName',  label: 'reports.columns.lastName',   dataType: 'string' },
      { key: 'email',     label: 'reports.columns.email',      dataType: 'string' },
      { key: 'status',    label: 'reports.columns.status',     dataType: 'string' },
      { key: 'officeId',  label: 'reports.columns.officeId',   dataType: 'string' },
      { key: 'createdAt', label: 'reports.columns.createdAt',  dataType: 'datetime' },
    ],
  },
  'office-list': {
    label: 'Offices — directory',
    paramsSchema: officeList.paramsSchema,
    run: officeList.run as RunFn,
    columns: [
      { key: 'id',       label: 'reports.columns.id',       dataType: 'string' },
      { key: 'name',     label: 'reports.columns.name',     dataType: 'string' },
      { key: 'code',     label: 'reports.columns.code',     dataType: 'string' },
      { key: 'active',   label: 'reports.columns.active',   dataType: 'boolean' },
      { key: 'parentId', label: 'reports.columns.parentId', dataType: 'string' },
      { key: 'createdAt',label: 'reports.columns.createdAt',dataType: 'datetime' },
    ],
  },
};

/** List all registered query keys with their human label. */
export function listQueryKeys(): Array<{ key: string; label: string }> {
  return Object.entries(QUERIES).map(([key, q]) => ({ key, label: q.label }));
}

/**
 * List all registered query keys with their full column-metadata descriptors.
 * Used by the designer inspector and the AI layout suggester (REPORT_DESIGNER_DESIGN §6).
 */
export function listQueryKeysWithColumns(): Array<{ key: string; label: string; columns: ColumnMeta[] }> {
  return Object.entries(QUERIES).map(([key, q]) => ({ key, label: q.label, columns: q.columns }));
}

/**
 * Return the column-metadata descriptors for one registered query key.
 * Returns `undefined` when `queryKey` is not in the whitelist.
 */
export function getQueryColumns(queryKey: string): ColumnMeta[] | undefined {
  return QUERIES[queryKey]?.columns;
}

export async function runQuery(
  prisma: PrismaClient,
  queryKey: string,
  rawParams: Record<string, unknown>,
  paramsOverride?: Record<string, string>,
): Promise<unknown> {
  if (queryKey.startsWith('custom:')) {
    if (!env.FEATURE_DYNAMIC_QUERY_BUILDER) {
      throw new Error('FEATURE_DYNAMIC_QUERY_BUILDER_disabled');
    }
    const definitionId = queryKey.slice('custom:'.length);
    const customQuery = await prisma.custom_query_definition.findUnique({
      where: { id: definitionId },
    });
    if (!customQuery || customQuery.softDelete) {
      throw new Error(`unknown_query_key: ${queryKey}`);
    }

    // Doble validación en lectura (Zod parse + validación semántica)
    const rawDef = {
      id: customQuery.id,
      name: customQuery.name,
      description: customQuery.description,
      models: customQuery.models,
      relations: customQuery.relations,
      columns: customQuery.columns,
      filters: customQuery.filters,
    };
    
    const parsedDef = customQueryDefinitionSchema.parse(rawDef) as CustomQueryDefinition;
    
    // Apply parameter overrides if provided
    const overrides: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawParams)) {
      overrides[k] = v;
    }
    if (paramsOverride) {
      for (const [k, v] of Object.entries(paramsOverride)) {
        overrides[k] = v;
      }
    }

    if (parsedDef.filters) {
      parsedDef.filters = parsedDef.filters.map((filter) => {
        if (filter.field in overrides) {
          return {
            ...filter,
            value: overrides[filter.field],
          };
        }
        return filter;
      });
    }

    const result = await DynamicQueryBuilderService.runDynamicQuery(prisma, parsedDef);
    return {
      rows: result.data,
      total: result.data.length,
      columns: result.columns,
      generatedAt: new Date().toLocaleString(),
    };
  }

  const entry = QUERIES[queryKey];
  if (!entry) throw new Error(`unknown_query_key: ${queryKey}`);
  const params = entry.paramsSchema.parse(rawParams);
  return entry.run(prisma, params as Record<string, unknown>);
}
