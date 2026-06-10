'use client';

// Form Engine — Editor AI dialogs (spec §6.5). Wired in Phase 8a.
//
//   • GenerateFromPromptDialog: a textarea ("Describe the form you want to
//     build…") + Cancel / Generate. Generate calls the AI, then appends the
//     returned fields to the schema (handled by the parent's onGenerate).
//   • SuggestFieldsDialog: a list of AI-suggested common fields (label + mono
//     key + type + confidence %) each with a "+ Add" button. The parent drives
//     loading/error/empty states and the add action.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { InputTextarea } from 'primereact/inputtextarea';
import { Message } from 'primereact/message';

export interface GenerateFromPromptDialogProps {
  visible: boolean;
  onHide: () => void;
  /** Run the AI generation for the given description. */
  onGenerate: (description: string) => void;
  /** True while the generation request is in flight. */
  loading: boolean;
  /** Localised error message to surface, or null. */
  error: string | null;
}

export function GenerateFromPromptDialog({
  visible,
  onHide,
  onGenerate,
  loading,
  error,
}: GenerateFromPromptDialogProps) {
  const tAi = useTranslations('formEngine.editor.ai');
  const [prompt, setPrompt] = useState('');

  return (
    <AppDialog
      visible={visible}
      onHide={onHide}
      header={tAi('generateTitle')}
      className="fe-ed-ai-dialog"
      style={{ width: 'min(560px, 92vw)' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button type="button" label={tAi('cancel')} text onClick={onHide} disabled={loading} />
          <Button
            type="button"
            icon="pi pi-sparkles"
            label={tAi('generate')}
            loading={loading}
            disabled={loading || prompt.trim().length === 0}
            onClick={() => onGenerate(prompt.trim())}
          />
        </div>
      }
    >
      <div className="fe-ed-ai-body">
        {error && <Message severity="error" text={error} className="w-full" />}
        <InputTextarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={5}
          autoResize
          placeholder={tAi('generatePlaceholder')}
          className="w-full"
          aria-label={tAi('generateTitle')}
          disabled={loading}
        />
      </div>
    </AppDialog>
  );
}

/** A single suggested field. */
export interface FieldSuggestion {
  key: string;
  label: string;
  type: string;
  confidence: number;
}

export interface SuggestFieldsDialogProps {
  visible: boolean;
  onHide: () => void;
  suggestions: FieldSuggestion[];
  onAdd: (suggestion: FieldSuggestion) => void;
  /** True while suggestions are being fetched. */
  loading: boolean;
  /** Localised error message to surface, or null. */
  error: string | null;
}

export function SuggestFieldsDialog({
  visible,
  onHide,
  suggestions,
  onAdd,
  loading,
  error,
}: SuggestFieldsDialogProps) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');

  return (
    <AppDialog
      visible={visible}
      onHide={onHide}
      header={tAi('suggestTitle')}
      className="fe-ed-ai-dialog"
      style={{ width: 'min(560px, 92vw)' }}
      footer={
        <Button type="button" label={tAi('close')} text onClick={onHide} />
      }
    >
      <div className="fe-ed-ai-body">
        <p className="fe-ed-preview-hint">{tAi('suggestSubtitle')}</p>
        {error && <Message severity="error" text={error} className="w-full" />}
        {loading ? (
          <div className="fe-ed-empty">
            <i className="pi pi-spinner pi-spin" aria-hidden />
            <span className="fe-ed-empty-text">{tAi('loading')}</span>
          </div>
        ) : suggestions.length === 0 ? (
          <div className="fe-ed-empty">
            <i className="pi pi-lightbulb" aria-hidden />
            <span className="fe-ed-empty-text">{tAi('suggestEmpty')}</span>
          </div>
        ) : (
          suggestions.map((s) => (
            <div className="fe-ed-ai-suggest-item" key={s.key}>
              <div className="fe-ed-ai-suggest-main">
                <div>{s.label}</div>
                <div className="fe-ed-ai-suggest-key">
                  {s.key} · {s.type} ·{' '}
                  {t('suggestConfidence', { pct: Math.round(s.confidence * 100) })}
                </div>
              </div>
              <Button
                type="button"
                icon="pi pi-plus"
                size="small"
                label={t('addSuggestion')}
                onClick={() => onAdd(s)}
              />
            </div>
          ))
        )}
      </div>
    </AppDialog>
  );
}
