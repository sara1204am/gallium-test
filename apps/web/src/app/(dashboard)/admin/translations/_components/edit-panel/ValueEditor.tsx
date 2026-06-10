'use client';

/**
 * Per-language value editor for the Edit panel, extracted from `EditPanel` and
 * restyled to the design prototype (`app/editpanel.jsx` → `ValueEditor`).
 *
 * Presentational + thin: all AI calls, value mutation, and validation live in
 * the parent `EditPanel`, which passes handlers down. Behaviour (generate /
 * suggestions gating, placeholder-mismatch warning, length ratio, EN
 * reference) is preserved 1:1 from the original inline block.
 */
import type { CSSProperties } from 'react';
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

export function ValueEditor({
  lang,
  value,
  enValue,
  baseLang,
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
  return (
    <div style={{ padding: '14px 0 0' }}>
      {/* badge row */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}
      >
        <StatusTag status={value.status as StatusTagValue} small />
        {value.isAiGenerated && <AIBadge confidence={value.aiConfidence ?? undefined} />}
        {placeholderMismatch && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--tm-warning)',
              background: 'var(--tm-warning-light)',
              padding: '2px 8px',
              borderRadius: 99,
            }}
          >
            <Icon name="alertTriangle" size={11} color="var(--tm-warning)" />
            Placeholder mismatch vs EN
          </span>
        )}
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
            {ratio.ratio}× EN
            {inferredUiType && (
              <span style={{ color: 'var(--tm-text-3)', fontWeight: 400 }}>· {inferredUiType}</span>
            )}
          </span>
        )}
        <span style={metaText}>{value.value.length} chars</span>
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
              title={!aiEnabled ? 'Save the key first to generate with AI' : undefined}
              style={{ color: 'var(--tm-ai)' }}
            >
              Generate with AI
            </Btn>
            <Btn
              variant="ghost"
              size="sm"
              icon="layers"
              onClick={onSuggestions}
              loading={suggesting}
              disabled={!aiEnabled}
              title={!aiEnabled ? 'Save the key first to fetch suggestions' : undefined}
            >
              Suggestions
            </Btn>
          </>
        )}
      </div>

      {/* suggestions panel */}
      {!lang.isBase && suggestions && (
        <SuggestionsPanel
          data={suggestions}
          selected={selectedTone}
          langCode={lang.code}
          onSelect={onPickSuggestion}
        />
      )}

      {/* EN reference */}
      {!lang.isBase && enValue && (
        <div
          style={{
            marginTop: 12,
            padding: '8px 11px',
            background: 'var(--tm-accent-tint)',
            borderRadius: 9,
            border: '1px solid var(--tm-accent-light)',
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: 'var(--tm-accent)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginBottom: 3,
            }}
          >
            {baseLang?.flag ?? ''} {baseLang?.name} (reference)
          </div>
          <div style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>{enValue}</div>
        </div>
      )}
    </div>
  );
}
