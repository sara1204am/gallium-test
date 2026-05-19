'use client';

// Form Engine — per-field QA-coverage panel.
//
// FE-5 (field-detail panel). A tab of the field-detail panel that folds in
// the FORM_QA_RULES MUST/SHOULD/NICE rule-coverage
// layer (PLAN §2.2, §10). Each required slot renders one of three states:
//   - Filled            → value chip + clear
//   - Explicitly "none" → grey chip + clear
//   - Missing           → "Decide" → enter value, pick "none"/"auto"
//
// The `qa` block persists alongside the field config (the field-detail draft
// in `useFieldDetail`). The P29 `qa-suggest` AI surface (FORM_QA_RULES) backs
// `onAiSuggest`; the panel itself is presentational.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { ProgressBar } from 'primereact/progressbar';
import type { FormEngineFieldType } from '@ga10/shared';
import {
  computeFieldCompletion,
  requiredSlots,
  type QaBlock,
  type QaSlotValue,
  type QaTier,
} from './qa-coverage';

interface QaCoveragePanelProps {
  fieldType: FormEngineFieldType;
  qa: QaBlock;
  onChange: (next: QaBlock) => void;
  disabled?: boolean;
  /** P29 `qa-suggest` — fills all missing slots for this field. */
  onAiSuggest?: () => void;
  aiSuggesting?: boolean;
}

const TIERS: QaTier[] = ['must', 'should', 'nice'];

/** The QA-coverage tab content. */
export function QaCoveragePanel({
  fieldType,
  qa,
  onChange,
  disabled,
  onAiSuggest,
  aiSuggesting,
}: QaCoveragePanelProps) {
  const t = useTranslations('formEngine.editor.qa');
  const completion = computeFieldCompletion(fieldType, qa);

  const setSlot = (tier: QaTier, slot: string, value: QaSlotValue) => {
    onChange({ ...qa, [tier]: { ...qa[tier], [slot]: value } });
  };

  const clearSlot = (tier: QaTier, slot: string) => {
    const tierBlock = { ...qa[tier] };
    delete tierBlock[slot];
    onChange({ ...qa, [tier]: tierBlock });
  };

  return (
    <div style={styles.root}>
      <div style={styles.bars}>
        {(
          [
            ['must', completion.mustPct],
            ['should', completion.shouldPct],
            ['nice', completion.nicePct],
          ] as const
        ).map(([tier, pct]) => (
          <div key={tier} style={styles.barRow}>
            <span style={styles.barLabel}>{t(`tier.${tier}`)}</span>
            <ProgressBar
              value={pct}
              showValue={false}
              style={{ flex: 1, height: 8 }}
              aria-label={t('tierPct', { tier: t(`tier.${tier}`), pct })}
            />
            <span style={styles.barPct}>{pct}%</span>
          </div>
        ))}
      </div>

      {onAiSuggest && (
        <Button
          type="button"
          icon="pi pi-sparkles"
          label={aiSuggesting ? t('suggesting') : t('suggestRules')}
          size="small"
          disabled={disabled || aiSuggesting}
          onClick={onAiSuggest}
        />
      )}

      {TIERS.map((tier) => {
        const slots = requiredSlots(fieldType, tier);
        if (slots.length === 0) {
          return (
            <section key={tier}>
              <h4 style={styles.tierHeading}>{t(`tier.${tier}`)}</h4>
              <p style={styles.exempt}>{t('exempt')}</p>
            </section>
          );
        }
        return (
          <section key={tier}>
            <h4 style={styles.tierHeading}>{t(`tier.${tier}`)}</h4>
            <ul style={styles.slotList}>
              {slots.map((slot) => (
                <QaSlotRow
                  key={slot}
                  tier={tier}
                  slot={slot}
                  value={qa[tier][slot]}
                  declared={Object.hasOwn(qa[tier], slot)}
                  disabled={disabled}
                  onSet={(v) => setSlot(tier, slot, v)}
                  onClear={() => clearSlot(tier, slot)}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function QaSlotRow({
  tier,
  slot,
  value,
  declared,
  disabled,
  onSet,
  onClear,
}: {
  tier: QaTier;
  slot: string;
  value: QaSlotValue | undefined;
  declared: boolean;
  disabled?: boolean;
  onSet: (value: QaSlotValue) => void;
  onClear: () => void;
}) {
  const t = useTranslations('formEngine.editor.qa');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const isNone = value === 'none';
  const isAuto = value === 'auto';

  return (
    <li style={styles.slotRow}>
      <span style={styles.slotName}>{slot}</span>
      {declared ? (
        <span style={styles.slotState}>
          <span
            style={{
              ...styles.chip,
              ...(isNone || isAuto ? styles.chipSentinel : styles.chipValue),
            }}
          >
            {isNone ? t('none') : isAuto ? t('auto') : String(value)}
          </span>
          <Button
            type="button"
            icon="pi pi-times"
            rounded
            text
            size="small"
            disabled={disabled}
            onClick={onClear}
            aria-label={t('clearSlot', { slot })}
          />
        </span>
      ) : editing ? (
        <span style={styles.slotEditor}>
          <InputText
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('enterValue')}
            style={{ flex: 1 }}
            aria-label={t('enterValueFor', { slot })}
          />
          <Button
            type="button"
            label={t('save')}
            size="small"
            disabled={disabled || draft.trim() === ''}
            onClick={() => {
              onSet(draft.trim());
              setEditing(false);
              setDraft('');
            }}
          />
          <Button
            type="button"
            label={t('none')}
            size="small"
            text
            disabled={disabled}
            onClick={() => {
              onSet('none');
              setEditing(false);
            }}
          />
          <Button
            type="button"
            label={t('auto')}
            size="small"
            text
            disabled={disabled}
            onClick={() => {
              onSet('auto');
              setEditing(false);
            }}
          />
        </span>
      ) : (
        <Button
          type="button"
          label={t('decide')}
          icon="pi pi-exclamation-circle"
          size="small"
          severity="danger"
          outlined
          disabled={disabled}
          onClick={() => setEditing(true)}
          data-testid={`fe-qa-decide-${tier}-${slot}`}
        />
      )}
    </li>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 14 },
  bars: { display: 'flex', flexDirection: 'column', gap: 6 },
  barRow: { display: 'flex', alignItems: 'center', gap: 8 },
  barLabel: {
    fontSize: 11,
    fontWeight: 600,
    textTransform: 'uppercase',
    width: 60,
    color: 'var(--color-muted)',
  },
  barPct: { fontSize: 12, fontWeight: 600, width: 38, textAlign: 'end' },
  tierHeading: {
    margin: '0 0 6px',
    fontSize: 12,
    fontWeight: 600,
  },
  exempt: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  slotList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  slotRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    minHeight: 32,
  },
  slotName: {
    fontSize: 12,
    fontFamily: 'var(--font-mono, monospace)',
    width: 140,
    flexShrink: 0,
  },
  slotState: { display: 'flex', alignItems: 'center', gap: 4 },
  slotEditor: { display: 'flex', alignItems: 'center', gap: 4, flex: 1 },
  chip: {
    fontSize: 12,
    padding: '2px 8px',
    borderRadius: 999,
  },
  chipValue: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
  },
  chipSentinel: {
    background: 'var(--color-bg-2)',
    color: 'var(--color-muted)',
    border: '1px solid var(--color-border)',
  },
};
