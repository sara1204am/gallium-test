// Form Engine — Responses page (spec §responses).
//
// Server Component wrapper. Shows the form title + form ID in the heading,
// then delegates the interactive browser + export button to the
// `ResponsesBrowser` client component.

import { getTranslations } from 'next-intl/server';
import { ResponsesBrowser } from '@/components/form-engine/responses/ResponsesBrowser';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function FormResponsesPage({ params }: Props) {
  const { id } = await params;
  const t = await getTranslations('formEngine.responses');

  return (
    <div className="fe-responses-page">
      <header className="fe-responses-header">
        <h2 className="fe-responses-title">{t('title')}</h2>
        <p className="fe-responses-subtitle fe-mono">{id}</p>
      </header>
      <ResponsesBrowser formId={id} />
    </div>
  );
}
