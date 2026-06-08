/**
 * GET /api/form-engine/workbench-forms/[id]/data-source
 *
 * Returns a data-source descriptor for a published form's pivot view.
 * Used by the Reports module to register the form as a queryable source.
 *
 * Casbin: form-engine / read.
 */

import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

function mapSqlTypeToColumn(sqlType: string): string {
  switch (sqlType) {
    case 'NUMERIC':
      return 'number';
    case 'BOOLEAN':
      return 'boolean';
    case 'TIMESTAMPTZ':
      return 'datetime';
    case 'DATE':
      return 'date';
    default:
      return 'string';
  }
}

export const GET = withAuth<Params>(async ({ ctx, claims, params }) => {
  await enforceFe(claims.roles, 'read');

  const { formId: id } = params;

  const form = await ctx.prisma.form_definition.findUnique({
    where: { id },
    select: { id: true, slug: true, name: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const pivotMeta = await ctx.prisma.form_pivot_meta.findUnique({
    where: { formDefinitionId: form.id },
  });
  if (!pivotMeta) throw new NotFoundError('pivot_not_available');

  const fieldKeys = pivotMeta.fieldKeys as string[];
  const fieldTypes = pivotMeta.fieldTypes as Record<string, string>;

  const columns = [
    { key: 'response_id', label: 'Response ID', type: 'uuid' },
    { key: 'submitted_at', label: 'Submitted At', type: 'datetime' },
    { key: 'user_id', label: 'User ID', type: 'string' },
    { key: 'record_id', label: 'Record ID', type: 'string' },
    { key: 'record_model', label: 'Record Model', type: 'string' },
    { key: 'status', label: 'Status', type: 'string' },
    { key: 'schema_version', label: 'Schema Version', type: 'number' },
    ...fieldKeys.map((key) => ({
      key,
      label: key,
      type: mapSqlTypeToColumn(fieldTypes[key] ?? 'TEXT'),
    })),
  ];

  return json({
    queryKey: `form_pivot_${form.slug}`,
    label: `Form: ${form.name}`,
    source: 'view',
    viewName: pivotMeta.viewName,
    columns,
    lastRefreshedAt: pivotMeta.lastRefreshedAt,
    refreshStatus: pivotMeta.refreshStatus,
  });
});
