import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { env } from '@/server/env';
import { prisma } from '@/server/prisma';
import { Prisma } from '@prisma/client';
import { customQueryDefinitionSchema, type CustomQueryDefinition } from '@ga10/shared';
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

  return json(customQuery);
}, { csrf: false });

export const PUT = withAuth<RouteParams>(async ({ req, claims, params }) => {
  if (!env.FEATURE_DYNAMIC_QUERY_BUILDER) {
    throw new NotFoundError('dynamic_query_builder_disabled');
  }
  if (!(await enforce(claims.roles, 'report:*', 'write'))) {
    throw new ForbiddenError('report_write_denied');
  }

  const customQuery = await prisma.custom_query_definition.findUnique({
    where: { id: params.id },
  });

  if (!customQuery || customQuery.softDelete) {
    throw new NotFoundError('definition_not_found');
  }

  const rawBody = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });

  // Doble validación en escritura (Zod + validación profunda semántica)
  const parsed = customQueryDefinitionSchema.parse(rawBody) as CustomQueryDefinition;
  DynamicQueryBuilderService.validateQueryDefinition(parsed);

  const updated = await prisma.custom_query_definition.update({
    where: { id: params.id },
    data: {
      name: parsed.name,
      description: parsed.description ?? null,
      models: parsed.models,
      relations: parsed.relations,
      columns: parsed.columns,
      filters: parsed.filters as unknown as Prisma.InputJsonValue,
      updatedAt: new Date(),
    },
  });

  return json(updated);
});

export const DELETE = withAuth<RouteParams>(async ({ claims, params }) => {
  if (!env.FEATURE_DYNAMIC_QUERY_BUILDER) {
    throw new NotFoundError('dynamic_query_builder_disabled');
  }
  if (!(await enforce(claims.roles, 'report:*', 'write'))) {
    throw new ForbiddenError('report_write_denied');
  }

  const customQuery = await prisma.custom_query_definition.findUnique({
    where: { id: params.id },
  });

  if (!customQuery || customQuery.softDelete) {
    throw new NotFoundError('definition_not_found');
  }

  await prisma.custom_query_definition.update({
    where: { id: params.id },
    data: {
      softDelete: true,
      updatedAt: new Date(),
    },
  });

  return json({ success: true });
});
