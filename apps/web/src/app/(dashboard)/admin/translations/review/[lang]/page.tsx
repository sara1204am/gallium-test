import { notFound } from 'next/navigation';
import { prisma } from '@/server/prisma';
import { FlashcardMode } from '../../_components/flashcard/FlashcardMode';

export const metadata = { title: 'Review AI translations — Translation Manager' };
export const dynamic = 'force-dynamic';

export default async function ReviewFlashcardPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const language = await prisma.translation_language.findUnique({ where: { code: lang } });
  if (!language || !language.isActive || language.isBase) notFound();
  const baseLang = await prisma.translation_language.findFirst({ where: { isBase: true } });
  if (!baseLang) notFound();
  return (
    <FlashcardMode
      mode="review"
      targetLang={{ code: language.code, name: language.name, flag: language.flag }}
      baseLang={{ code: baseLang.code, name: baseLang.name, flag: baseLang.flag }}
    />
  );
}
