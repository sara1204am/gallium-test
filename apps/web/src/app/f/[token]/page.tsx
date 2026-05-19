// Public token-gated form render page at /f/[token].
// Anonymous users land here from a generated single-use URL.
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { StandaloneSubmitClient } from './standalone-submit-client';

export async function generateMetadata() {
  const t = await getTranslations('accessPages');
  return { title: t('publicForm.pageTitle') };
}
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ token: string }>;
}

export default async function PublicStandaloneFormPage({ params }: Props) {
  const { token } = await params;
  if (!token || token.length < 16) notFound();
  return (
    <main style={styles.page}>
      <StandaloneSubmitClient token={token} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720, margin: '0 auto', padding: '32px 24px 64px' },
};
