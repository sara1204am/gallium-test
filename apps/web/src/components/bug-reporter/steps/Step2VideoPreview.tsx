'use client';

import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { useBugReporterStore } from '@/store/bug-reporter.store';

export default function Step2VideoPreview() {
  const t = useTranslations('bugReporter');
  const videoBlob = useBugReporterStore((s) => s.videoBlob);
  const setVideoBlob = useBugReporterStore((s) => s.setVideoBlob);
  const setCurrentStep = useBugReporterStore((s) => s.setCurrentStep);
  const setMediaSubStep = useBugReporterStore((s) => s.setMediaSubStep);

  if (!videoBlob) return null;
  const url = URL.createObjectURL(videoBlob);

  const handleUse = () => {
    setCurrentStep(2);
  };

  const handleRetake = () => {
    setVideoBlob(null);
    setMediaSubStep('select');
  };

  const handleSkip = () => {
    setVideoBlob(null);
    setCurrentStep(2);
  };

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-base font-semibold m-0">{t('videoPreviewTitle')}</h3>
      <video src={url} controls className="max-w-full max-h-[40vh] rounded border" />
      <div className="flex gap-3">
        <Button label={t('useVideo')} icon="pi pi-check" onClick={handleUse} />
        <Button label={t('retake')} icon="pi pi-video" severity="secondary" outlined onClick={handleRetake} />
        <Button label={t('skipVideo')} icon="pi pi-times" severity="secondary" text onClick={handleSkip} />
      </div>
    </div>
  );
}
