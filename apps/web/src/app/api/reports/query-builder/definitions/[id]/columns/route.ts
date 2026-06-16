import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { env } from '@/server/env';
import { prisma } from '@/server/prisma';
import type { CustomQueryDefinition, QueryFilter } from '@ga10/shared';
import { DynamicQueryBuilderService } from '@/server/reports/queries/dynamic-query-builder';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteParams {
  id: string;
}

export const GET = withAuth<RouteParams>(async ({ claims, params }) => {
  if (!env.FEATURE_DYNAMIC_QUERY_BUILDER) {
    throw new NotFoundError('dynamic_query_builder_disabled');
  }
  if (!(await enforce(claims.roles, 'report:*', 'read'))) {
    throw new ForbiddenError('report_read_denied');
  }

  const customQuery = await prisma.custom_query_definition.findUnique({
    where: { id: params.id },
  });

  if (!customQuery || customQuery.softDelete) {
    throw new NotFoundError('definition_not_found');
  }

  const def: CustomQueryDefinition = {
    id: customQuery.id,
    name: customQuery.name,
    description: customQuery.description,
    models: (customQuery.models as string[]) || [],
    relations: (customQuery.relations as string[][]) || [],
    columns: (customQuery.columns as string[]) || [],
    filters: (customQuery.filters as unknown as QueryFilter[]) || [],
  };

  // Validar y calcular las columnas resultantes
  DynamicQueryBuilderService.validateQueryDefinition(def);
  const columnsMeta = DynamicQueryBuilderService.computeColumns(def);

  return json(columnsMeta);
}, { csrf: false });
