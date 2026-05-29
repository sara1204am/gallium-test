/**
 * Glossary repository — Phase 4.
 *
 * One file per Prisma model per `server-layer.md`. Encapsulates the joined
 * read patterns (entries + their per-language translations) so the service
 * stays focused on business logic.
 */
import type { Prisma, PrismaClient } from '@prisma/client';

export interface CreateEntryInput {
  id: string;
  term: string;
  description: string | null;
  isMandatory: boolean;
}

export interface UpdateEntryInput {
  term?: string;
  description?: string | null;
  isMandatory?: boolean;
}

export function listEntries(prisma: PrismaClient | Prisma.TransactionClient) {
  return prisma.translation_glossary_entry.findMany({
    include: {
      translations: { include: { language: { select: { id: true, code: true, name: true } } } },
    },
    orderBy: { term: 'asc' },
  });
}

export function getEntry(prisma: PrismaClient | Prisma.TransactionClient, id: string) {
  return prisma.translation_glossary_entry.findUnique({
    where: { id },
    include: {
      translations: { include: { language: { select: { id: true, code: true, name: true } } } },
    },
  });
}

export function findByTerm(prisma: PrismaClient | Prisma.TransactionClient, term: string) {
  return prisma.translation_glossary_entry.findUnique({ where: { term } });
}

export function createEntry(
  prisma: PrismaClient | Prisma.TransactionClient,
  input: CreateEntryInput,
) {
  return prisma.translation_glossary_entry.create({
    data: {
      id: input.id,
      term: input.term,
      description: input.description,
      isMandatory: input.isMandatory,
    },
  });
}

export function updateEntry(
  prisma: PrismaClient | Prisma.TransactionClient,
  id: string,
  input: UpdateEntryInput,
) {
  return prisma.translation_glossary_entry.update({
    where: { id },
    data: {
      ...(input.term !== undefined ? { term: input.term } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.isMandatory !== undefined ? { isMandatory: input.isMandatory } : {}),
    },
  });
}

export function deleteEntry(prisma: PrismaClient | Prisma.TransactionClient, id: string) {
  return prisma.translation_glossary_entry.delete({ where: { id } });
}

export async function replaceTranslations(
  prisma: PrismaClient | Prisma.TransactionClient,
  entryId: string,
  translations: Array<{ languageId: string; value: string }>,
) {
  // Two-step: wipe existing rows, recreate. Sequential awaits because the
  // function accepts either a PrismaClient or a TransactionClient (the
  // latter doesn't expose `$transaction`).
  await prisma.glossary_translation.deleteMany({ where: { entryId } });
  if (translations.length > 0) {
    await prisma.glossary_translation.createMany({
      data: translations.map((t) => ({ entryId, languageId: t.languageId, value: t.value })),
    });
  }
}

/**
 * Active glossary entries with their translations indexed by lang code.
 * Convenience for prompt builders that need `{ term, translation, isMandatory }`.
 */
export async function getActiveEntries(prisma: PrismaClient | Prisma.TransactionClient) {
  const rows = await prisma.translation_glossary_entry.findMany({
    include: { translations: { include: { language: true } } },
    orderBy: { term: 'asc' },
  });
  return rows;
}
