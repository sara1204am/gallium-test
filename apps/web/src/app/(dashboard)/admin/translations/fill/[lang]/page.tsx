import { permanentRedirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/**
 * Legacy route — Fill flashcards moved under the unified Flashcards tab. Kept as
 * a permanent redirect (preserving the language) so old links keep working.
 */
export default async function FillRedirect({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<never> {
  const { lang } = await params;
  permanentRedirect(`/admin/translations/flashcards/${lang}?mode=fill`);
}
