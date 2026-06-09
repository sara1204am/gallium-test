'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Sidebar } from 'primereact/sidebar';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Message } from 'primereact/message';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { AppDialog } from '@/components/ui/AppDialog';
import { Toast } from 'primereact/toast';
import { useBugReporterStore } from '@/store/bug-reporter.store';
import { useScreenCapture } from '@/hooks/useScreenCapture';
import { Step1Form } from './steps/Step1Form';
import { Step2Media } from './steps/Step2Media';
import { Step2ScreenshotEditor } from './steps/Step2ScreenshotEditor';
import { Step2VideoPreview } from './steps/Step2VideoPreview';
import { Step2DuplicateWarning } from './steps/Step2DuplicateWarning';
import { Step3Preview } from './steps/Step3Preview';
import { Step4Done, type Step4State } from './steps/Step4Done';
import { BugReporterHistory } from './BugReporterHistory';
import { useBugReporter } from './hooks/useBugReporter';
import { useBugReporterDraft } from './hooks/useBugReporterDraft';
import {
  DEFAULT_BUG_REPORT_FORM,
  type BugReportFormValues,
} from './schemas/bug-report-form.schema';
import './bug-reporter.css';

type WizardStep =
  | 'step1'
  | 'step2-media'
  | 'step2-screenshot-loading'
  | 'step2-screenshot-edit'
  | 'step2-video-recording'
  | 'step2-video-preview'
  | 'step2-duplicate'
  | 'step3'
  | 'step4';

const STEP_INDEX: Record<WizardStep, number> = {
  step1: 0,
  'step2-media': 1,
  'step2-screenshot-loading': 1,
  'step2-screenshot-edit': 1,
  'step2-video-recording': 1,
  'step2-video-preview': 1,
  'step2-duplicate': 1,
  step3: 2,
  step4: 3,
};

const STEP_KEYS = ['stepTitle_1', 'stepTitle_2', 'stepTitle_3', 'stepTitle_4'] as const;

