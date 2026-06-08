'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import type { ReportSignaturePayload } from '@ga10/shared';

interface SignatureState {
  status: 'pending' | 'signed' | 'failed' | 'declined' | 'expired' | 'none';
  signUrl?: string;
  signedDownloadUrl?: string;
  auditDownloadUrl?: string;
  error?: string;
}

interface DocusealSignatureModalProps {
  generatedReportId: string;
  initialSignUrl?: string;
  visible: boolean;
  onHide: () => void;
  onRetry?: () => void;
  // Fired whenever the live signature status changes (so a parent can mirror it,
  // e.g. an indicator in the generation dialog).
  onStatusChange?: (status: SignatureState['status']) => void;
  // Fired right after the signing window is opened (the "Open to sign" button).
  // Lets a parent dismiss the modal stack — the signed PDF is then recovered via
  // the template Activity log (pull-reconcile), not this modal.
  onOpenedForSigning?: () => void;
}

const POLL_INTERVAL_MS = 5000;

export function DocusealSignatureModal({
  generatedReportId,
  initialSignUrl,
  visible,
  onHide,
  onRetry,
  onStatusChange,
  onOpenedForSigning,
}: DocusealSignatureModalProps) {
  const t = useTranslations('reports.docuseal');
  const [state, setState] = useState<SignatureState>({ status: 'pending', signUrl: initialSignUrl });
  const wsRef = useRef<WebSocket | null>(null);

  // Notify the parent on each real status transition (ref-guarded to avoid loops
  // when the parent passes a fresh callback identity every render).
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  const prevStatusRef = useRef<SignatureState['status'] | null>(null);
  useEffect(() => {
    if (prevStatusRef.current !== state.status) {
      prevStatusRef.current = state.status;
      onStatusChangeRef.current?.(state.status);
    }
  }, [state.status]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/reports/signature/${generatedReportId}`);
      if (!res.ok) return;
      const data = (await res.json()) as SignatureState;
      setState((prev) => ({ ...prev, ...data }));
    } catch {
      // ignore — WS or the next poll will catch up
    }
  }, [generatedReportId]);

  useEffect(() => {
    if (!visible) return;
    void refresh();
    const id = setInterval(() => {
      setState((prev) => {
        if (prev.status !== 'pending' && prev.status !== 'none') return prev;
        void refresh();
        return prev;
      });
    }, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [visible, refresh]);

  useEffect(() => {
    if (!visible) return;
    // Match the pattern used by useWebSocket / useNotificationSocket:
    // NEXT_PUBLIC_WS_URL is the full WS URL (e.g. ws://host/ws or wss://host/ws).
    // Auth is cookie-based — no token query param needed.
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL;
    if (!wsUrl || typeof window === 'undefined') return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      return;
    }
    wsRef.current = ws;
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string) as { event: string; payload: unknown };
        if (msg.event !== 'report:signature') return;
        const p = msg.payload as ReportSignaturePayload;
        if (p.generatedReportId !== generatedReportId) return;
        setState((prev) => ({ ...prev, status: p.status, signUrl: p.signUrl ?? prev.signUrl, error: p.error }));
        if (p.status === 'signed') void refresh();
      } catch {
        // ignore malformed frames
      }
    };
    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [visible, generatedReportId, refresh]);

  const isPending = state.status === 'pending' || state.status === 'none';
  const isError = state.status === 'failed' || state.status === 'declined' || state.status === 'expired';

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
      {state.status === 'signed' && state.signedDownloadUrl && (
        <Button label={t('downloadSigned')} icon="pi pi-download" onClick={() => window.open(state.signedDownloadUrl, '_blank')} />
      )}
      {state.status === 'signed' && state.auditDownloadUrl && (
        <Button label={t('downloadAudit')} icon="pi pi-file" text onClick={() => window.open(state.auditDownloadUrl, '_blank')} />
      )}
      {isError && onRetry && <Button label={t('retry')} icon="pi pi-refresh" onClick={onRetry} />}
      <Button label={t('close')} text onClick={onHide} />
    </div>
  );

  return (
    <Dialog
      header={t('modalTitle')}
      visible={visible}
      onHide={onHide}
      style={{ width: 720, maxWidth: '96vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      {isPending && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center', padding: '8px 0' }}>
          <p style={{ margin: 0, color: '#475569', fontSize: 13, textAlign: 'center' }}>{t('instructions')}</p>
          {state.signUrl ? (
            // DocuSeal's hosted signing page refuses to be embedded in an iframe
            // (X-Frame-Options / CSP frame-ancestors) unless the account is on a
            // paid plan with the embedding domain whitelisted. So we open the
            // signing URL in a new window instead — same approach as the zn45
            // reference. Status still updates live via WS + polling above.
            <Button
              label={t('openInTab')}
              icon="pi pi-external-link"
              onClick={() => {
                if (!state.signUrl) return;
                window.open(state.signUrl, '_blank', 'noopener,noreferrer,width=1360,height=768');
                // Dismiss the modal stack — the signer continues in the new window;
                // the signed PDF surfaces later in the template Activity log.
                onOpenedForSigning?.();
              }}
            />
          ) : (
            <p style={{ margin: 0 }}>{t('statusPending')}</p>
          )}
        </div>
      )}
      {state.status === 'signed' && (
        <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#16a34a', fontSize: 14, margin: 0 }}>
          <i className="pi pi-check-circle" /> {t('statusSigned')}
        </p>
      )}
      {isError && (
        <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#dc2626', fontSize: 14, margin: 0 }}>
          <i className="pi pi-exclamation-triangle" />
          {state.status === 'failed' && t('statusFailed')}
          {state.status === 'declined' && t('statusDeclined')}
          {state.status === 'expired' && t('statusExpired')}
        </p>
      )}
    </Dialog>
  );
}
