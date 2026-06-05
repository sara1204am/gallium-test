'use client';
import { useCallback, useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { Datasource, ParameterDef } from '@ga10/shared';
import { ParamsStep } from '@/components/reports/subscription/ParamsStep';
import { allParamsValid } from '@/components/reports/subscription/param-controls';
import { useReport } from '@/hooks/use-report';
import { DocusealSignatureModal } from '@/components/reports/docuseal/DocusealSignatureModal';

interface TemplateDetail {
  id: string;
  name: string;
  datasources?: Datasource[];
  parameters?: ParameterDef[];
}

async function fetchTemplateDetail(id: string): Promise<TemplateDetail | null> {
  const res = await fetch(`/api/reports/templates/${id}`);
  if (!res.ok) return null;
  return res.json() as Promise<TemplateDetail>;
}

interface Props {
  templateId: string;
  templateName: string;
  visible: boolean;
  onHide: () => void;
}

// On-demand generation with a parameter prompt (same ParamsStep the subscription
// wizard uses): pick the runtime params (office/state/…), generate, open the PDF.
// Works for the user's own drafts too, so a just-imported "<name> (copy)" can be
// generated without first publishing or touching the designer.
export function GenerateReportDialog({ templateId, templateName, visible, onHide }: Props) {
  const t = useTranslations('reports.generate');
  const [values, setValues] = useState<Record<string, string>>({});

  const { data: detail, isLoading } = useQuery({
    queryKey: ['report-template-detail', templateId],
    queryFn: () => fetchTemplateDetail(templateId),
    enabled: visible,
  });

  const datasources = (detail?.datasources ?? []).filter(
    (ds) => ds.type === 'internal' || ds.type === 'prisma-query' || ds.type === 'rest-api',
  );
  const declaredParams: ParameterDef[] = detail?.parameters ?? [];
  const datasource = datasources[0];

  // Match the generate route's ParamsMap shape (keyed by datasource id); the
  // resolver also accepts a flat map for templates without a declared datasource.
  const params = datasource ? { [datasource.id]: values } : values;
  const { generate, status, progress, downloadUrl, error, generatedReportId } = useReport({ templateId, params });

  const ready = allParamsValid(declaredParams, values);
  const generating = status === 'generating';

  const [sigModal, setSigModal] = useState<{ open: boolean; signUrl?: string }>({ open: false });
  // Tracks the one-shot signature check after a generation completes:
  //   'idle'     → not checked yet (a new generation resets this)
  //   'checking' → signature status request in flight
  //   'open-pdf' → no pending signature → safe to auto-open the unsigned PDF
  //   'sign'     → signature pending → modal shown, do NOT auto-open the PDF
  const [sigGate, setSigGate] = useState<'idle' | 'checking' | 'open-pdf' | 'sign'>('idle');

  // Reset the gate whenever a fresh generation starts.
  useEffect(() => {
    if (status === 'generating') setSigGate('idle');
  }, [status]);

  // When a finished report has a pending external signature, surface the DocuSeal
  // modal (mirror of ReportViewer). We query signature status once on completion;
  // the modal then takes over with its own WS/polling refresh loop. The gate
  // decides whether the auto-open-PDF effect below is allowed to fire, so we
  // never show the unsigned PDF AND the modal at the same time.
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
          setSigGate('open-pdf');
        }
      } catch {
        if (!cancelled) setSigGate('open-pdf');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, generatedReportId]);

  // Auto-open the PDF tab on completion — but only once the signature gate has
  // cleared it (no pending signature). When signing is required the modal is
  // shown instead, so the unsigned PDF is never surfaced.
  useEffect(() => {
    if (status === 'done' && downloadUrl && sigGate === 'open-pdf') {
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    }
  }, [status, downloadUrl, sigGate]);

  const setValue = useCallback((name: string, value: string) => {
    setValues((prev) => ({ ...prev, [name]: value }));
  }, []);

  const noop = useCallback(() => {}, []);

  return (
    <Dialog
      header={`${t('title')}: ${templateName}`}
      visible={visible}
      onHide={onHide}
      style={{ width: 540, maxWidth: '95vw' }}
      modal
    >
      {isLoading ? (
        <p className="text-sm text-gray-500"><i className="pi pi-spin pi-spinner mr-2" />{t('loading')}</p>
      ) : (
        <div className="space-y-4">
          <ParamsStep
            datasource={datasource}
            params={declaredParams}
            values={values}
            onChange={setValue}
            onValidChange={noop}
          />

          {error && <p className="text-sm text-red-600">{t('failed')}: {error}</p>}
          {status === 'done' && downloadUrl && (
            <a href={downloadUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 underline">
              {t('open')}
            </a>
          )}

          <div className="flex justify-end">
            <Button
              type="button"
              label={generating ? `${t('running')}${progress !== null ? ` ${progress}%` : ''}` : t('run')}
              icon={generating ? 'pi pi-spin pi-spinner' : 'pi pi-file-pdf'}
              loading={generating}
              disabled={!ready || generating}
              onClick={() => void generate()}
            />
          </div>
        </div>
      )}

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
    </Dialog>
  );
}
