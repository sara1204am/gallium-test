'use client';

// TODO(form-redesign): standalone public-form rendering removed in Phase 0 teardown.
// The renderer (Ga10FormsRenderer), public-form API and standalone-forms service are
// rebuilt in Phase 7; until then this token route shows an "unavailable" placeholder.
import { useTranslations } from 'next-intl';

interface Props {
  token: string;
}

export function StandaloneSubmitClient(_props: Props) {
  const t = useTranslations('accessPages');
  const tCommon = useTranslations('common');
  return (
    <div>
      <h1>{t('publicForm.unavailableTitle')}</h1>
      <p>{tCommon('underReconstruction')}</p>
    </div>
  );
}
