'use client';

// Form Engine — Editor AI dialogs (spec §6.5). UI ONLY — Phase 8 wires the AI.
//
//   • GenerateFromPromptDialog: a textarea ("Describe the form you want to
//     build…") + Cancel / Generate. The Generate action is disabled with a
//     Phase-8 note — no fields are generated yet.
//   • SuggestFieldsDialog: a list of suggested common fields (label + mono key
//     + type + confidence %) each with a "+ Add" button. The list is empty
//     until Phase 8 produces suggestions; the empty + disabled states render.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputTextarea } from 'primereact/inputtextarea';

export interface GenerateFromPromptDialogProps {
  visible: boolean;
  onHide: () => void;
}

export function GenerateFromPromptDialog({
  visible,
  onHide,
}: GenerateFromPromptDialogProps) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');
  const [prompt, setPrompt] = useState('');

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={tAi('generateTitle')}
      className="fe-ed-ai-dialog"
      style={{ width: 'min(560px, 92vw)' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button type="button" label={tAi('cancel')} text onClick={onHide} />
          <Button
            type="button"
            icon="pi pi-sparkles"
            label={tAi('generate')}
            disabled
            // TODO(form-redesign Phase 8): AI — generate fields from prompt.
          />
        </div>
      }
    >
      <div className="fe-ed-ai-body">
        <p className="fe-ed-ai-disabled-note">
          <i className="pi pi-info-circle" aria-hidden />
          {t('aiPhase8Note')}
        </p>
        <InputTextarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={5}
          autoResize
          placeholder={tAi('generatePlaceholder')}
          className="w-full"
          aria-label={tAi('generateTitle')}
        />
      </div>
    </Dialog>
  );
}

/** A single suggested field (shape mirrors what Phase 8 will produce). */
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
}

export function SuggestFieldsDialog({
  visible,
  onHide,
  suggestions,
  onAdd,
}: SuggestFieldsDialogProps) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');

  return (
    <Dialog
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
        <p className="fe-ed-ai-disabled-note">
          <i className="pi pi-info-circle" aria-hidden />
          {t('aiPhase8Note')}
        </p>
        <p className="fe-ed-preview-hint">{tAi('suggestSubtitle')}</p>
        {suggestions.length === 0 ? (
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
    </Dialog>
  );
}
