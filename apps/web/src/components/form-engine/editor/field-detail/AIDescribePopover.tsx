'use client';

// Form Engine — inline "describe in plain language → AI suggests value"
// popover (prototype `AIDescribePopover` from atoms.jsx).
//
// Anchors to a button (passed via `target`), renders a small overlay with:
//   • title + close
//   • optional `helpItems` bullet list (what the AI does for this surface)
//   • freeform textarea for the user's instruction
//   • optional `examples` chips that prefill the textarea
//   • Cancel + a gradient "CTA" button that calls `onApply(prompt)`
//
// AI-disabled UX: when `aiEnabled` is false, the trigger keeps rendering (so
// the surface looks intentional) but pressing it routes through
// `onAiDisabled` instead of opening the overlay — the editor surfaces a Toast.
//
// `onApply` is async-friendly: parents that wrap an AI mutation can pass
// `loading` so the CTA shows a spinner without us owning the React Query
// state.

import { useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputTextarea } from 'primereact/inputtextarea';
import { OverlayPanel } from 'primereact/overlaypanel';
import { Message } from 'primereact/message';

export interface AIDescribePopoverProps {
  /** Title shown at the top of the overlay. */
  title: string;
  /** Bullet list shown inside the warm card above the textarea. */
  helpItems?: string[];
  /** Example prompts shown as chips below the textarea. */
  examples?: string[];
  /** Textarea placeholder. */
  placeholder?: string;
  /** Primary CTA label (e.g. "Suggest expression"). Defaults to "Suggest". */
  ctaLabel?: string;
  /**
   * When false, clicking the trigger calls `onAiDisabled` (and onAiDisabled
   * only). The overlay never opens.
   */
  aiEnabled: boolean;
  /** Toast handler for the AI-disabled path. */
  onAiDisabled?: () => void;
  /** Disable the trigger entirely (read-only mode). */
  disabled?: boolean;
  /** Called with the user's prompt when they press the CTA. */
  onApply: (prompt: string) => void;
  /** Show a spinner on the CTA (parent owns the mutation lifecycle). */
  loading?: boolean;
  /** Optional error to render above the buttons (e.g. AI mutation failed). */
  error?: string | null;
  /**
   * The trigger button (an `<AIBtn>` equivalent). Cloning lets us register
   * the click handler without forcing a specific render shape; the icon /
   * label is owned by the caller.
   */
  trigger: ReactNode;
}

export function AIDescribePopover({
  title,
  helpItems = [],
  examples = [],
  placeholder,
  ctaLabel,
  aiEnabled,
  onAiDisabled,
  disabled,
  onApply,
  loading,
  error,
  trigger,
}: AIDescribePopoverProps) {
  const t = useTranslations('formEngine.editor.ai');
  const op = useRef<OverlayPanel>(null);
  const [prompt, setPrompt] = useState('');

  const triggerRef = useRef<HTMLSpanElement>(null);

  const handleTriggerClick = (e: React.MouseEvent) => {
    if (disabled) return;
    if (!aiEnabled) {
      onAiDisabled?.();
      return;
    }
    op.current?.toggle(e);
  };

  const fire = () => {
    onApply(prompt);
    // Parent decides when to hide; for the common synchronous case we close
    // on next tick so the spinner has a moment to flash.
    if (!loading) {
      op.current?.hide();
      setPrompt('');
    }
  };

  return (
    <>
      <span
        ref={triggerRef}
        onClick={handleTriggerClick}
        // Stop the click from bubbling up to row-level handlers (e.g. selecting
        // a sibling field by clicking near the AI button).
        onMouseDown={(e) => e.stopPropagation()}
        style={{ display: 'inline-flex' }}
      >
        {trigger}
      </span>

      <OverlayPanel
        ref={op}
        style={{ width: 'min(360px, 90vw)' }}
        className="fe-ed-ai-popover"
      >
        <div className="fe-ed-ai-popover-head">
          <i className="pi pi-sparkles" aria-hidden />
          <span className="fe-ed-ai-popover-title">{title}</span>
        </div>

        {helpItems.length > 0 && (
          <ul className="fe-ed-ai-popover-help" aria-label={t('helpListLabel')}>
            {helpItems.map((h, i) => (
              <li key={i}>
                <i className="pi pi-check" aria-hidden />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        )}

        <InputTextarea
          autoFocus
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          autoResize
          placeholder={placeholder}
          className="w-full fe-ed-ai-popover-textarea"
          aria-label={title}
        />

        {examples.length > 0 && (
          <div className="fe-ed-ai-popover-examples">
            <span className="fe-ed-ai-popover-examples-caption">
              {t('examplesLabel')}
            </span>
            <div className="fe-ed-ai-popover-examples-list">
              {examples.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  className="fe-ed-ai-popover-example"
                  onClick={() => setPrompt(ex)}
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <Message
            severity="error"
            text={error}
            className="w-full fe-ed-ai-popover-error"
          />
        )}

        <div className="fe-ed-ai-popover-actions">
          <Button
            type="button"
            text
            size="small"
            label={t('cancel')}
            onClick={() => op.current?.hide()}
            disabled={loading}
          />
          <Button
            type="button"
            size="small"
            icon="pi pi-sparkles"
            label={ctaLabel ?? t('suggest')}
            loading={loading}
            disabled={loading || prompt.trim().length === 0}
            onClick={fire}
          />
        </div>
      </OverlayPanel>
    </>
  );
}
