'use client';

// Form Engine — Field detail panel.
//
// Switches on the current selection:
//   • nothing selected → empty state ("Select a field to edit its details");
//   • a section sentinel → `SectionDetail` (multilingual heading);
//   • a leaf field → a header (label + mono key + "Improve with AI") over THREE
//     collapsible sections — Content (Basics + Settings), Logic & Validation
//     (Validation + Logic) and Appearance (Style) — stacked in a single scroll
//     so the common fields are visible without tab-hopping.
//
// All section bodies stay MOUNTED even when collapsed (hidden via CSS) so the
// expression-validity signals from the Validation + Logic surfaces stay live
// regardless of which sections are open. Validity is ANDed across constraint /
// relevant / calculation and reported up via `onExprValidity(cid, valid)` so the
// field's list + tree rows raise the red issue badge.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  isSectionSentinel,
  type ColumnDef,
  type FieldElement,
  type LeafField,
} from '@ga10/shared';
import type { AiFieldRef } from '@/lib/api/form-engine';
import { elementIcon } from '../field-element';
import { BasicsTab, type CatalogChoice } from './BasicsTab';
import { SettingsTab } from './SettingsTab';
import { ValidationTab } from './ValidationTab';
import { LogicTab } from './LogicTab';
import { StyleTab } from './StyleTab';
import { SectionDetail } from './SectionDetail';
import { ImproveFieldButton } from './ImproveFieldButton';

type SectionKey = 'content' | 'logic' | 'appearance';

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
  onChange: (cid: string, next: FieldElement) => void;
  /** Report aggregate expression validity for this field → issue badge. */
  onExprValidity: (cid: string, valid: boolean) => void;
  /** Open the in-editor CatalogPicker modal for the given field cid. */
  onOpenCatalogPicker?: (cid: string) => void;
  /** Surface an "AI capabilities are disabled" toast from a child tab. */
  onAiDisabledHint?: () => void;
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
  onChange,
  onExprValidity,
  onOpenCatalogPicker,
  onAiDisabledHint,
}: FieldDetailPanelProps) {
  const t = useTranslations('formEngine.editor');
  const [collapsed, setCollapsed] = useState<Record<SectionKey, boolean>>({
    content: false,
    logic: false,
    appearance: false,
  });
  const toggleSection = useCallback((key: SectionKey) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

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
        <div className="fe-ed-empty fe-ed-detail-empty">
          <span className="fe-ed-detail-empty-badge" aria-hidden>
            <i className="pi pi-pencil" />
          </span>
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

      <div className="fe-ed-detail-scroll">
        <DetailSection
          sectionKey="content"
          title={t('section.content')}
          icon="pi pi-pencil"
          collapsed={collapsed.content}
          onToggle={toggleSection}
          collapseLabel={t('collapse')}
          expandLabel={t('expand')}
        >
          <BasicsTab
            field={field}
            languages={languages}
            defaultLang={defaultLang}
            columns={columns}
            catalogs={catalogs}
            keyLocked={field.key != null && lockedKeys.has(field.key)}
            readOnly={readOnly}
            onChange={(next) => onChange(cid, next)}
            onAiDisabledHint={onAiDisabledHint}
            onOpenCatalogPicker={
              onOpenCatalogPicker ? () => onOpenCatalogPicker(cid) : undefined
            }
          />
          <SettingsTab
            field={field}
            readOnly={readOnly}
            onChange={(next) => onChange(cid, next)}
          />
        </DetailSection>

        <DetailSection
          sectionKey="logic"
          title={t('section.logicValidation')}
          icon="pi pi-sitemap"
          collapsed={collapsed.logic}
          onToggle={toggleSection}
          collapseLabel={t('collapse')}
          expandLabel={t('expand')}
        >
          {/* Both bodies stay mounted (key={cid} resets per selection) so the
            * constraint / relevant / calculation validity stays live even when
            * the section is collapsed. */}
          <ValidationTab
            key={`v-${cid}`}
            field={field}
            languages={languages}
            defaultLang={defaultLang}
            knownKeys={knownKeys}
            otherFields={otherFields}
            readOnly={readOnly}
            onChange={(next) => onChange(cid, next)}
            onConstraintValidity={(v) => {
              validityRef.current.constraint = v;
              reportValidity(cid);
            }}
            onCalculationValidity={(v) => {
              validityRef.current.calculation = v;
              reportValidity(cid);
            }}
            onRelevantValidity={(v) => {
              validityRef.current.relevant = v;
              reportValidity(cid);
            }}
          />
          <LogicTab
            key={`l-${cid}`}
            field={field}
            knownKeys={knownKeys}
            otherFields={otherFields}
            readOnly={readOnly}
            onChange={(next) => onChange(cid, next)}
            onValidityChange={(v) => {
              validityRef.current.relevant = v;
              reportValidity(cid);
            }}
          />
        </DetailSection>

        <DetailSection
          sectionKey="appearance"
          title={t('section.appearance')}
          icon="pi pi-palette"
          collapsed={collapsed.appearance}
          onToggle={toggleSection}
          collapseLabel={t('collapse')}
          expandLabel={t('expand')}
        >
          <StyleTab
            field={field}
            readOnly={readOnly}
            onChange={(next) => onChange(cid, next)}
          />
        </DetailSection>
      </div>
    </div>
  );
}

/**
 * A collapsible detail section. The body stays MOUNTED when collapsed (hidden
 * via the `is-collapsed` CSS class) so child validity reporting keeps running.
 */
function DetailSection({
  sectionKey,
  title,
  icon,
  collapsed,
  onToggle,
  collapseLabel,
  expandLabel,
  children,
}: {
  sectionKey: SectionKey;
  title: string;
  icon: string;
  collapsed: boolean;
  onToggle: (key: SectionKey) => void;
  collapseLabel: string;
  expandLabel: string;
  children: ReactNode;
}) {
  return (
    <section className={`fe-ed-section${collapsed ? ' is-collapsed' : ''}`}>
      <button
        type="button"
        className="fe-ed-section-head"
        onClick={() => onToggle(sectionKey)}
        aria-expanded={!collapsed}
        aria-label={collapsed ? expandLabel : collapseLabel}
      >
        <i
          className={`pi ${collapsed ? 'pi-chevron-right' : 'pi-chevron-down'} fe-ed-section-caret`}
          aria-hidden
        />
        <i className={`${icon} fe-ed-section-icon`} aria-hidden />
        <span className="fe-ed-section-title">{title}</span>
      </button>
      <div className="fe-ed-section-body">{children}</div>
    </section>
  );
}
