'use client';

// Form Engine — Field detail panel (spec §6.4, right pane).
//
// Switches on the current selection:
//   • nothing selected → empty state ("Select a field to edit its details");
//   • a section sentinel → `SectionDetail` (multilingual heading);
//   • a leaf field → a header (label + mono key + "Improve with AI" [Phase 8
//     disabled]) over four tabs: Basics / Validation / QA coverage / PDF.
//
// Expression validity from the Validation tab is ANDed across constraint /
// relevance / calculation and reported up via `onExprValidity(cid, valid)` so
// the field's list + tree rows raise the red issue badge.

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  isSectionSentinel,
  type ColumnDef,
  type FieldElement,
  type LeafField,
} from '@ga10/shared';
import type { AiFieldRef } from '@/lib/api/form-engine';
import { elementIcon } from '../field-element';
import type { QaBlock } from '../qa-coverage';
import { BasicsTab, type CatalogChoice } from './BasicsTab';
import { ValidationTab } from './ValidationTab';
import { QaCoveragePanel } from './QaCoveragePanel';
import { PdfTab } from './PdfTab';
import { SectionDetail } from './SectionDetail';
import { ImproveFieldButton } from './ImproveFieldButton';

type DetailTab = 'basics' | 'validation' | 'qa' | 'pdf';

export interface FieldDetailPanelProps {
  /** The selected element + its client id, or null when nothing is selected. */
  selection: { cid: string; element: FieldElement } | null;
  languages: string[];
  defaultLang: string;
  columns: ColumnDef[];
  catalogs: CatalogChoice[];
  /** Field keys an expression may reference (all leaf keys in the form). */
  knownKeys: string[];
  /** All leaf fields (key/label/type) for AI cross-field context. */
  allFields: AiFieldRef[];
  /** Keys referenced by saved submissions → locked from rename (best-effort). */
  lockedKeys: ReadonlySet<string>;
  readOnly: boolean;
  qa: QaBlock;
  onChange: (cid: string, next: FieldElement) => void;
  onQaChange: (cid: string, next: QaBlock) => void;
  /** Report aggregate expression validity for this field → issue badge. */
  onExprValidity: (cid: string, valid: boolean) => void;
  /** Open the in-editor CatalogPicker modal for the given field cid. */
  onOpenCatalogPicker?: (cid: string) => void;
}

export function FieldDetailPanel({
  selection,
  languages,
  defaultLang,
  columns,
  catalogs,
  knownKeys,
  allFields,
  lockedKeys,
  readOnly,
  qa,
  onChange,
  onQaChange,
  onExprValidity,
  onOpenCatalogPicker,
}: FieldDetailPanelProps) {
  const t = useTranslations('formEngine.editor');
  const [tab, setTab] = useState<DetailTab>('basics');

  // Per-expression validity for the current field. Re-ANDed on every report.
  const validityRef = useRef({ constraint: true, relevant: true, calculation: true });

  const reportValidity = useCallback(
    (cid: string) => {
      const v = validityRef.current;
      onExprValidity(cid, v.constraint && v.relevant && v.calculation);
    },
    [onExprValidity],
  );

  if (!selection) {
    return (
      <div className="fe-ed-pane is-detail">
        <div className="fe-ed-empty" style={{ height: '100%' }}>
          <i className="pi pi-info-circle" aria-hidden style={{ fontSize: 28 }} />
          <span className="fe-ed-empty-text">{t('selectAField')}</span>
        </div>
      </div>
    );
  }

  const { cid, element } = selection;

  if (isSectionSentinel(element)) {
    return (
      <SectionDetail
        section={element}
        languages={languages}
        defaultLang={defaultLang}
        readOnly={readOnly}
        onChange={(next) => onChange(cid, next)}
      />
    );
  }

  const field = element as LeafField;
  const label = field.label || field.key;

  // Other fields = every leaf except the one being edited (for AI context).
  const otherFields = allFields.filter((f) => f.key !== field.key);

  const TABS: Array<{ key: DetailTab; labelKey: string }> = [
    { key: 'basics', labelKey: 'basics' },
    { key: 'validation', labelKey: 'validation' },
    { key: 'qa', labelKey: 'qa' },
    { key: 'pdf', labelKey: 'pdf' },
  ];

  return (
    <div className="fe-ed-pane is-detail">
      <div className="fe-ed-detail-header">
        <span className="fe-ed-detail-icon">
          <i className={elementIcon(field)} aria-hidden />
        </span>
        <div className="fe-ed-detail-titlebox">
          <div className="fe-ed-detail-title" title={label}>
            {label}
          </div>
          <div className="fe-ed-detail-key">{field.key}</div>
        </div>
        <ImproveFieldButton
          field={field}
          otherFields={otherFields}
          languages={languages}
          disabled={readOnly}
          onApply={(next) => onChange(cid, next)}
        />
      </div>

      <div className="fe-ed-detail-tabs" role="tablist">
        {TABS.map((tabDef) => (
          <button
            type="button"
            role="tab"
            key={tabDef.key}
            aria-selected={tab === tabDef.key}
            className={`fe-ed-tab${tab === tabDef.key ? ' is-active' : ''}`}
            onClick={() => setTab(tabDef.key)}
          >
            {t(`tab.${tabDef.labelKey}`)}
          </button>
        ))}
      </div>

      <div className="fe-ed-detail-scroll">
        {tab === 'basics' && (
          <BasicsTab
            field={field}
            languages={languages}
            defaultLang={defaultLang}
            columns={columns}
            catalogs={catalogs}
            keyLocked={field.key != null && lockedKeys.has(field.key)}
            readOnly={readOnly}
            onChange={(next) => onChange(cid, next)}
            onOpenCatalogPicker={
              onOpenCatalogPicker ? () => onOpenCatalogPicker(cid) : undefined
            }
          />
        )}
        {tab === 'validation' && (
          <ValidationTab
            // Reset per-field validity tracking when the selection changes.
            key={cid}
            field={field}
            languages={languages}
            knownKeys={knownKeys}
            otherFields={otherFields}
            readOnly={readOnly}
            onChange={(next) => onChange(cid, next)}
            onConstraintValidity={(v) => {
              validityRef.current.constraint = v;
              reportValidity(cid);
            }}
            onRelevantValidity={(v) => {
              validityRef.current.relevant = v;
              reportValidity(cid);
            }}
            onCalculationValidity={(v) => {
              validityRef.current.calculation = v;
              reportValidity(cid);
            }}
          />
        )}
        {tab === 'qa' && (
          <QaCoveragePanel
            field={field}
            qa={qa}
            readOnly={readOnly}
            onChange={(next) => onQaChange(cid, next)}
          />
        )}
        {tab === 'pdf' && (
          <PdfTab field={field} readOnly={readOnly} onChange={(next) => onChange(cid, next)} />
        )}
      </div>
    </div>
  );
}
