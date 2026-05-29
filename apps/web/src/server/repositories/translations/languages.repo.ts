/**
 * translation_language repository — Phase 2.
 *
 * Coverage queries return PUBLISHED + DRAFT counts so the dashboard can show
 * both "complete" (= published non-empty) and "draft progress" without an
 * extra round-trip.
 */
import type { Prisma, PrismaClient, translation_language } from '@prisma/client';

export type Tx = PrismaClient | Prisma.TransactionClient;

export function list(tx: Tx) {
  return tx.translation_language.findMany({
    orderBy: [{ isBase: 'desc' }, { code: 'asc' }],
  });
}

export function getById(tx: Tx, id: string) {
  return tx.translation_language.findUnique({ where: { id } });
}

export function getByCode(tx: Tx, code: string) {
  return tx.translation_language.findUnique({ where: { code } });
}

export function create(tx: Tx, data: Prisma.translation_languageUncheckedCreateInput) {
  return tx.translation_language.create({ data });
}

export function update(
  tx: Tx,
  id: string,
  data: Prisma.translation_languageUncheckedUpdateInput,
) {
  return tx.translation_language.update({ where: { id }, data });
}

export function remove(tx: Tx, id: string) {
  return tx.translation_language.delete({ where: { id } });
}

/** Count of values per (language, status) — used by the languages table. */
export async function coverageByLanguage(tx: Tx) {
  const langs = await list(tx);
  const totalKeys = await tx.translation_key.count();
  if (totalKeys === 0) {
    return langs.map((l) => ({ language: l, total: 0, complete: 0, draft: 0, coverage: 0 }));
  }
  const grouped = await tx.translation_value.groupBy({
    by: ['languageId', 'status'],
    _count: { _all: true },
    where: { NOT: { value: '' } },
  });
  return langs.map((l) => {
    let complete = 0;
    let draft = 0;
    for (const g of grouped) {
      if (g.languageId !== l.id) continue;
      if (g.status === 'PUBLISHED') complete += g._count._all;
      else draft += g._count._all;
    }
    const coverage = Math.round(((complete + draft) / totalKeys) * 100);
    return { language: l, total: totalKeys, complete, draft, coverage };
  });
}

/** Per-namespace × per-language coverage for the Languages tab accordion. */
export async function coverageByNamespace(tx: Tx) {
  const langs = await list(tx);
  const allKeys = await tx.translation_key.findMany({ select: { id: true, keyPath: true } });
  // Group keys by top-level namespace (first segment of keyPath).
  const nsKeys = new Map<string, string[]>();
  for (const k of allKeys) {
    const ns = k.keyPath.split('.')[0] ?? '';
    const arr = nsKeys.get(ns) ?? [];
    arr.push(k.id);
    nsKeys.set(ns, arr);
  }
  const values = await tx.translation_value.findMany({
    where: { NOT: { value: '' } },
    select: { keyId: true, languageId: true },
  });
  const lookup = new Set<string>();
  for (const v of values) lookup.add(`${v.keyId}|${v.languageId}`);

  return Array.from(nsKeys.entries())
    .map(([ns, ids]) => ({
      namespace: ns,
      total: ids.length,
      perLanguage: langs.map((l) => {
        let filled = 0;
        for (const id of ids) if (lookup.has(`${id}|${l.id}`)) filled += 1;
        return {
          code: l.code,
          name: l.name,
          coverage: ids.length === 0 ? 0 : Math.round((filled / ids.length) * 100),
        };
      }),
    }))
    .sort((a, b) => a.namespace.localeCompare(b.namespace));
}

export async function hasAnyValues(tx: Tx, languageId: string): Promise<boolean> {
  const found = await tx.translation_value.findFirst({
    where: { languageId, NOT: { value: '' } },
    select: { id: true },
  });
  return Boolean(found);
}

export function countValuesForLanguage(tx: Tx, languageId: string) {
  return tx.translation_value.count({ where: { languageId, NOT: { value: '' } } });
}

export type TranslationLanguageRow = translation_language;
