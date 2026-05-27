'use client';

import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useTranslations } from 'next-intl';
import { useBugReporterStore } from '@/store/bug-reporter.store';

export default function Step4Done() {
  const t = useTranslations('bugReporter');
  const isSubmitting = useBugReporterStore((s) => s.isSubmitting);
  const submitError = useBugReporterStore((s) => s.submitError);
  const reportId = useBugReporterStore((s) => s.reportId);
  const setPanelOpen = useBugReporterStore((s) => s.setPanelOpen);
  const setCurrentStep = useBugReporterStore((s) => s.setCurrentStep);
  const resetFormData = useBugReporterStore((s) => s.resetFormData);
  const setSubmitError = useBugReporterStore((s) => s.setSubmitError);
  const setReportId = useBugReporterStore((s) => s.setReportId);

  const handleNew = () => {
    resetFormData();
    setSubmitError(null);
    setReportId(null);
    setCurrentStep(0);
  };

  const handleClose = () => {
    setPanelOpen(false);
    setCurrentStep(0);
  };

  if (isSubmitting) {
    return (
      <div className="flex flex-col items-center gap-4 py-8">
        <ProgressSpinner />
        <p className="text-sm text-muted">{t('submitting')}</p>
      </div>
    );
  }

  if (submitError) {
    return (
      <div className="flex flex-col items-center gap-4 py-8">
        <i className="pi pi-exclamation-triangle text-4xl text-yellow-500" />
        <p className="text-center text-red-600">{submitError}</p>
        <div className="flex gap-3">
          <Button
            label={t('retry')}
            icon="pi pi-refresh"
            severity="warning"
            onClick={() => setCurrentStep(2)}
          />
          <Button
            label={t('closeButton')}
            icon="pi pi-times"
            severity="secondary"
            text
            onClick={handleClose}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 py-8">
      <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center animate-bounce-in">
        <i className="pi pi-check text-3xl text-green-600" />
      </div>
      <h3 className="text-xl font-semibold m-0">{t('reportSentTitle')}</h3>
      <p className="text-sm text-center text-muted">{t('reportSentMessage')}</p>
      {reportId && (
        <div className="bg-surface-100 rounded px-3 py-1.5">
          <span className="text-xs text-muted">{t('reportReference')} </span>
          <code className="text-sm font-mono">{reportId.slice(0, 8)}</code>
        </div>
      )}
      <div className="flex gap-3 mt-2">
        <Button label={t('sendAnother')} icon="pi pi-plus" onClick={handleNew} />
        <Button
          label={t('closeButton')}
          icon="pi pi-times"
          severity="secondary"
          text
          onClick={handleClose}
        />
      </div>
    </div>
  );
}
