'use client';
import { type ChangeEvent, useRef, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import type { CanvasState } from '@ga10/shared';
import { useDocumentImport, type ApplyMode } from './useDocumentImport';
import { DocumentImportReviewPanel } from './DocumentImportReviewPanel';
import { AttachmentChip } from './AttachmentChip';
import { ImportErrorBanner } from './ImportErrorBanner';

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
  const dt = useTranslations('reports.docImport');
  const locale = useLocale();
  const [command, setCommand] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'none' | 'error'; text: string } | null>(null);

  const di = useDocumentImport();
  const fileRef = useRef<HTMLInputElement>(null);
  // The picked file is kept so the chip can show its name/size and so a failed
  // import can be retried with the same file.
  const [attached, setAttached] = useState<File | null>(null);

  function clearImport() {
    di.reset();
    setAttached(null);
  }

  function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      setAttached(file);
      void di.analyze(file, command.trim() || undefined);
    }
  }

  async function onGenerate(mode: ApplyMode) {
    const res = await di.generate(mode);
    if (!res) return;
    if (mode === 'create' && res.templateId) {
      window.location.assign(`/reports/designer/${res.templateId}`);
      return;
    }
    onApply(res.canvasState);
    clearImport();
    setCommand('');
  }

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
    <>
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
        {/* DOCX import is temporarily off (host-local worker has no LibreOffice);
            image + PDF only. The route rejects DOCX with 415 docx_unsupported. */}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" style={{ display: 'none' }} onChange={onPickFile} />
        <Button
          icon="pi pi-paperclip"
          size="small"
          text
          aria-label={dt('attach')}
          disabled={loading || di.status === 'analyzing' || di.status === 'converting' || di.status === 'generating' || di.status === 'refining'}
          onClick={() => fileRef.current?.click()}
        />
        <Button
          label={t('send')}
          icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-send'}
          size="small"
          disabled={loading || !command.trim()}
          onClick={() => void run()}
        />
      </div>
      {attached && di.status !== 'idle' && di.status !== 'error' && (
        <AttachmentChip
          fileName={attached.name}
          fileSize={attached.size}
          status={di.status}
          onRemove={clearImport}
        />
      )}
      {di.status === 'error' && (
        <ImportErrorBanner
          errorCode={di.errorCode}
          errorDetail={di.errorDetail}
          onRetry={attached ? () => void di.analyze(attached, command.trim() || undefined) : undefined}
          onDismiss={clearImport}
        />
      )}
      {/* Review UI as a modal so it overlays the whole designer (including the
          floating bug-report button) instead of fighting it for space inline. */}
      <Dialog
        visible={di.status === 'review' || di.status === 'generating' || di.status === 'refining'}
        onHide={() => { if (di.status !== 'generating' && di.status !== 'refining') clearImport(); }}
        showHeader={false}
        modal
        dismissableMask={false}
        contentStyle={{ padding: 0, borderRadius: 8, overflow: 'hidden' }}
        style={{ width: 'min(760px, 94vw)' }}
      >
        {di.spec && (
          <DocumentImportReviewPanel
            spec={di.spec}
            busy={di.status === 'generating' || di.status === 'refining'}
            onDeleteBlock={di.deleteBlock}
            onSetBlockType={di.setBlockType}
            onGenerate={(mode) => void onGenerate(mode)}
            onCancel={clearImport}
            onRefine={(instruction) => void di.refine(instruction)}
            refining={di.status === 'refining'}
            previewImage={di.previewImage}
            previewMimeType={di.previewMimeType}
            onSetBlockBbox={di.setBlockBbox}
            onSetBlockBinding={di.setBlockBinding}
          />
        )}
      </Dialog>
    </>
  );
}
