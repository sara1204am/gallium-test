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
  const { generate, status, progress, downloadUrl, error } = useReport({ templateId, params });

  const ready = allParamsValid(declaredParams, values);
  const generating = status === 'generating';

  useEffect(() => {
    if (status === 'done' && downloadUrl) {
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    }
  }, [status, downloadUrl]);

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
    </Dialog>
  );
}
