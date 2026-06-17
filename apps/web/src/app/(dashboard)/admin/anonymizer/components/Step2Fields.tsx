'use client';

import { useTranslations } from 'next-intl';
import type { AnonymizerEntityType, AnonymizerFieldRule, AnonymizerPreset } from '@ga10/shared/types/anonymizer';
import type { AnonymizerFieldPreview, EntitySearchResult } from '@/lib/api/anonymizer';
import { FieldRuleSelector } from './FieldRuleSelector';

interface Props {
  entity: EntitySearchResult;
  entityType: AnonymizerEntityType;
  fields: AnonymizerFieldPreview[];
  selected: Set<string>;
  onToggle: (name: string) => void;
  detectedAI: Set<string>;
  fieldRules: Map<string, AnonymizerFieldRule>;
  onChangeRule: (rule: AnonymizerFieldRule) => void;
  customs: AnonymizerPreset[];
}

export function Step2Fields({
  entity,
  entityType,
  fields,
  selected,
  onToggle,
  detectedAI,
  fieldRules,
  onChangeRule,
  customs,
}: Props): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  return (
    <div className="section-gap">
      <div
        className="row"
        style={{ gap: 10, padding: '10px 14px', background: 'var(--surface-2)', borderRadius: 8, border: '1px solid var(--border-faint)' }}
      >
        <span className="audit__by-avatar">{entity.initials}</span>
        <span style={{ fontWeight: 700 }}>{entity.name}</span>
        <span className="badge badge--outline">{t(`entityTypes.${entityType}`)}</span>
        <span className="mono muted grow" style={{ textAlign: 'right', fontSize: 11.5 }}>{entity.id}</span>
      </div>

      <div className="stack field-list">
        {fields.map((f) => {
          const on = selected.has(f.name);
          const isAI = detectedAI.has(f.name);
          const rule = fieldRules.get(f.name) ?? { field: f.name, kind: 'none' as const };
          return (
            <label key={f.name} className={`field-row${on ? ' field-row--on' : ''}`} data-testid={`field-row-${f.name}`}>
              {/* biome-ignore lint/a11y/useSemanticElements: styled checkbox renders an icon child; an <input type="checkbox"> cannot host the <i> indicator or the custom styling, so the button+role=checkbox ARIA pattern is used. */}
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                data-testid={`field-checkbox-${f.name}`}
                className={`checkbox checkbox--danger${on ? ' checkbox--on' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  onToggle(f.name);
                }}
              >
                <i className="pi pi-check" />
              </button>
              <span className="field-row__name">{f.name}</span>
              {isAI && on && (
                <span className="badge badge--ai">
                  <i className="pi pi-sparkles" />
                  {t('step2.aiBadge')}
                </span>
              )}
              <span className="field-row__spacer" />
              {on && (
                <FieldRuleSelector
                  field={f.name}
                  rule={rule}
                  customs={customs}
                  onChange={onChangeRule}
                  testId={`field-rule-${f.name}`}
                />
              )}
              <span className="field-row__value">{f.value}</span>
            </label>
          );
        })}
      </div>

      <div className="banner banner--danger" data-testid="irreversible-banner">
        <i className="pi pi-exclamation-triangle" />
        <div>
          <div className="banner__title">{t('step2.irreversibleTitle')}</div>
          <div style={{ fontSize: 12.5, marginTop: 2 }}>{t('step2.irreversibleBody')}</div>
        </div>
      </div>
    </div>
  );
}
