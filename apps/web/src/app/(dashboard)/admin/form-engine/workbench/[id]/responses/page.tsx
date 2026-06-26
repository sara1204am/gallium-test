// Form Engine — Responses page (spec §responses).
//
// Server Component wrapper. The interactive browser renders its own heading
// (the form's friendly name, resolved client-side) + the export button.

import { ResponsesBrowser } from '@/components/form-engine/responses/ResponsesBrowser';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function FormResponsesPage({ params }: Props) {
  const { id } = await params;

  return (
    <div className="fe-responses-page">
      <ResponsesBrowser formId={id} />
    </div>
  );
}
