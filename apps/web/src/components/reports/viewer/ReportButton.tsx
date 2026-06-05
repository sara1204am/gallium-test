'use client';
import { useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { useReport } from '@/hooks/use-report';
import { DocusealSignatureModal } from '@/components/reports/docuseal/DocusealSignatureModal';
import type { ReportEngine, ReportOutput } from '@ga10/shared';

interface ReportButtonProps {
  templateId?: string;
  reportSlug?: string;
  params?: Record<string, unknown>;
  output?: ReportOutput;
  engine?: ReportEngine;
  label: string;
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
  onGenerated,
  onError,
}: ReportButtonProps) {
  const { generate, status, progress, downloadUrl, error, generatedReportId } = useReport({
    templateId,
    reportSlug,
    params,
    output,
    engine,
  });

  const [sigModal, setSigModal] = useState<{ open: boolean; signUrl?: string }>({ open: false });
  // Signature gate (mirror of GenerateReportDialog): decides whether the
  // done-handler (onGenerated / auto-open PDF) may fire. While a signature is
  // pending we show the modal instead of surfacing the unsigned PDF.
  //   'idle' → not checked yet · 'checking' → in flight · 'done' → no pending
  //   signature (handler may fire) · 'sign' → pending (modal shown, suppress)
  const [sigGate, setSigGate] = useState<'idle' | 'checking' | 'done' | 'sign'>('idle');

  // Reset the gate whenever a fresh generation starts.
  useEffect(() => {
    if (status === 'generating') setSigGate('idle');
  }, [status]);

  // One-shot signature check on completion — opens the DocuSeal modal when a
  // signature is pending; the modal then runs its own WS/polling refresh.
  useEffect(() => {
    if (status !== 'done' || !generatedReportId) return;
    let cancelled = false;
    setSigGate('checking');
    void (async () => {
      try {
        const res = await fetch(`/api/reports/signature/${generatedReportId}`);
        if (cancelled) return;
        const data = res.ok ? ((await res.json()) as { status: string; signUrl?: string }) : null;
        if (cancelled) return;
        if (data?.status === 'pending') {
          setSigModal({ open: true, signUrl: data.signUrl });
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

  // Fire the done-handler only once the signature gate clears it (no pending
  // signature). When signing is required the modal is shown instead.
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

  return (
    <>
      <Button
        label={isLoading ? `${label}${progressLabel}` : label}
        icon={isLoading ? 'pi pi-spin pi-spinner' : 'pi pi-file-pdf'}
        loading={isLoading}
        disabled={isLoading}
        onClick={() => void generate()}
      />
      {generatedReportId && (
        <DocusealSignatureModal
          generatedReportId={generatedReportId}
          initialSignUrl={sigModal.signUrl}
          visible={sigModal.open}
          onHide={() => setSigModal({ open: false })}
          onRetry={() => {
            setSigModal({ open: false });
            void generate();
          }}
        />
      )}
    </>
  );
}
