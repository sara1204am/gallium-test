'use client';

import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { useBugReporterStore } from '@/store/bug-reporter.store';

interface Step2MediaProps {
  captureScreenshot: () => Promise<Blob | null>;
  startRecording: () => Promise<void>;
}

export default function Step2Media({ captureScreenshot, startRecording }: Step2MediaProps) {
  const t = useTranslations('bugReporter');
  const setCurrentStep = useBugReporterStore((s) => s.setCurrentStep);
  const setScreenshotBlob = useBugReporterStore((s) => s.setScreenshotBlob);
  const setMediaSubStep = useBugReporterStore((s) => s.setMediaSubStep);

  const handleScreenshot = async () => {
    setMediaSubStep('capturing');
    const blob = await captureScreenshot();
    if (blob) {
      setScreenshotBlob(blob);
      setMediaSubStep('editing');
    } else {
      setMediaSubStep('select');
    }
  };

  const handleVideo = async () => {
    setMediaSubStep('recording');
    try {
      await startRecording();
    } catch {
      setMediaSubStep('select');
    }
  };

  const handleSkip = () => {
    setCurrentStep(2);
  };

  const cards = [
    {
      key: 'screenshot',
      icon: 'pi pi-camera',
      title: t('mediaScreenTitle'),
      description: t('mediaScreenDesc'),
      action: handleScreenshot,
    },
    {
      key: 'video',
      icon: 'pi pi-video',
      title: t('mediaVideoTitle'),
      description: t('mediaVideoDesc'),
      action: handleVideo,
    },
    {
      key: 'skip',
      icon: 'pi pi-fast-forward',
      title: t('mediaSkipTitle'),
      description: t('mediaSkipDesc'),
      action: handleSkip,
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted mb-1">{t('mediaStep.description')}</p>
      {cards.map((card) => (
        <Card
          key={card.key}
          title={card.title}
          subTitle={card.description}
          className="cursor-pointer hover:bg-surface-50 transition-colors"
          pt={{ body: { className: 'p-4' } }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-surface-100 flex items-center justify-center">
                <i className={`${card.icon} text-xl text-surface-600`} />
              </div>
              <div>
                <p className="text-sm font-medium m-0">{card.title}</p>
                <p className="text-xs text-muted m-0">{card.description}</p>
              </div>
            </div>
            <Button
              label={t('mediaStep.selectButton')}
              size="small"
              severity="secondary"
              outlined
              onClick={card.action}
            />
          </div>
        </Card>
      ))}
    </div>
  );
}
