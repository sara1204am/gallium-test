/**
 * Glossary helpers for prompt injection — Phase 4.
 *
 * Each translation-generating service calls `loadGlossaryForLang` to get the
 * subset of glossary entries that have a translation in the target language.
 * Empty-list is safe: the prompt builders only emit a glossary block when at
 * least one entry exists.
 */
import 'server-only';
import type { PrismaClient } from '@prisma/client';

export interface GlossaryForPrompt {
  term: string;
  translation: string;
  isMandatory: boolean;
}

export async function loadGlossaryForLang(
  prisma: PrismaClient,
  langCode: string,
): Promise<GlossaryForPrompt[]> {
  const entries = await prisma.translation_glossary_entry.findMany({
    include: { translations: { include: { language: true } } },
  });
  if (entries.length === 0) return [];
  const result: GlossaryForPrompt[] = [];
  for (const e of entries) {
    const t = e.translations.find((tr) => tr.language.code === langCode);
    if (!t || !t.value.trim()) continue;
    result.push({ term: e.term, translation: t.value, isMandatory: e.isMandatory });
  }
  return result;
}
