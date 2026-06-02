'use client';

import { useTranslations } from 'next-intl';
import { ANONYMIZER_TEMPLATES, type AnonymizerTemplate } from '@ga10/shared/types/anonymizer';

export function TemplateChips({
  activeTpl,
  onApply,
}: {
  activeTpl: string | null;
  onApply: (tpl: AnonymizerTemplate) => void;
}): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  return (
    <div className="row" style={{ gap: 9, flexWrap: 'wrap', marginBottom: 16 }}>
      <span className="muted" style={{ fontSize: 12, fontWeight: 600, marginRight: 2 }}>
        {t('step2.templates')}
      </span>
      {ANONYMIZER_TEMPLATES.map((tpl) => (
        <button
          key={tpl.id}
          type="button"
          className={`chip${activeTpl === tpl.id ? ' chip--active' : ''}`}
          data-testid={`template-chip-${tpl.id}`}
          onClick={() => onApply(tpl)}
        >
          <i className={`pi ${tpl.icon}`} />
          {t(`templates.${tpl.id}`)}
        </button>
      ))}
    </div>
  );
}
