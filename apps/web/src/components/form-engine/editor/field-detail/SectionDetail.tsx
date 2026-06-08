'use client';

// Form Engine — Field detail · Section detail (spec §6.4).
//
// When a section sentinel is selected the right pane shows just its multilingual
// heading editor (`I18nLabelEditor`). The sentinel only carries a default-
// language `text` on the wire; non-default locales are resolved at publish time.

import { useTranslations } from 'next-intl';
import type { FieldElement, SectionSentinel } from '@ga10/shared';
import { I18nLabelEditor } from '../../ui/I18nLabelEditor';
import { applySectionHeadingMap, sectionHeadingMap } from './i18n-bridge';

export interface SectionDetailProps {
  section: SectionSentinel;
  languages: string[];
  defaultLang: string;
  readOnly: boolean;
  onChange: (next: FieldElement) => void;
}

export function SectionDetail({
  section,
  languages,
  defaultLang,
  readOnly,
  onChange,
}: SectionDetailProps) {
  const t = useTranslations('formEngine.editor');

  return (
    <div className="fe-ed-pane is-detail">
      <div className="fe-ed-detail-header">
        <span className="fe-ed-detail-icon">
          <i className="pi pi-bars" aria-hidden />
        </span>
        <div className="fe-ed-detail-titlebox">
          <div className="fe-ed-detail-title">
            {section.text || t('untitledSection')}
          </div>
          <div className="fe-ed-detail-key">{t('sectionDetail')}</div>
        </div>
      </div>
      <div className="fe-ed-detail-scroll">
        <div className="fe-ed-field">
          <span className="fe-ed-field-label">{t('sectionHeading')}</span>
          <I18nLabelEditor
            value={sectionHeadingMap(section, languages, defaultLang)}
            languages={languages}
            onChange={(map) =>
              onChange(applySectionHeadingMap(section, map, defaultLang))
            }
            disabled={readOnly}
          />
        </div>
      </div>
    </div>
  );
}
