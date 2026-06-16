'use client';

import { useTranslations } from 'next-intl';
import { ANONYMIZER_ENTITY_TYPE_META, type AnonymizerEntityType } from '@ga10/shared/types/anonymizer';
import type { EntitySearchResult } from '@/lib/api/anonymizer';
import { EntitySearch } from './EntitySearch';

interface Props {
  entityType: AnonymizerEntityType;
  onEntityType: (t: AnonymizerEntityType) => void;
  entity: EntitySearchResult | null;
  onEntity: (e: EntitySearchResult | null) => void;
  useAI: boolean;
  onUseAI: (v: boolean) => void;
  busy: boolean;
}

export function Step1Entity({ entityType, onEntityType, entity, onEntity, useAI, onUseAI, busy }: Props): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  return (
    <div className="section-gap">
      <div className="field">
        <label className="field__label">{t('step1.entityTypeLabel')}</label>
        <select
          className="select"
          data-testid="entity-type-select"
          value={entityType}
          disabled={busy}
          onChange={(e) => {
            onEntityType(e.target.value as AnonymizerEntityType);
            onEntity(null);
          }}
        >
          {ANONYMIZER_ENTITY_TYPE_META.map((m) => (
            <option key={m.value} value={m.value}>
              {t(`entityTypes.${m.value}`)}
            </option>
          ))}
        </select>
      </div>

      <EntitySearch entityType={entityType} value={entity} onSelect={onEntity} disabled={busy} />

      <div>
        <label className="row" style={{ gap: 10, cursor: 'pointer', alignItems: 'flex-start' }}>
          {/* biome-ignore lint/a11y/useSemanticElements: styled checkbox renders an icon child; an <input type="checkbox"> cannot host the <i> indicator or the custom styling, so the button+role=checkbox ARIA pattern is used. */}
          <button
            type="button"
            role="checkbox"
            aria-checked={useAI}
            data-testid="ai-toggle"
            className={`checkbox${useAI ? ' checkbox--on' : ''}`}
            onClick={(e) => {
              e.preventDefault();
              onUseAI(!useAI);
            }}
          >
            <i className="pi pi-check" />
          </button>
          <span>
            <span style={{ display: 'block', fontWeight: 600, fontSize: 13.5 }}>{t('step1.aiToggle')}</span>
            <span className="muted" style={{ display: 'block', fontSize: 12.5 }}>{t('step1.aiHint')}</span>
          </span>
        </label>
        {useAI && (
          <div className="banner banner--amber fade-in" data-testid="ai-warning-banner" style={{ marginTop: 12 }}>
            <i className="pi pi-exclamation-triangle" />
            <div>
              <div className="banner__title">{t('step1.aiWarningTitle')}</div>
              <div style={{ fontSize: 12.5, marginTop: 2 }}>{t('step1.aiWarningBody')}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
