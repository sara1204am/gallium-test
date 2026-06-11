'use client';

/**
 * Per-language value editor for the Edit panel, extracted from `EditPanel` and
 * restyled to the design prototype (`app/editpanel.jsx` → `ValueEditor`,
 * lines 262-317).
 *
 * Presentational + thin: all AI calls, value mutation, and validation live in
 * the parent `EditPanel`, which passes handlers down. Behaviour (generate /
 * suggestions gating, placeholder-mismatch warning, length ratio, EN
 * reference) is preserved 1:1 from the original inline block — minus the
 * EN reference card (the v2 ref only surfaces the base value once, in the
 * 'Translate from English' banner).
 */
import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { InputTextarea } from 'primereact/inputtextarea';
import type { AISuggestResponse, AISuggestVariant } from '@/lib/api/translations';
import { Btn, AIBadge, StatusTag, Icon } from '../ui';
import type { StatusTagValue } from '../ui';
import { SuggestionsPanel } from './SuggestionsPanel';

interface ValueDraft {
  value: string;
  status: 'DRAFT' | 'PUBLISHED';
  isAiGenerated: boolean;
  aiConfidence: number | null;
}

type Tone = 'formal' | 'neutral' | 'colloquial';

export interface ValueEditorProps {
  lang: { code: string; name: string; flag: string | null; isBase: boolean };
  value: ValueDraft;
  /** Base-language (reference) text for length ratio + EN preview. */
  enValue: string;
  baseLang: { name: string; flag: string | null } | undefined;
  /** Computed length-ratio descriptor, or null when not comparable. */
  ratio: { ratio: string; ok: boolean } | null;
  ratioColor: string;
  inferredUiType: string | null;
  placeholderMismatch: boolean;
  generating: boolean;
  suggesting: boolean;
  suggestions: AISuggestResponse | null;
  selectedTone: Tone | null;
  /** True once the key exists server-side (AI affordances require it). */
  aiEnabled: boolean;
  valueAriaLabel: string;
  valuePlaceholder: string;
  onChange: (value: string) => void;
  onBlurBase: () => void;
  onGenerate: () => void;
  onSuggestions: () => void;
  onPickSuggestion: (tone: Tone, variant: AISuggestVariant) => void;
}

const metaText: CSSProperties = { fontSize: 11.5, color: 'var(--tm-text-3)' };

function placeholdersOf(str: string): string[] {
  return (str.match(/\{[^}]+\}/g) ?? []).sort();
}

export function ValueEditor({
  lang,
  value,
  enValue,
  baseLang: _baseLang,
  ratio,
  ratioColor,
  inferredUiType,
  placeholderMismatch,
  generating,
  suggesting,
  suggestions,
  selectedTone,
  aiEnabled,
  valueAriaLabel,
  valuePlaceholder,
  onChange,
  onBlurBase,
  onGenerate,
  onSuggestions,
  onPickSuggestion,
}: ValueEditorProps) {
  const t = useTranslations('translationManager.valueEditor');
  const basePh = placeholdersOf(enValue);
  const valPh = placeholdersOf(value.value);

  return (
    <div style={{ padding: '14px 0 0' }}>
      {/* badge row */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}
      >
        <StatusTag status={value.status as StatusTagValue} small />
        {value.isAiGenerated && <AIBadge confidence={value.aiConfidence ?? undefined} />}
      </div>

      {/* textarea + generating shimmer */}
      <div style={{ position: 'relative' }}>
        <InputTextarea
          value={value.value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {
            if (lang.isBase) onBlurBase();
          }}
          rows={4}
          style={{ width: '100%', borderRadius: 9, lineHeight: 1.55 }}
          aria-label={valueAriaLabel}
          placeholder={valuePlaceholder}
          disabled={generating}
        />
        {generating && <div className="tm-skeleton-shimmer" aria-hidden />}
      </div>

      {/* meta row: length ratio · chars · generate/suggestions */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, flexWrap: 'wrap' }}
      >
        {!lang.isBase && ratio && (
          <span
            style={{
              fontSize: 11.5,
              color: ratioColor,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Icon name="zap" size={12} color={ratioColor} />
            {t('ratio', { pct: Math.round(parseFloat(ratio.ratio) * 100) })}
            {inferredUiType && (
              <span style={{ color: 'var(--tm-text-3)', fontWeight: 400 }}>· {inferredUiType}</span>
            )}
          </span>
        )}
        <span style={metaText}>{value.value.length} {t('chars')}</span>
        <div style={{ flex: 1 }} />
        {!lang.isBase && (
          <>
            <Btn
              variant="ghost"
              size="sm"
              icon="sparkles"
              onClick={onGenerate}
              loading={generating}
              disabled={!aiEnabled}
              title={!aiEnabled ? t('saveFirst') : undefined}
              style={{ color: 'var(--tm-ai)' }}
            >
              {t('generate')}
            </Btn>
            <Btn
              variant="ghost"
              size="sm"
              icon="layers"
              onClick={onSuggestions}
              loading={suggesting}
              disabled={!aiEnabled}
              title={!aiEnabled ? t('saveFirstSuggestions') : undefined}
            >
              {t('suggestions')}
            </Btn>
          </>
        )}
      </div>

      {/* placeholder-mismatch warning panel (v2 ref: editpanel.jsx:309-314) */}
      {placeholderMismatch && (
        <div
          className="tm-anim-fade"
          style={{
            marginTop: 8,
            padding: '9px 11px',
            background: 'var(--tm-warning-light)',
            borderRadius: 8,
            fontSize: 12,
            color: 'var(--tm-warning)',
            display: 'flex',
            gap: 8,
            alignItems: 'flex-start',
          }}
        >
          <Icon
            name="alertTriangle"
            size={14}
            color="var(--tm-warning)"
            style={{ marginTop: 1, flexShrink: 0 }}
          />
          <span>
            {t('placeholderMismatch', {
              base: basePh.length ? basePh.join(', ') : t('none'),
              current: valPh.length ? valPh.join(', ') : t('none'),
            })}
          </span>
        </div>
      )}

      {/* suggestions panel */}
      {!lang.isBase && suggestions && (
        <SuggestionsPanel
          data={suggestions}
          selected={selectedTone}
          langCode={lang.code}
          onSelect={onPickSuggestion}
        />
      )}
    </div>
  );
}
