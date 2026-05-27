'use client';

import { useState } from 'react';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Panel } from 'primereact/panel';
import { Message } from 'primereact/message';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useTranslations } from 'next-intl';
import { useBugReporterStore } from '@/store/bug-reporter.store';
import { useBugReporterDraft } from '../hooks/useBugReporterDraft';

const HIGH_KEYWORDS = [
  'crash',
  'error',
  'no funciona',
  'caida',
  'caída',
  'bloquea',
  'no carga',
  'perdida de datos',
  'pérdida de datos',
  'no guarda',
  'emergency',
  'urgente',
];

const LOW_KEYWORDS = [
  'cosmetico',
  'cosmético',
  'tipografia',
  'tipografía',
  'ortografia',
  'ortografía',
  'visual',
  'colores',
  'spacing',
  'cosmetic',
  'typo',
  'wording',
];

function suggestPriority(description: string): string | null {
  const lower = description.toLowerCase();
  if (HIGH_KEYWORDS.some((k) => lower.includes(k))) return 'high';
  if (LOW_KEYWORDS.some((k) => lower.includes(k))) return 'low';
  return null;
}

function getSeverityColor(severity: string): string {
  switch (severity) {
    case 'high':
      return '#dc2626';
    case 'medium':
      return '#d97706';
    case 'low':
      return '#16a34a';
    default:
      return '#6b7280';
  }
}

export default function Step3Preview() {
  const t = useTranslations('bugReporter');
  const formData = useBugReporterStore((s) => s.formData);
  const setFormData = useBugReporterStore((s) => s.setFormData);
  const setCurrentStep = useBugReporterStore((s) => s.setCurrentStep);
  const screenshotBlob = useBugReporterStore((s) => s.screenshotBlob);
  const annotatedBlob = useBugReporterStore((s) => s.annotatedBlob);
  const videoBlob = useBugReporterStore((s) => s.videoBlob);
  const isSubmitting = useBugReporterStore((s) => s.isSubmitting);
  const setIsSubmitting = useBugReporterStore((s) => s.setIsSubmitting);
  const setSubmitError = useBugReporterStore((s) => s.setSubmitError);
  const setReportId = useBugReporterStore((s) => s.setReportId);
  const contextData = useBugReporterStore((s) => s.contextData);
  const isOnline = useBugReporterStore((s) => s.isOnline);
  const { clearDraft } = useBugReporterDraft();

  const [showSuggestion, setShowSuggestion] = useState(true);

  const suggested = suggestPriority(formData.description);
  const showPriSuggestion = suggested && suggested !== formData.severity && showSuggestion;

  const handleAcceptSuggestion = () => {
    setFormData({ severity: suggested! });
    setShowSuggestion(false);
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const fd = new FormData();
      fd.append(
        'meta',
        JSON.stringify({
          title: formData.title,
          description: formData.description,
          steps: formData.steps || undefined,
          severity: formData.severity,
          pageUrl: contextData.pageUrl || window.location.href,
          userAgent: contextData.userAgent || navigator.userAgent,
          recentActions: contextData.recentActions || [],
          consoleErrors: contextData.consoleErrors || [],
        }),
      );
      if (annotatedBlob) fd.append('screenshot', annotatedBlob, 'screenshot.png');
      else if (screenshotBlob) fd.append('screenshot', screenshotBlob, 'screenshot.png');
      if (videoBlob) fd.append('video', videoBlob, 'recording.webm');

      const res = await fetch('/api/bug-reports/submit', { method: 'POST', body: fd });
      if (res.status === 429) {
        setSubmitError(t('errorRateLimited'));
        return;
      }
      if (res.status === 413) {
        setSubmitError(t('errorTooLarge'));
        return;
      }
      if (!res.ok) {
        setSubmitError(t('errorGeneric'));
        return;
      }

      const data = await res.json();
      setReportId(data.id);
      clearDraft();
      setCurrentStep(3);
    } catch {
      setSubmitError(t('errorNetwork'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold m-0">{t('previewTitle')}</h3>
        <Button
          label={t('previewEditButton')}
          icon="pi pi-pencil"
          severity="secondary"
          text
          size="small"
          onClick={() => setCurrentStep(0)}
        />
      </div>

      <h4 className="text-xl font-semibold m-0">{formData.title}</h4>

      <div className="flex items-center gap-2">
        <Tag
          value={formData.severity}
          style={{ background: getSeverityColor(formData.severity), color: '#fff' }}
        />
      </div>

      {showPriSuggestion && (
        <Message severity="info" className="w-full">
          <div className="flex items-center gap-2">
            <span>{t('previewSuggestionBody', { suggested: suggested! })}</span>
            <Button
              label={t('previewChangePriority', { suggested: suggested! })}
              size="small"
              severity="info"
              text
              onClick={handleAcceptSuggestion}
            />
            <Button
              label={t('previewKeepPriority', { current: formData.severity })}
              size="small"
              severity="secondary"
              text
              onClick={() => setShowSuggestion(false)}
            />
          </div>
        </Message>
      )}

      <div className="bg-surface-50 rounded-lg p-4">
        <p className="m-0 whitespace-pre-wrap text-sm">{formData.description}</p>
      </div>

      {formData.steps && (
        <div>
          <p className="text-sm font-medium mb-2">{t('stepsLabel')}</p>
          <ol className="text-sm space-y-1 pl-5 m-0">
            {formData.steps
              .split('\n')
              .filter(Boolean)
              .map((s, i) => (
                <li key={i}>{s}</li>
              ))}
          </ol>
        </div>
      )}

      <div>
        <p className="text-sm font-medium mb-2">{t('evidenceLabel')}</p>
        {annotatedBlob || screenshotBlob ? (
          <img
            src={URL.createObjectURL(annotatedBlob || screenshotBlob!)}
            alt="Screenshot"
            className="max-w-full max-h-40 rounded border"
          />
        ) : videoBlob ? (
          <video
            src={URL.createObjectURL(videoBlob)}
            controls
            className="max-w-full max-h-40 rounded"
          />
        ) : (
          <p className="text-sm text-muted">{t('previewNoEvidence')}</p>
        )}
      </div>

      <Panel header={t('previewTechnicalInfo')} toggleable collapsed>
        <div className="text-xs space-y-1">
          <p>
            <strong>URL:</strong> {contextData.pageUrl}
          </p>
          <p>
            <strong>User-Agent:</strong> {contextData.userAgent}
          </p>
          <p>
            <strong>Recent actions:</strong>{' '}
            {Array.isArray(contextData.recentActions) ? contextData.recentActions.length : 0}
          </p>
          <p>
            <strong>Console errors:</strong>{' '}
            {Array.isArray(contextData.consoleErrors) ? contextData.consoleErrors.length : 0}
          </p>
        </div>
      </Panel>

      {isSubmitting ? (
        <div className="flex justify-center py-4">
          <ProgressSpinner />
        </div>
      ) : (
        <Button
          label={t('submitButton')}
          icon="pi pi-send"
          onClick={handleSubmit}
          disabled={!isOnline}
          className="w-full"
        />
      )}
    </div>
  );
}
