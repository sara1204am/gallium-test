// Query whitelist. Adding a new data source = add a file here and wire it in
// the map below. No user-supplied SQL ever reaches Prisma.
import type { PrismaClient } from '@prisma/client';
import type { ColumnMeta } from '@ga10/shared';
import * as dmsStats from './queries/dms-stats';
import * as beneficiaryList from './queries/beneficiary-list';
import * as officeList from './queries/office-list';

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
): Promise<unknown> {
  const entry = QUERIES[queryKey];
  if (!entry) throw new Error(`unknown_query_key: ${queryKey}`);
  const params = entry.paramsSchema.parse(rawParams);
  return entry.run(prisma, params as Record<string, unknown>);
}
