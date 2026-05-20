import type { PrismaClient } from '@prisma/client';
import { customQueryDefinitionSchema, CustomQueryDefinition } from '@ga10/shared';
import { DynamicQueryBuilderService } from './queries/dynamic-query-builder';
import * as dmsStats from './queries/dms-stats';
import * as beneficiaryList from './queries/beneficiary-list';
import * as officeList from './queries/office-list';

type RunFn = (prisma: PrismaClient, params: Record<string, unknown>) => Promise<unknown>;

interface QueryEntry {
  paramsSchema: { parse(v: unknown): unknown };
  run: RunFn;
}

const QUERIES: Record<string, QueryEntry> = {
  'dms-stats': {
    paramsSchema: dmsStats.paramsSchema,
    run: dmsStats.run as RunFn,
  },
  'beneficiary-list': {
    paramsSchema: beneficiaryList.paramsSchema,
    run: beneficiaryList.run as RunFn,
  },
  'office-list': {
    paramsSchema: officeList.paramsSchema,
    run: officeList.run as RunFn,
  },
};

export async function runQuery(
  prisma: PrismaClient,
  queryKey: string,
  rawParams: Record<string, unknown>,
  paramsOverride?: Record<string, string>,
): Promise<unknown> {
  if (queryKey.startsWith('custom:')) {
    if (process.env.FEATURE_DYNAMIC_QUERY_BUILDER !== 'true' && process.env.FEATURE_DYNAMIC_QUERY_BUILDER !== undefined) {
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
