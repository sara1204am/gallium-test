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

export const GET = withAuth(async ({ req, claims }) => {
  if (!env.FEATURE_DYNAMIC_QUERY_BUILDER) {
    throw new NotFoundError('dynamic_query_builder_disabled');
  }
  if (!(await enforce(claims.roles, 'report:*', 'read'))) {
    throw new ForbiddenError('report_read_denied');
  }

  const { searchParams } = req.nextUrl;
  const page = Math.max(1, Number(searchParams.get('page') ?? '1'));
  const pageSize = Math.max(1, Math.min(100, Number(searchParams.get('pageSize') ?? '10')));

  const [items, total] = await Promise.all([
    prisma.custom_query_definition.findMany({
      where: { softDelete: false },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.custom_query_definition.count({
      where: { softDelete: false },
    }),
  ]);

  return json({ items, total, page, pageSize });
}, { csrf: false });

export const POST = withAuth(async ({ req, claims }) => {
  if (!env.FEATURE_DYNAMIC_QUERY_BUILDER) {
    throw new NotFoundError('dynamic_query_builder_disabled');
  }
  if (!(await enforce(claims.roles, 'report:*', 'write'))) {
    throw new ForbiddenError('report_create_denied');
  }

  const rawBody = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });

  // Doble validación en escritura (Zod + validación profunda semántica)
  const parsed = customQueryDefinitionSchema.parse(rawBody) as CustomQueryDefinition;
  DynamicQueryBuilderService.validateQueryDefinition(parsed);

  const created = await prisma.custom_query_definition.create({
    data: {
      name: parsed.name,
      description: parsed.description ?? null,
      models: parsed.models,
      relations: parsed.relations,
      columns: parsed.columns,
      filters: parsed.filters as unknown as Prisma.InputJsonValue,
      createdBy: claims.sub,
    },
  });

  return json(created, 201);
}, { csrf: false });
