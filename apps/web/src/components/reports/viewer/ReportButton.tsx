'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { useReport } from '@/hooks/use-report';
import { InlineSignPanel } from '@/components/reports/signature/InlineSignPanel';
import type { ReportEngine, ReportOutput, SignatureArea } from '@ga10/shared';

interface ReportButtonProps {
  templateId?: string;
  reportSlug?: string;
  params?: Record<string, unknown>;
  output?: ReportOutput;
  engine?: ReportEngine;
  label: string;
  signerName?: string;
  onGenerated?: (downloadUrl: string) => void;
  onError?: (message: string) => void;
}

export function ReportButton({
  templateId,
  reportSlug,
  params,
  output = 'pdf',
  engine = 'auto',
  label,
  signerName,
  onGenerated,
  onError,
}: ReportButtonProps) {
  const ts = useTranslations('reports.signature');
  const { generate, status, progress, downloadUrl, error, generatedReportId } = useReport({
    templateId,
    reportSlug,
    params,
    output,
    engine,
  });

  const [signOpen, setSignOpen] = useState(false);
  // The resolved signature field area, prefetched here so the inline panel can
  // open straight into the signing UI (no "loading document" step).
  const [signArea, setSignArea] = useState<SignatureArea | null>(null);
  // Signature gate: decides whether the done-handler (onGenerated / auto-open
  // PDF) may fire. A report needs an interactive signature when its status has a
  // resolved field `area` and is not yet `signed` — there is no ReportSignature
  // row until the native sign endpoint creates one, so we key off area/signed.
  //   'idle' → not checked yet · 'checking' → in flight · 'done' → no signature
  //   needed (handler may fire) · 'sign' → needs signing (inline panel shown)
  const [sigGate, setSigGate] = useState<'idle' | 'checking' | 'done' | 'sign'>('idle');

  // Reset the gate whenever a fresh generation starts.
  useEffect(() => {
    if (status === 'generating') {
      setSigGate('idle');
      setSignOpen(false);
    }
  }, [status]);

  // One-shot signature check on completion — opens the inline panel when the
  // report has an unsigned signature field; otherwise clears the gate so the
  // done-handler fires.
  useEffect(() => {
    if (status !== 'done' || !generatedReportId) return;
    let cancelled = false;
    setSigGate('checking');
    void (async () => {
      try {
        const res = await fetch(`/api/reports/signature/${generatedReportId}`);
        if (cancelled) return;
        const data = res.ok
          ? ((await res.json()) as { area: SignatureArea | null; signed?: boolean })
          : null;
        if (cancelled) return;
        if (data?.area != null && data.signed !== true) {
          setSignArea(data.area);
          setSignOpen(true);
          setSigGate('sign');
        } else {
          setSigGate('done');
        }
      } catch {
        if (!cancelled) setSigGate('done');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, generatedReportId]);

  // Fire the done-handler only once the signature gate clears it (no signature
  // required). When signing is required the inline panel is shown instead.
  useEffect(() => {
    if (status === 'done' && downloadUrl && sigGate === 'done') {
      if (onGenerated) {
        onGenerated(downloadUrl);
      } else {
        window.open(downloadUrl, '_blank', 'noopener,noreferrer');
      }
    }
  }, [status, downloadUrl, sigGate, onGenerated]);

  useEffect(() => {
    if (status === 'error' && error) {
      onError?.(error);
    }
  }, [status, error, onError]);

  const isLoading = status === 'generating';
  const progressLabel = progress !== null ? ` ${progress}%` : '';
  // After generation, while we check for / open the signature panel, keep the
  // button in a loading state with a "preparing signature" label so the gap
  // before the sign window appears has clear feedback.
  const preparing = status === 'done' && (sigGate === 'checking' || sigGate === 'sign');

  return (
    <>
      <Button
        label={isLoading ? `${label}${progressLabel}` : preparing ? ts('preparing') : label}
        icon={isLoading || preparing ? 'pi pi-spin pi-spinner' : 'pi pi-file-pdf'}
        loading={isLoading || preparing}
        disabled={isLoading || preparing}
        onClick={() => void generate()}
      />
      {generatedReportId && (
        <Dialog
          visible={signOpen}
          onHide={() => setSignOpen(false)}
          showHeader={false}
          modal
          draggable={false}
          dismissableMask
          contentStyle={{ padding: 16 }}
          style={{ width: 'auto', maxWidth: '96vw' }}
        >
          <InlineSignPanel
            generatedReportId={generatedReportId}
            signerName={signerName}
            initialArea={signArea}
            onSigned={(signedUrl) => {
              setSignOpen(false);
              if (onGenerated) {
                onGenerated(signedUrl);
              } else {
                window.open(signedUrl, '_blank', 'noopener,noreferrer');
              }
            }}
            onClose={() => setSignOpen(false)}
          />
        </Dialog>
      )}
    </>
  );
}
