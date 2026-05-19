import type { PrismaClient } from '@prisma/client';

const SELECT = {
  id: true,
  module: true,
  key: true,
  lang: true,
  value: true,
  updatedAt: true,
} as const;

export interface ListTranslationsOpts {
  module?: string;
  lang?: string;
  limit: number;
  offset: number;
}

export async function listTranslations(prisma: PrismaClient, opts: ListTranslationsOpts) {
  const where = {
    ...(opts.module ? { module: opts.module } : {}),
    ...(opts.lang ? { lang: opts.lang } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.translation.findMany({
      where,
      select: SELECT,
      orderBy: [{ module: 'asc' }, { key: 'asc' }, { lang: 'asc' }],
      take: opts.limit,
      skip: opts.offset,
    }),
    prisma.translation.count({ where }),
  ]);
  return { items, total };
}

export async function findTranslationById(prisma: PrismaClient, id: string) {
  return prisma.translation.findUnique({ where: { id }, select: SELECT });
}

export interface UpsertTranslationInput {
  module: string;
  key: string;
  lang: string;
  value: string;
}

export async function upsertTranslation(prisma: PrismaClient, input: UpsertTranslationInput) {
  return prisma.translation.upsert({
    where: { module_key_lang: { module: input.module, key: input.key, lang: input.lang } },
    create: { ...input, updatedAt: Date.now() },
    update: { value: input.value, updatedAt: Date.now() },
    select: SELECT,
  });
}

export async function updateTranslationValue(prisma: PrismaClient, id: string, value: string) {
  return prisma.translation.update({
    where: { id },
    data: { value, updatedAt: Date.now() },
    select: SELECT,
  });
}

export async function deleteTranslation(prisma: PrismaClient, id: string) {
  return prisma.translation.delete({ where: { id } });
}

export async function getModuleMap(prisma: PrismaClient, module: string, lang: string): Promise<Record<string, string>> {
  const rows = await prisma.translation.findMany({
    where: { module, lang },
    select: { key: true, value: true },
  });
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
