'use client';

import { useEffect, useCallback, useRef } from 'react';
import { Sidebar } from 'primereact/sidebar';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';
import { Tag } from 'primereact/tag';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useTranslations } from 'next-intl';
import { useBugReporterStore } from '@/store/bug-reporter.store';
import { useBugReporterDraft } from './hooks/useBugReporterDraft';
import { useBugReporter } from '@/hooks/useBugReporter';
import { useScreenCapture } from '@/hooks/useScreenCapture';
import BugReporterFab from './BugReporterFab';
import Step1Form from './steps/Step1Form';
import Step2Media from './steps/Step2Media';
import Step2ScreenshotEditor from './steps/Step2ScreenshotEditor';
import Step2VideoPreview from './steps/Step2VideoPreview';
import Step2DuplicateWarning from './steps/Step2DuplicateWarning';
import Step3Preview from './steps/Step3Preview';
import Step4Done from './steps/Step4Done';

const STEPS = ['stepTitle_1', 'stepTitle_2', 'stepTitle_3', 'stepTitle_4'];

const formatTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m.toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
};

export default function BugReporterPanel() {
  const t = useTranslations('bugReporter');
  const panelOpen = useBugReporterStore((s) => s.panelOpen);
  const setPanelOpen = useBugReporterStore((s) => s.setPanelOpen);
  const currentStep = useBugReporterStore((s) => s.currentStep);
  const setCurrentStep = useBugReporterStore((s) => s.setCurrentStep);
  const isOnline = useBugReporterStore((s) => s.isOnline);
  const setIsOnline = useBugReporterStore((s) => s.setIsOnline);
  const mediaSubStep = useBugReporterStore((s) => s.mediaSubStep);
  const setMediaSubStep = useBugReporterStore((s) => s.setMediaSubStep);
  const setVideoBlob = useBugReporterStore((s) => s.setVideoBlob);

  const { stopRecording, recordingElapsed, canStop, recordingBlob, recordingError, captureScreenshot, startRecording } =
    useScreenCapture();

  const prevRecordingBlob = useRef<Blob | null>(null);

  useEffect(() => {
    if (recordingBlob && recordingBlob !== prevRecordingBlob.current) {
      prevRecordingBlob.current = recordingBlob;
      setVideoBlob(recordingBlob);
      setMediaSubStep('video-preview');
    }
  }, [recordingBlob, setVideoBlob, setMediaSubStep]);

  useBugReporterDraft();
  useBugReporter();

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [setIsOnline]);

  const handleClose = useCallback(() => {
    setPanelOpen(false);
    setCurrentStep(0);
    setMediaSubStep('select');
  }, [setPanelOpen, setCurrentStep, setMediaSubStep]);

  const handleOpen = useCallback(() => {
    setPanelOpen(true);
    setCurrentStep(0);
    setMediaSubStep('select');
  }, [setPanelOpen, setCurrentStep, setMediaSubStep]);

  const renderStep1Body = () => {
    switch (mediaSubStep) {
      case 'capturing':
        return (
          <div className="flex flex-col items-center justify-center py-12 gap-4">
            <ProgressSpinner />
            <p className="text-sm text-muted">{t('capturingScreen')}</p>
          </div>
        );
      case 'editing':
        return <Step2ScreenshotEditor />;
      case 'recording':
        return <RecordingBar />;
      case 'video-preview':
        return <Step2VideoPreview />;
      case 'duplicate':
        return <Step2DuplicateWarning />;
      case 'select':
      default:
        return <Step2Media captureScreenshot={captureScreenshot} startRecording={startRecording} />;
    }
  };

  const RecordingBar = () => (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 bg-red-50 rounded-lg p-4 border border-red-200">
        <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
        <span className="text-sm font-medium text-red-700">{t('recording')}</span>
        <span className="text-sm text-red-600">{formatTime(recordingElapsed)}</span>
        {!canStop && (
          <span className="text-xs text-red-500">{t('recordingMinDuration', { seconds: 5 })}</span>
        )}
      </div>
      {recordingError && (
        <Message severity="error" text={recordingError} className="w-full" />
      )}
      <Button
        label={t('stopRecording')}
        icon="pi pi-stop"
        severity="danger"
        onClick={() => stopRecording()}
        disabled={!canStop}
      />
    </div>
  );

  return (
    <>
      <BugReporterFab onClick={handleOpen} visible={!panelOpen} />
      <Sidebar
        visible={panelOpen}
        position="right"
        style={{ width: '480px' }}
        dismissable={false}
        modal={false}
        onHide={handleClose}
        className="bug-reporter-panel"
      >
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between px-5 py-5 border-b border-surface-200">
            <h2 className="text-lg font-semibold m-0">{t(STEPS[currentStep])}</h2>
            <div className="flex items-center gap-2">
              <Button
                icon="pi pi-history"
                severity="secondary"
                text
                rounded
                aria-label="Historial"
              />
              <Button
                icon="pi pi-times"
                severity="secondary"
                text
                rounded
                onClick={handleClose}
                aria-label={t('closeLabel')}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 px-6 py-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2 flex-1">
                <div
                  className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${
                    i < currentStep ? 'bg-blue-500' : i === currentStep ? 'bg-blue-400' : 'bg-surface-200'
                  }`}
                />
              </div>
            ))}
            <Tag value={`${currentStep + 1} / 4`} severity="secondary" />
          </div>

          {!isOnline && (
            <Message severity="warn" text={t('offline.warning')} className="mx-5 mt-2" />
          )}

          <div className="flex-1 overflow-y-auto px-5 py-5">
            {currentStep === 0 && <Step1Form />}
            {currentStep === 1 && renderStep1Body()}
            {currentStep === 2 && <Step3Preview />}
            {currentStep === 3 && <Step4Done />}
          </div>

          {currentStep < 3 && (
            <div className="flex items-center gap-3 px-5 py-4 border-t border-surface-200">
              {currentStep > 0 && (
                <Button
                  label={t('back')}
                  icon="pi pi-arrow-left"
                  severity="secondary"
                  outlined
                  onClick={() => {
                    if (currentStep === 1 && mediaSubStep !== 'select') {
                      setMediaSubStep('select');
                    } else {
                      setCurrentStep(currentStep - 1);
                    }
                  }}
                />
              )}
              <div className="flex-1" />
              {currentStep === 1 && mediaSubStep === 'select' && (
                <Button
                  label={t('next')}
                  icon="pi pi-arrow-right"
                  iconPos="right"
                  onClick={() => setMediaSubStep('duplicate')}
                  disabled={!isOnline}
                />
              )}
            </div>
          )}
        </div>
      </Sidebar>
    </>
  );
}
