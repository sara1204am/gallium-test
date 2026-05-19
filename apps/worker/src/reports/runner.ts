import type { PrismaClient } from '@prisma/client';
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
): Promise<unknown> {
  const entry = QUERIES[queryKey];
  if (!entry) throw new Error(`unknown_query_key: ${queryKey}`);
  const params = entry.paramsSchema.parse(rawParams);
  return entry.run(prisma, params as Record<string, unknown>);
}
