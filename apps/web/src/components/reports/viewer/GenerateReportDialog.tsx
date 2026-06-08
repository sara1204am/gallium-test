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
  requiresDocusealSignature?: boolean;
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
  const td = useTranslations('reports.docuseal');
  const [values, setValues] = useState<Record<string, string>>({});

  const { data: detail, isLoading } = useQuery({
    queryKey: ['report-template-detail', templateId],
    queryFn: () => fetchTemplateDetail(templateId),
    enabled: visible,
  });

  const datasources = (detail?.datasources ?? []).filter(
    (ds) => ds.type === 'internal' || ds.type === 'prisma-query' || ds.type === 'rest-api' || ds.type === 'static',
  );
  // Parameters to prompt for = the template's declared params UNION each
  // datasource's own `params` (deduped by name, datasource wins — same precedence
  // as the server's deriveTemplateParameters). This is resilient when a template's
  // `parameters` column is stale/empty but its datasource still declares params
  // (e.g. older reports), without affecting static sources (which declare none, so
  // the dialog stays param-free and shows the preview).
  const declaredParams: ParameterDef[] = (() => {
    const byName = new Map<string, ParameterDef>();
    for (const p of detail?.parameters ?? []) if (p?.name) byName.set(p.name, p);
    for (const ds of datasources) for (const p of ds.params ?? []) if (p?.name) byName.set(p.name, p);
    return [...byName.values()];
  })();
  // Prefer a queryable source (it's the one that consumes the runtime params);
  // fall back to a static source so its embedded rows preview instead of showing
  // the misleading "no data source to test" message.
  const datasource = datasources.find((ds) => ds.type !== 'static') ?? datasources[0];
  // Whether this template routes through the DocuSeal signature flow. The
  // authoritative signal is the template flag — the per-report signature row is
  // written by the worker and may not exist the instant the report turns 'done'.
  const requiresDocuseal = detail?.requiresDocusealSignature ?? false;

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
  // DocuSeal signature status of the just-generated document, surfaced as an
  // indicator once generation completes: 'none' (no digital signature) | 'pending'
  // | 'signed' | 'failed' | 'declined' | 'expired'. null while not yet known.
  const [sigStatus, setSigStatus] = useState<string | null>(null);

  // Reset the gate (and the indicator) whenever a fresh generation starts.
  useEffect(() => {
    if (status === 'generating') {
      setSigGate('idle');
      setSigStatus(null);
    }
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
        // For a DocuSeal-required template, a missing/none row means the worker
        // hasn't written it yet (timing) — treat it as 'pending' and let the
        // modal's WS/poll resolve the real state, instead of opening the PDF.
        const fetched = data?.status ?? 'none';
        const effective = requiresDocuseal && fetched === 'none' ? 'pending' : fetched;
        setSigStatus(effective);
        if (effective === 'pending') {
          setSigModal({ open: true, signUrl: data?.signUrl });
          setSigGate('sign');
        } else {
          setSigGate('open-pdf');
        }
      } catch {
        if (cancelled) return;
        // Network error on the check: don't surface the unsigned PDF for a
        // signature-required report — open the modal (it retries) instead.
        if (requiresDocuseal) {
          setSigStatus('pending');
          setSigModal({ open: true });
          setSigGate('sign');
        } else {
          setSigGate('open-pdf');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, generatedReportId, requiresDocuseal]);

  // Auto-open the PDF tab on completion — but only once the signature gate has
  // cleared it (no pending signature). When signing is required the modal is
  // shown instead, so the unsigned PDF is never surfaced. For an unsigned report
  // we also close this dialog right after opening the PDF (nothing left to do here).
  useEffect(() => {
    if (status === 'done' && downloadUrl && sigGate === 'open-pdf') {
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
      onHide();
    }
  }, [status, downloadUrl, sigGate, onHide]);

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

          {/* Digital-signature (DocuSeal) indicator for the generated document. */}
          {status === 'done' && sigStatus && (() => {
            const none = { color: '#6b7280', icon: 'pi pi-minus-circle', label: td('statusNone') };
            const map: Record<string, { color: string; icon: string; label: string }> = {
              none,
              pending:  { color: '#d97706', icon: 'pi pi-clock',        label: td('statusPending') },
              signed:   { color: '#16a34a', icon: 'pi pi-verified',     label: td('statusSigned') },
              failed:   { color: '#dc2626', icon: 'pi pi-times-circle', label: td('statusFailed') },
              declined: { color: '#dc2626', icon: 'pi pi-ban',          label: td('statusDeclined') },
              expired:  { color: '#dc2626', icon: 'pi pi-history',      label: td('statusExpired') },
            };
            const e = map[sigStatus] ?? none;
            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: e.color }}>
                <i className={e.icon} aria-hidden="true" />
                <span>{e.label}</span>
              </div>
            );
          })()}

          <div className="flex justify-end">
            <Button
              type="button"
              label={generating ? `${t('running')}${progress !== null ? ` ${progress}%` : ''}` : t('run')}
              icon={generating ? 'pi pi-spin pi-spinner' : 'pi pi-file-pdf'}
              loading={generating}
              // While a digital signature is pending ("Esperando tu firma…") — or the
              // post-generation signature check is still in flight — keep Generate
              // disabled so the user can't fire another generation until they open
              // the signing page (which closes this dialog).
              disabled={!ready || generating || sigGate === 'checking' || sigStatus === 'pending'}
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
          onStatusChange={(s) => setSigStatus(requiresDocuseal && s === 'none' ? 'pending' : s)}
          onOpenedForSigning={() => {
            // Clicking "Open to sign" dismisses BOTH the signature modal and the
            // parent generate dialog — the user signs in the new window and finds
            // the signed PDF later in the template Activity log.
            setSigModal({ open: false });
            onHide();
          }}
        />
      )}
    </Dialog>
  );
}
