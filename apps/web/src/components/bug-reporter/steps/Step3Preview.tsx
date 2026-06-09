'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Tag } from 'primereact/tag';
import { Panel } from 'primereact/panel';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { Accordion, AccordionTab } from 'primereact/accordion';
import type { BugReportFormValues } from '../schemas/bug-report-form.schema';
import type { BugReporterContext } from '../hooks/useBugReporter';

const HIGH_KEYWORDS = [
  'crash', 'error', 'no funciona', 'caida', 'caída', 'bloquea', 'no carga',
  'perdida de datos', 'pérdida de datos', 'no guarda', 'emergency', 'urgente',
];
const LOW_KEYWORDS = [
  'cosmético', 'cosmetico', 'tipografía', 'tipografia', 'ortografía', 'ortografia',
  'visual', 'colores', 'spacing', 'cosmetic', 'typo', 'wording',
];

function suggestSeverity(text: string): 'low' | 'medium' | 'high' | null {
  const lc = text.toLowerCase();
  const highHit = HIGH_KEYWORDS.some((k) => lc.includes(k));
  const lowHit = LOW_KEYWORDS.some((k) => lc.includes(k));
  if (highHit && !lowHit) return 'high';
  if (lowHit && !highHit) return 'low';
  return null;
}

function severityToTagSeverity(s: 'low' | 'medium' | 'high'): 'success' | 'warning' | 'danger' {
  return s === 'high' ? 'danger' : s === 'medium' ? 'warning' : 'success';
}

interface Step3PreviewProps {
  values: BugReportFormValues;
  screenshot: Blob | null;
  video: Blob | null;
  context: BugReporterContext;
  onEdit: () => void;
  onSeverityChange: (s: 'low' | 'medium' | 'high') => void;
}

export function Step3Preview({
  values,
  screenshot,
  video,
  context,
  onEdit,
  onSeverityChange,
}: Step3PreviewProps) {
  const t = useTranslations('bugReporter');
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);

  useEffect(() => {
    if (!screenshot) return;
    const u = URL.createObjectURL(screenshot);
    setScreenshotUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [screenshot]);

  useEffect(() => {
    if (!video) return;
    const u = URL.createObjectURL(video);
    setVideoUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [video]);

  const suggested = useMemo(
    () => suggestSeverity(`${values.title}\n${values.description}\n${values.steps ?? ''}`),
    [values],
  );
  const showSuggestion = suggested && suggested !== values.severity;
  const isAdmin = context.user?.roles?.includes('admin') ?? false;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-semibold">{values.title}</h3>
        <Button
          label={t('previewEditButton')}
          icon="pi pi-pencil"
          size="small"
          severity="secondary"
          text
          onClick={onEdit}
          type="button"
        />
      </div>

      <div className="flex items-center gap-2">
        <Tag value={t(`severity.${values.severity}`)} severity={severityToTagSeverity(values.severity)} />
      </div>

      {showSuggestion && suggested && (
        <Panel header={t('previewSuggestionTitle')} toggleable>
          <p className="text-sm">
            {t('previewSuggestionBody', { suggested: t(`severity.${suggested}`) })}
          </p>
          <div className="flex gap-2 mt-2">
            <Button
              label={t('previewKeepPriority', { current: t(`severity.${values.severity}`) })}
              size="small"
              severity="secondary"
              onClick={() => undefined}
              type="button"
            />
            <Button
              label={t('previewChangePriority', { suggested: t(`severity.${suggested}`) })}
              size="small"
              onClick={() => onSeverityChange(suggested)}
              type="button"
            />
          </div>
        </Panel>
      )}

      <section>
        <h4 className="text-sm font-medium mb-1">{t('descriptionLabel')}</h4>
        <p className="whitespace-pre-wrap text-sm bg-surface-50 p-3 rounded">{values.description}</p>
      </section>

      {values.steps?.trim() && (
        <section>
          <h4 className="text-sm font-medium mb-1">{t('stepsLabel')}</h4>
          <ol className="list-decimal pl-5 text-sm whitespace-pre-wrap">
            {values.steps.split('\n').filter(Boolean).map((line, i) => (
              <li key={i}>{line.replace(/^\s*\d+[\.\)]\s*/, '')}</li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <h4 className="text-sm font-medium mb-1">{t('previewEvidence')}</h4>
        {screenshotUrl && (
          <button
            type="button"
            onClick={() => setGalleryOpen(true)}
            className="block cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary-300"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={screenshotUrl} alt="screenshot" className="max-w-full max-h-40 rounded border border-surface-200" />
          </button>
        )}
        {videoUrl && (
          <video controls className="max-w-full max-h-60 rounded border border-surface-200 mt-2" src={videoUrl}>
            <track kind="captions" />
          </video>
        )}
        {!screenshotUrl && !videoUrl && (
          <p className="text-sm text-color-secondary">{t('previewNoEvidence')}</p>
        )}
      </section>

      <Panel header={t('previewTechnicalInfo')} toggleable collapsed>
        <dl className="text-xs grid grid-cols-[8rem_1fr] gap-y-1">
          <dt className="text-color-secondary">URL</dt>
          <dd className="break-all font-mono">{context.pageUrl}</dd>
          <dt className="text-color-secondary">User-Agent</dt>
          <dd className="break-all font-mono">{context.userAgent}</dd>
          <dt className="text-color-secondary">Recent</dt>
          <dd>{context.recentActions.length}</dd>
          <dt className="text-color-secondary">Errors</dt>
          <dd>{context.consoleErrors.length}</dd>
        </dl>
      </Panel>

      {isAdmin && (
        <Panel header={t('step3.adminPanel.title')} toggleable>
          <Accordion>
            <AccordionTab header={t('step3.adminPanel.consoleErrors')}>
              {context.consoleErrors.length === 0 ? (
                <p className="text-xs text-color-secondary">—</p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {context.consoleErrors.map((e, i) => (
                    <li key={i}>
                      <Tag value={e.type} className="mr-2" severity="warning" />
                      <code className="font-mono">{e.message}</code>
                      {e.stack && (
                        <pre className="font-mono text-[10px] mt-1 bg-surface-50 p-2 rounded overflow-x-auto">{e.stack}</pre>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </AccordionTab>
            <AccordionTab header={t('step3.adminPanel.recentActions')}>
              {context.recentActions.length === 0 ? (
                <p className="text-xs text-color-secondary">—</p>
              ) : (
                <ul className="text-xs space-y-1">
                  {context.recentActions.map((a, i) => (
                    <li key={i}>
                      <code className="font-mono">{JSON.stringify(a)}</code>
                    </li>
                  ))}
                </ul>
              )}
            </AccordionTab>
            <AccordionTab header={t('step3.adminPanel.userAgentDetails')}>
              <p className="text-xs font-mono break-all">{context.userAgent}</p>
            </AccordionTab>
          </Accordion>
        </Panel>
      )}

      <AppDialog
        visible={galleryOpen && !!screenshotUrl}
        onHide={() => setGalleryOpen(false)}
        modal
        dismissableMask
        header={t('screenshotEditorTitle')}
        style={{ width: '90vw', maxWidth: '1200px' }}
      >
        {screenshotUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={screenshotUrl} alt="screenshot" className="max-w-full" />
        )}
      </AppDialog>
    </div>
  );
}
