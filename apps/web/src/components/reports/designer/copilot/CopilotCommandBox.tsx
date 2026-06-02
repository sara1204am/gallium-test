'use client';
import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { Button } from 'primereact/button';
import type { CanvasState } from '@ga10/shared';

interface Props {
  canvasState: CanvasState;
  /** Apply the copilot's resulting canvas (dispatches REPLACE_CANVAS). */
  onApply: (canvas: CanvasState) => void;
}

interface CopilotResponse {
  canvasState: CanvasState;
  applied: number;
  skipped: Array<{ op: string; id?: string; reason: string }>;
}

// Natural-language canvas copilot: the user types a command, the endpoint returns
// edit operations applied over the CURRENT canvas (untouched elements preserved),
// and we swap the result in via REPLACE_CANVAS (which is undoable).
export function CopilotCommandBox({ canvasState, onApply }: Props) {
  const t = useTranslations('reports.copilot');
  const locale = useLocale();
  const [command, setCommand] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'none' | 'error'; text: string } | null>(null);

  async function run() {
    const cmd = command.trim();
    if (!cmd || loading) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/reports/designer/copilot', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: cmd, canvasState, language: locale }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { code?: string } };
        throw new Error(body.error?.code ?? `error_${res.status}`);
      }
      const data = await res.json() as CopilotResponse;
      if (data.applied > 0) {
        onApply(data.canvasState);
        const skippedNote = data.skipped.length ? ` · ${t('skipped', { count: data.skipped.length })}` : '';
        setFeedback({ kind: 'ok', text: t('applied', { count: data.applied }) + skippedNote });
        setCommand('');
      } else {
        // applied 0 — usually the AI targeted elements that don't exist; surface
        // the skipped count so it's clear it wasn't a silent no-op.
        const skippedNote = data.skipped.length ? ` · ${t('skipped', { count: data.skipped.length })}` : '';
        setFeedback({ kind: 'none', text: t('nothingChanged') + skippedNote });
      }
    } catch {
      setFeedback({ kind: 'error', text: t('error') });
    } finally {
      setLoading(false);
    }
  }

  const feedbackColor =
    feedback?.kind === 'error' ? 'var(--color-danger, #ef4444)' :
    feedback?.kind === 'none' ? 'var(--color-text-secondary)' : 'var(--color-success, #16a34a)';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)', flexShrink: 0 }}>
      <i className="pi pi-sparkles" style={{ color: 'var(--color-primary)', fontSize: 14 }} />
      <input
        type="text"
        value={command}
        onChange={(e) => setCommand(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') void run(); }}
        placeholder={t('placeholder')}
        disabled={loading}
        style={{ flex: 1, height: 30, fontSize: 13, padding: '0 10px', border: '1px solid var(--color-border)', borderRadius: 6, background: 'var(--color-bg)' }}
      />
      {feedback && <span style={{ fontSize: 11, color: feedbackColor, whiteSpace: 'nowrap' }}>{feedback.text}</span>}
      <Button
        label={t('send')}
        icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-send'}
        size="small"
        disabled={loading || !command.trim()}
        onClick={() => void run()}
      />
    </div>
  );
}
