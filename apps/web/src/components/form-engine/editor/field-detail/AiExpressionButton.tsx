'use client';

// Form Engine — "Suggest with AI" button for an expression input (Phase 8a).
//
// Renders a small sparkles button; clicking it opens a popover with a
// natural-language prompt. On generate, it calls the generate-expression AI
// route and previews the returned expression + explanation + confidence; the
// user applies it with one click (the parent writes it to the field).

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { OverlayPanel } from 'primereact/overlaypanel';
import { InputTextarea } from 'primereact/inputtextarea';
import { Message } from 'primereact/message';
import { useAiGenerateExpression } from '../../hooks/useFormEngine';
import { aiErrorMessage } from '../ai-errors';
import type { AiFieldRef } from '@/lib/api/form-engine';

export interface AiExpressionButtonProps {
  expressionType: 'constraint' | 'relevant' | 'calculation';
  targetField: AiFieldRef;
  otherFields: AiFieldRef[];
  disabled?: boolean;
  onApply: (expression: string) => void;
}

export function AiExpressionButton({
  expressionType,
  targetField,
  otherFields,
  disabled,
  onApply,
}: AiExpressionButtonProps) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');
  const op = useRef<OverlayPanel>(null);
  const mut = useAiGenerateExpression();
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    expression: string;
    explanation: string;
    confidence: number;
  } | null>(null);

  const generate = () => {
    setError(null);
    setResult(null);
    mut.mutate(
      { description: prompt.trim(), expressionType, targetField, otherFields },
      {
        onSuccess: (res) => setResult(res),
        onError: (e) => setError(aiErrorMessage(e, tAi)),
      },
    );
  };

  return (
    <>
      <Button
        type="button"
        icon="pi pi-sparkles"
        size="small"
        text
        label={t('aiSuggest')}
        title={t('aiSuggest')}
        disabled={disabled}
        onClick={(e) => op.current?.toggle(e)}
      />
      <OverlayPanel ref={op} style={{ width: 'min(420px, 90vw)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label className="fe-ed-field-label">{tAi('expressionPromptLabel')}</label>
          <InputTextarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            autoResize
            placeholder={tAi('expressionPromptPlaceholder')}
            className="w-full"
            aria-label={tAi('expressionPromptLabel')}
          />
          {error && <Message severity="error" text={error} className="w-full" />}
          {result && (
            <div className="fe-ed-ai-expr-result">
              <code className="fe-mono">{result.expression}</code>
              <p className="fe-ed-preview-hint">{result.explanation}</p>
              <p className="fe-ed-ai-suggest-key">
                {t('suggestConfidence', { pct: Math.round(result.confidence * 100) })}
              </p>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button
              type="button"
              size="small"
              icon="pi pi-sparkles"
              label={tAi('generate')}
              loading={mut.isPending}
              disabled={mut.isPending || prompt.trim().length === 0}
              onClick={generate}
            />
            {result && (
              <Button
                type="button"
                size="small"
                icon="pi pi-check"
                label={tAi('apply')}
                onClick={() => {
                  onApply(result.expression);
                  op.current?.hide();
                  setPrompt('');
                  setResult(null);
                }}
              />
            )}
          </div>
        </div>
      </OverlayPanel>
    </>
  );
}
