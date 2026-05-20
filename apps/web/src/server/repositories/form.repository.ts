// Prisma access for `form_definition` and `form_response`. Tier 1 is
// read + submit only; definitions are created via the seed and (later)
// admin tooling.
import type { Prisma, PrismaClient } from '@prisma/client';

const SELECT_LIST = {
  id: true,
  slug: true,
  name: true,
  description: true,
  version: true,
  status: true,
  createdAt: true,
} as const;

export async function listActive(prisma: PrismaClient) {
  return prisma.form_definition.findMany({
    where: { softDelete: false, status: 'active' },
    select: SELECT_LIST,
    orderBy: { name: 'asc' },
  });
}

/**
 * Used by the offline-caching layer (`GET /api/forms/definitions`). Returns
 * the same active rows as `listActive` plus the `fields` JSON column so the
 * service can materialise a `SerializedFormDefinition`.
 */
export async function listActiveWithFields(prisma: PrismaClient) {
  return prisma.form_definition.findMany({
    where: { softDelete: false, status: 'active' },
    select: { ...SELECT_LIST, fields: true },
    orderBy: { name: 'asc' },
  });
}

export async function findById(prisma: PrismaClient, id: string) {
  return prisma.form_definition.findFirst({
    where: { id, softDelete: false },
    select: { ...SELECT_LIST, fields: true },
  });
}

export async function createResponse(
  prisma: PrismaClient,
  input: { formDefinitionId: string; userId: string; values: Prisma.InputJsonValue; ip: string | null },
) {
  return prisma.form_response.create({
    data: {
      formDefinitionId: input.formDefinitionId,
      userId: input.userId,
      values: input.values,
      ipAddress: input.ip,
    },
    select: { id: true, submittedAt: true },
  });
}

export async function listResponsesByForm(prisma: PrismaClient, formId: string, opts: { limit: number; offset: number }) {
  const where: Prisma.form_responseWhereInput = { formDefinitionId: formId };
  const [items, total] = await prisma.$transaction([
    prisma.form_response.findMany({
      where,
      select: {
        id: true,
        userId: true,
        values: true,
        submittedAt: true,
        user: { select: { email: true, firstName: true, lastName: true } },
      },
      orderBy: { submittedAt: 'desc' },
      take: opts.limit,
      skip: opts.offset,
    }),
    prisma.form_response.count({ where }),
  ]);
  return { items, total };
}
