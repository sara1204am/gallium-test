'use client';

// Form Engine — "Improve with AI" button for a field (Phase 8a).
//
// Opens a dialog where the author types an instruction (e.g. "make the label
// clearer", "add a max-length rule"). The improve-field AI route returns a
// natural-language message plus an optional one-click `patch` of field
// properties. Applying the patch merges it into the field (validators are
// deep-merged so a partial validator patch doesn't drop sibling rules).
//
// Gated by the `ai.form-builder-nl` capability — the button is hidden when off.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputText } from 'primereact/inputtext';
import { Message } from 'primereact/message';
import type { LeafField } from '@ga10/shared';
import type { AiFieldRef } from '@/lib/api/form-engine';
import { useAiImproveField, useFormEngineAiEnabled } from '../../hooks/useFormEngine';
import { aiErrorMessage } from '../ai-errors';

export interface ImproveFieldButtonProps {
  field: LeafField;
  otherFields: AiFieldRef[];
  languages: string[];
  disabled?: boolean;
  onApply: (next: LeafField) => void;
}

/** Merge an AI patch into a leaf field (validators deep-merged). */
function applyPatch(field: LeafField, patch: Record<string, unknown>): LeafField {
  const next = { ...field } as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'validators' && value && typeof value === 'object') {
      next.validators = { ...(field.validators ?? {}), ...(value as object) };
    } else {
      next[key] = value;
    }
  }
  return next as unknown as LeafField;
}

export function ImproveFieldButton({
  field,
  otherFields,
  languages,
  disabled,
  onApply,
}: ImproveFieldButtonProps) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');
  const aiEnabled = useFormEngineAiEnabled();
  const mut = useAiImproveField();
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    message: string;
    patch?: Record<string, unknown>;
  } | null>(null);

  if (!aiEnabled) return null;

  const send = () => {
    setError(null);
    setResult(null);
    mut.mutate(
      {
        field: {
          key: field.key,
          label: field.label || field.key,
          type: field.type,
          validators: field.validators as Record<string, unknown> | undefined,
          calculation: field.calculation,
        },
        formFields: otherFields,
        messages: [{ role: 'user', content: instruction.trim() }],
        languages,
      },
      {
        onSuccess: (res) => setResult(res),
        onError: (e) => setError(aiErrorMessage(e, tAi)),
      },
    );
  };

  const close = () => {
    setOpen(false);
    setInstruction('');
    setError(null);
    setResult(null);
  };

  return (
    <>
      <Button
        type="button"
        icon="pi pi-sparkles"
        size="small"
        outlined
        label={t('ai.improveField')}
        disabled={disabled}
        onClick={() => setOpen(true)}
      />
      <AppDialog
        visible={open}
        onHide={close}
        header={tAi('improveTitle')}
        style={{ width: 'min(520px, 92vw)' }}
        footer={
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button type="button" text label={tAi('cancel')} onClick={close} disabled={mut.isPending} />
            <Button
              type="button"
              icon="pi pi-sparkles"
              label={tAi('generate')}
              loading={mut.isPending}
              disabled={mut.isPending || instruction.trim().length === 0}
              onClick={send}
            />
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p className="fe-ed-preview-hint">{tAi('improveSubtitle')}</p>
          <InputText
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder={tAi('improvePlaceholder')}
            className="w-full"
            aria-label={tAi('improveTitle')}
            disabled={mut.isPending}
          />
          {error && <Message severity="error" text={error} className="w-full" />}
          {result && (
            <div className="fe-ed-ai-expr-result">
              <p>{result.message}</p>
              {result.patch && Object.keys(result.patch).length > 0 && (
                <Button
                  type="button"
                  size="small"
                  icon="pi pi-check"
                  label={tAi('applyPatch')}
                  onClick={() => {
                    onApply(applyPatch(field, result.patch ?? {}));
                    close();
                  }}
                />
              )}
            </div>
          )}
        </div>
      </AppDialog>
    </>
  );
}
