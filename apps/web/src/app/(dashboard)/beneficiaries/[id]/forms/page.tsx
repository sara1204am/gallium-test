// TODO(form-redesign): beneficiary Forms tab (form assignments) gutted in Phase 0 teardown.
// The /api/beneficiaries/[id]/forms endpoint and beneficiary-form.service were removed;
// the assignment list + fill links are rebuilt in Phase 7. Placeholder kept so the route resolves.
'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

export default function BeneficiaryFormsPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const t = useTranslations('forms');
  const tCommon = useTranslations('common');

  return (
    <main style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ fontSize: 20, fontWeight: 600 }}>{t('list.title')}</h1>
        <Link href={`/beneficiaries/${id}`} style={{ fontSize: 13 }}>
          {tCommon('back')}
        </Link>
      </header>
      <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>{tCommon('underReconstruction')}</p>
    </main>
  );
}
