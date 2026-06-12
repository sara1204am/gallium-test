'use client';
import { useCallback, useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { Datasource, ParameterDef, SignatureArea } from '@ga10/shared';
import { ParamsStep } from '@/components/reports/subscription/ParamsStep';
import { allParamsValid } from '@/components/reports/subscription/param-controls';
import { useReport } from '@/hooks/use-report';
import { InlineSignPanel } from '@/components/reports/signature/InlineSignPanel';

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
  const ts = useTranslations('reports.signature');
  const [values, setValues] = useState<Record<string, string>>({});

  const { data: detail, isLoading } = useQuery({
    queryKey: ['report-template-detail', templateId],
    queryFn: () => fetchTemplateDetail(templateId),
    enabled: visible,
    // The template's params/datasources rarely change mid-session — keep the
    // detail fresh for a minute so reopening the dialog doesn't refetch.
    staleTime: 60_000,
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

  // Match the generate route's ParamsMap shape (keyed by datasource id); the
  // resolver also accepts a flat map for templates without a declared datasource.
  const params = datasource ? { [datasource.id]: values } : values;
  const { generate, status, progress, downloadUrl, error, generatedReportId } = useReport({ templateId, params });

  const ready = allParamsValid(declaredParams, values);
  const generating = status === 'generating';

  const [signOpen, setSignOpen] = useState(false);
  // Prefetched signature field area so the inline panel opens straight into the
  // signing UI (no "loading document" step).
  const [signArea, setSignArea] = useState<SignatureArea | null>(null);
  // One-shot signature gate after a generation completes:
  //   'idle'     → not checked yet (a new generation resets this)
  //   'checking' → signature status request in flight
  //   'open-pdf' → no signature needed → safe to auto-open the PDF
  //   'sign'     → unsigned signature field present → inline panel shown, do NOT
  //                auto-open the PDF
  const [sigGate, setSigGate] = useState<'idle' | 'checking' | 'open-pdf' | 'sign'>('idle');

  // Reset the gate whenever a fresh generation starts.
  useEffect(() => {
    if (status === 'generating') {
      setSigGate('idle');
      setSignOpen(false);
    }
  }, [status]);

  // On completion, check whether the report has an unsigned signature field. If so
  // open the inline (native) signing panel; otherwise clear the gate so the
  // auto-open-PDF effect below fires. There is no ReportSignature row until the
  // native sign endpoint creates one, so we key off the resolved `area`/`signed`.
  useEffect(() => {
    if (status !== 'done' || !generatedReportId) return;
    let cancelled = false;
    setSigGate('checking');
    void (async () => {
      try {
        const res = await fetch(`/api/reports/signature/${generatedReportId}`);
        if (cancelled) return;
        const data = res.ok ? ((await res.json()) as { area: SignatureArea | null; signed?: boolean }) : null;
        if (cancelled) return;
        if (data?.area != null && data.signed !== true) {
          setSignArea(data.area);
          setSignOpen(true);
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
  // cleared it (no signature required). When signing is required the inline panel
  // is shown instead, so the unsigned PDF is never surfaced. For an unsigned report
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
        <p className="text-sm text-[var(--color-muted)]"><i className="pi pi-spin pi-spinner mr-2" />{t('loading')}</p>
      ) : (
        <div className="space-y-4">
          <ParamsStep
            datasource={datasource}
            params={declaredParams}
            values={values}
            onChange={setValue}
            onValidChange={noop}
          />

          {error && <p className="text-sm text-[var(--color-danger)]">{t('failed')}: {error}</p>}
          {/* While we check for / open the signature panel, show a clear loading
              hint instead of the open-report link (which would imply it's done). */}
          {status === 'done' && (sigGate === 'checking' || sigGate === 'sign') && (
            <p className="flex items-center gap-2 text-sm text-[var(--color-muted)]">
              <i className="pi pi-spin pi-spinner" />
              {ts('preparing')}
            </p>
          )}
          {status === 'done' && downloadUrl && sigGate === 'open-pdf' && (
            <a href={downloadUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-[var(--color-primary)] underline">
              {t('open')}
            </a>
          )}

          <div className="flex justify-end">
            <Button
              type="button"
              label={generating ? `${t('running')}${progress !== null ? ` ${progress}%` : ''}` : t('run')}
              icon={generating ? 'pi pi-spin pi-spinner' : 'pi pi-file-pdf'}
              loading={generating}
              // While the post-generation signature check is in flight — or the
              // inline signing panel is open — keep Generate disabled so the user
              // can't fire another generation before signing the current report.
              disabled={!ready || generating || sigGate === 'checking' || sigGate === 'sign'}
              onClick={() => void generate()}
            />
          </div>
        </div>
      )}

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
            initialArea={signArea}
            onSigned={(signedUrl) => {
              setSignOpen(false);
              window.open(signedUrl, '_blank', 'noopener,noreferrer');
              onHide();
            }}
            onClose={() => setSignOpen(false)}
          />
        </Dialog>
      )}
    </Dialog>
  );
}