export function BugReporterPanel() {
  const t = useTranslations('bugReporter');
  const isOpen = useBugReporterStore((s) => s.isOpen);
  const close = useBugReporterStore((s) => s.close);
  const prefill = useBugReporterStore((s) => s.prefill);
  const clearPrefill = useBugReporterStore((s) => s.clearPrefill);

  const { isOnline, captureContext, checkRecent, submitReport, user } = useBugReporter();
  const screenCapture = useScreenCapture();
  const { draft, saveDraft, clearDraft, reloadDraft } = useBugReporterDraft();
  const toastRef = useRef<Toast>(null);
  const submitFormRef = useRef<() => void>(() => undefined);

  const [step, setStep] = useState<WizardStep>('step1');
  const [showHistory, setShowHistory] = useState(false);
  const [formValues, setFormValues] = useState<BugReportFormValues>(DEFAULT_BUG_REPORT_FORM);
  const [formKey, setFormKey] = useState(0);
  const [formIsValid, setFormIsValid] = useState(false);
  const [screenshot, setScreenshot] = useState<Blob | null>(null);
  const [video, setVideo] = useState<Blob | null>(null);
  const [duplicateInfo, setDuplicateInfo] = useState<{ lastReportId: string } | null>(null);
  const [step4State, setStep4State] = useState<Step4State>({ kind: 'submitting' });
  const [draftPromptVisible, setDraftPromptVisible] = useState(false);
  const [contextSnapshot] = useState(() => captureContext());

  useEffect(() => {
    if (!isOpen) return;
    if (prefill) {
      setFormValues((prev) => ({
        ...prev,
        ...(prefill.title ? { title: prefill.title } : {}),
        ...(prefill.description ? { description: prefill.description } : {}),
        ...(prefill.steps ? { steps: prefill.steps } : {}),
        ...(prefill.severity ? { severity: prefill.severity } : {}),
      }));
      setFormKey((k) => k + 1);
      clearPrefill();
      reloadDraft();
      return;
    }
    if (draft && draft.values) {
      setDraftPromptVisible(true);
    }
  }, [isOpen, prefill, draft, clearPrefill, reloadDraft]);

  useEffect(() => {
    if (!isOpen) {
      setStep('step1');
      setShowHistory(false);
      setScreenshot(null);
      setVideo(null);
      setDuplicateInfo(null);
    }
  }, [isOpen]);

  const handleFormChange = useCallback(
    (values: BugReportFormValues, isValid: boolean) => {
      setFormValues(values);
      setFormIsValid(isValid);
      saveDraft(values);
    },
    [saveDraft],
  );

  const requestClose = useCallback(() => {
    const hasData = Boolean(
      formValues.title.trim() ||
        formValues.description.trim() ||
        (formValues.steps ?? '').trim() ||
        screenshot ||
        video,
    );
    if (!hasData) {
      close();
      return;
    }
    confirmDialog({
      message: t('discardConfirm'),
      header: t('discardConfirmHeader'),
      acceptLabel: t('discardButton'),
      rejectLabel: t('stayButton'),
      acceptClassName: 'p-button-danger',
      accept: () => {
        clearDraft();
        close();
      },
    });
  }, [formValues, screenshot, video, close, t, clearDraft]);

  const goToStep2 = useCallback(() => {
    setStep('step2-media');
  }, []);

  const handleScreenshotSelect = useCallback(async () => {
    setStep('step2-screenshot-loading');
    const blob = await screenCapture.startScreenshot();
    if (!blob) {
      toastRef.current?.show({ severity: 'error', summary: t('errorGeneric') });
      setStep('step2-media');
      return;
    }
    setScreenshot(blob);
    setStep('step2-screenshot-edit');
  }, [screenCapture, t]);

  const handleVideoSelect = useCallback(async () => {
    setStep('step2-video-recording');
    await screenCapture.startRecording();
    if (screenCapture.error) {
      setStep('step2-media');
    }
  }, [screenCapture]);

  const handleStopRecording = useCallback(async () => {
    const blob = await screenCapture.stopRecording();
    if (blob) {
      setVideo(blob);
      setStep('step2-video-preview');
    } else {
      toastRef.current?.show({ severity: 'warn', summary: t('recordingTooShort') });
    }
  }, [screenCapture, t]);

  const advanceToPreview = useCallback(async () => {
    const recent = await checkRecent(contextSnapshot.pageUrl);
    if (recent.count >= 1 && recent.lastReportId) {
      setDuplicateInfo({ lastReportId: recent.lastReportId });
      setStep('step2-duplicate');
      return;
    }
    setStep('step3');
  }, [checkRecent, contextSnapshot.pageUrl]);

  const handleSubmit = useCallback(async () => {
    setStep('step4');
    setStep4State({ kind: 'submitting' });
    const result = await submitReport({ values: formValues, screenshot, video });
    if (result.ok) {
      clearDraft();
      setStep4State({ kind: 'success', id: result.id });
      // Notify listeners (e.g. /settings/bug-reports list) to refetch.
      window.dispatchEvent(
        new CustomEvent('bug-reporter:submitted', { detail: { id: result.id } }),
      );
    } else {
      setStep4State({ kind: 'error', code: result.code, message: result.message });
    }
  }, [formValues, screenshot, video, submitReport, clearDraft]);

  const resetWizard = useCallback(() => {
    setFormValues(DEFAULT_BUG_REPORT_FORM);
    setFormKey((k) => k + 1);
    setScreenshot(null);
    setVideo(null);
    setStep('step1');
  }, []);

  const stepIndex = STEP_INDEX[step];

  const stepBarSegments = useMemo(
    () =>
      STEP_KEYS.map((_, i) => {
        if (i < stepIndex) return 'bg-blue-500';
        if (i === stepIndex) return 'bg-blue-400';
        return 'bg-surface-200';
      }),
    [stepIndex],
  );

  const submitStep1 = useCallback(() => {
    submitFormRef.current();
  }, []);

  const onStep1ValidSubmit = useCallback((values: BugReportFormValues) => {
    setFormValues(values);
    setStep('step2-media');
  }, []);

  const customHeader = (
    <div className="flex items-center justify-between w-full px-1">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">{t('panelTitle')}</h2>
        <span className="text-sm text-color-secondary">— {t(STEP_KEYS[stepIndex] ?? STEP_KEYS[0])}</span>
      </div>
      <div className="flex items-center gap-1">
        <Button
          icon="pi pi-history"
          severity="secondary"
          text
          rounded
          aria-label={t('history.title')}
          tooltip={t('history.title')}
          tooltipOptions={{ position: 'left' }}
          onClick={() => setShowHistory(true)}
          type="button"
        />
        <Button
          icon="pi pi-times"
          severity="secondary"
          text
          rounded
          aria-label={t('closeLabel')}
          onClick={requestClose}
          type="button"
        />
      </div>
    </div>
  );

  return (
    <>
      <Toast ref={toastRef} />
      <ConfirmDialog pt={{ root: { className: "g-confirm" } }} />

      <AppDialog
        visible={draftPromptVisible}
        onHide={() => setDraftPromptVisible(false)}
        header={t('draftFoundHeader')}
        className="bug-reporter-panel"
        modal
        dismissableMask={false}
        closable={false}
        footer={
          <div className="flex gap-2 justify-end">
            <Button
              label={t('draftDiscard')}
              size="small"
              severity="secondary"
              onClick={() => {
                clearDraft();
                setDraftPromptVisible(false);
              }}
              type="button"
            />
            <Button
              label={t('draftContinue')}
              size="small"
              onClick={() => {
                if (draft) {
                  setFormValues(draft.values);
                  setFormKey((k) => k + 1);
                }
                setDraftPromptVisible(false);
              }}
              type="button"
            />
          </div>
        }
      >
        <p className="text-sm">{t('draftFoundBody', { datetime: draft ? new Date(draft.savedAt).toLocaleString() : '' })}</p>
      </AppDialog>

      <Sidebar
        visible={isOpen}
        position="right"
        onHide={requestClose}
        showCloseIcon={false}
        style={{ width: 480 }}
        className="bug-reporter-panel"
        header={customHeader}
        dismissable={false}
        modal
        aria-label={t('panelTitle')}
      >
        <div className="flex flex-col gap-3 h-full">
          <div className="flex items-center gap-2 py-1" role="progressbar" aria-label={`Paso ${stepIndex + 1} de 4`} aria-valuenow={stepIndex + 1} aria-valuemin={1} aria-valuemax={4}>
            {stepBarSegments.map((cls, i) => (
              <div key={i} className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${cls}`} />
            ))}
            <Tag value={`${stepIndex + 1} / 4`} severity="secondary" />
          </div>

          {!isOnline && (
            <Message severity="warn" text={t('offline.warning')} className="w-full" />
          )}

          <div className="flex-1 overflow-y-auto overflow-x-hidden min-w-0">
            {showHistory ? (
              <BugReporterHistory onBack={() => setShowHistory(false)} />
            ) : step === 'step1' ? (
              <Step1Form
                key={formKey}
                defaultValues={formValues}
                onValidSubmit={onStep1ValidSubmit}
                onChange={handleFormChange}
                registerSubmit={(fn) => {
                  submitFormRef.current = fn;
                }}
              />
            ) : step === 'step2-media' ? (
              <Step2Media
                onSelectScreenshot={handleScreenshotSelect}
                onSelectVideo={handleVideoSelect}
                onSkip={advanceToPreview}
              />
            ) : step === 'step2-screenshot-loading' ? (
              <div className="flex flex-col items-center py-12">
                <i className="pi pi-spin pi-spinner text-3xl text-primary" aria-hidden />
                <p className="text-sm mt-2">{t('capturing')}</p>
              </div>
            ) : step === 'step2-screenshot-edit' && screenshot ? (
              <Step2ScreenshotEditor
                source={screenshot}
                onSave={(b) => {
                  setScreenshot(b);
                  advanceToPreview();
                }}
                onRetake={handleScreenshotSelect}
                onSkip={() => {
                  setScreenshot(null);
                  advanceToPreview();
                }}
              />
            ) : step === 'step2-video-recording' ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3">
                <div className="flex items-center gap-2">
                  <span className="inline-block w-3 h-3 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-sm">{t('recordingMinimizedLabel')}</span>
                  <span className="font-mono text-sm">{Math.floor(screenCapture.elapsedMs / 1000)}s</span>
                </div>
                <Button
                  label={t('recordingStop')}
                  icon="pi pi-stop"
                  size="small"
                  severity="danger"
                  disabled={screenCapture.elapsedMs < 5000}
                  tooltip={screenCapture.elapsedMs < 5000 ? t('recordingDisabled') : undefined}
                  onClick={handleStopRecording}
                  type="button"
                />
                <Button
                  label={t('recordingCancel')}
                  icon="pi pi-times"
                  size="small"
                  severity="secondary"
                  text
                  onClick={() => {
                    screenCapture.cancelRecording();
                    setStep('step2-media');
                  }}
                  type="button"
                />
              </div>
            ) : step === 'step2-video-preview' && video ? (
              <Step2VideoPreview
                source={video}
                onUse={advanceToPreview}
                onRetake={handleVideoSelect}
                onSkip={() => {
                  setVideo(null);
                  advanceToPreview();
                }}
              />
            ) : step === 'step2-duplicate' && duplicateInfo ? (
              <Step2DuplicateWarning
                lastReportId={duplicateInfo.lastReportId}
                onDiscard={() => {
                  clearDraft();
                  close();
                }}
                onContinue={() => setStep('step3')}
              />
            ) : step === 'step3' ? (
              <Step3Preview
                values={formValues}
                screenshot={screenshot}
                video={video}
                context={{ ...contextSnapshot, user }}
                onEdit={() => setStep('step1')}
                onSeverityChange={(s) => setFormValues((v) => ({ ...v, severity: s }))}
              />
            ) : step === 'step4' ? (
              <Step4Done
                state={step4State}
                onAnother={() => {
                  resetWizard();
                  setStep4State({ kind: 'submitting' });
                }}
                onClose={() => {
                  resetWizard();
                  close();
                }}
                onRetry={handleSubmit}
              />
            ) : null}
          </div>

          {step !== 'step4' && !showHistory && (
            <div className="flex items-center justify-between gap-2 border-t border-surface-200 pt-3">
              <Button
                label={t('back')}
                icon="pi pi-arrow-left"
                size="small"
                severity="secondary"
                disabled={!isOnline || step === 'step1'}
                onClick={() => {
                  if (step === 'step3') setStep('step2-media');
                  else if (step === 'step2-media') setStep('step1');
                  else if (step === 'step2-screenshot-edit' || step === 'step2-video-preview' || step === 'step2-duplicate') setStep('step2-media');
                }}
                type="button"
              />
              {step === 'step1' && (
                <Button
                  label={t('next')}
                  icon="pi pi-arrow-right"
                  iconPos="right"
                  size="small"
                  disabled={!isOnline || !formIsValid}
                  onClick={submitStep1}
                  type="button"
                />
              )}
              {step === 'step3' && (
                <Button
                  label={t('submitButton')}
                  icon="pi pi-send"
                  iconPos="right"
                  size="small"
                  disabled={!isOnline}
                  onClick={handleSubmit}
                  type="button"
                />
              )}
            </div>
          )}
        </div>
      </Sidebar>
    </>
  );
}
