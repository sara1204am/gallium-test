import { notFound } from 'next/navigation';
import { prisma } from '@/server/prisma';
import { FlashcardMode } from '../../_components/flashcard/FlashcardMode';
import { TabsBar } from '../../_components/TabsBar';

export const metadata = { title: 'Flashcards — Translation Manager' };
export const dynamic = 'force-dynamic';

/**
 * Flashcards route (per-language) — merges the former `fill/[lang]` and
 * `review/[lang]` pages. The `?mode=fill|review` search param (default `fill`)
 * selects the queue strategy. Same RSC gate as before: 404 unless the target
 * language exists, is active and is NOT the base language; the base language is
 * also required to render the reference column.
 */
export default async function FlashcardsLangPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const { lang } = await params;
  const { mode: modeParam } = await searchParams;
  const mode = modeParam === 'review' ? 'review' : 'fill';

  const language = await prisma.translation_language.findUnique({ where: { code: lang } });
  if (!language || !language.isActive || language.isBase) notFound();
  const baseLang = await prisma.translation_language.findFirst({ where: { isBase: true } });
  if (!baseLang) notFound();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <TabsBar />
      <FlashcardMode
        mode={mode}
        targetLang={{ code: language.code, name: language.name, flag: language.flag }}
        baseLang={{ code: baseLang.code, name: baseLang.name, flag: baseLang.flag }}
      />
    </div>
  );
}
