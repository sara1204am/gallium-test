'use client';

import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { useBugReporterStore } from '@/store/bug-reporter.store';

export default function Step2ScreenshotEditor() {
  const t = useTranslations('bugReporter');
  const screenshotBlob = useBugReporterStore((s) => s.screenshotBlob);
  const setAnnotatedBlob = useBugReporterStore((s) => s.setAnnotatedBlob);
  const setCurrentStep = useBugReporterStore((s) => s.setCurrentStep);
  const setMediaSubStep = useBugReporterStore((s) => s.setMediaSubStep);

  if (!screenshotBlob) return null;
  const url = URL.createObjectURL(screenshotBlob);

  const handleSave = () => {
    setAnnotatedBlob(screenshotBlob);
    setCurrentStep(2);
  };

  const handleRetake = () => {
    setMediaSubStep('select');
  };

  const handleSkip = () => {
    useBugReporterStore.setState({ screenshotBlob: null, annotatedBlob: null });
    setCurrentStep(2);
  };

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-base font-semibold m-0">{t('screenshotEditorTitle')}</h3>
      <img src={url} alt="Screenshot" className="max-w-full max-h-[60vh] rounded border object-contain" />
      <div className="flex gap-3">
        <Button label={t('saveAndContinue')} icon="pi pi-check" onClick={handleSave} />
        <Button label={t('retake')} icon="pi pi-camera" severity="secondary" outlined onClick={handleRetake} />
        <Button label={t('skipScreenshot')} icon="pi pi-times" severity="secondary" text onClick={handleSkip} />
      </div>
    </div>
  );
}
