// Prisma access for the runtime `form_definition` + `form_response` tables.
// The Form Engine publish pipeline writes these; the renderer reads them via
// the resolver service and writes responses via the submit/draft services.
//
// Restored from master `repositories/form.repository.ts` (runtime models are
// unchanged in the new schema).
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
 * Used by the offline-caching layer (`GET /api/forms/definitions`). Returns the
 * same active rows as `listActive` plus the `fields` JSON column so the service
 * can materialise a `SerializedFormDefinition`.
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

/** Resolve a runtime form by its `slug` (= the Form Engine 8-char-hex uid). */
export async function findBySlug(prisma: PrismaClient, slug: string) {
  return prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { ...SELECT_LIST, fields: true },
  });
}

export async function listResponsesByForm(
  prisma: PrismaClient,
  formId: string,
  opts: { limit: number; offset: number },
) {
  // Exclude in-progress drafts from the admin response browser.
  const where: Prisma.form_responseWhereInput = {
    formDefinitionId: formId,
    status: { not: 'draft' },
  };
  const [items, total] = await prisma.$transaction([
    prisma.form_response.findMany({
      where,
      select: {
        id: true,
        userId: true,
        values: true,
        submittedAt: true,
        status: true,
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
