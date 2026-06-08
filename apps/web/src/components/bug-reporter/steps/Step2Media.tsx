'use client';

import { useTranslations } from 'next-intl';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';

interface Step2MediaProps {
  onSelectScreenshot: () => void;
  onSelectVideo: () => void;
  onSkip: () => void;
}

export function Step2Media({ onSelectScreenshot, onSelectVideo, onSkip }: Step2MediaProps) {
  const t = useTranslations('bugReporter');

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{t('mediaTitle')}</h3>

      <Card className="cursor-pointer hover:shadow-md transition-shadow">
        <div className="flex items-start gap-3">
          <i className="pi pi-image text-2xl text-primary" aria-hidden />
          <div className="flex-1">
            <h4 className="text-sm font-semibold">{t('mediaScreenTitle')}</h4>
            <p className="text-xs text-color-secondary mt-1">{t('mediaScreenDesc')}</p>
            <Button
              label={t('mediaScreenAction')}
              icon="pi pi-camera"
              size="small"
              className="mt-2"
              onClick={onSelectScreenshot}
              type="button"
            />
          </div>
        </div>
      </Card>

      <Card className="cursor-pointer hover:shadow-md transition-shadow">
        <div className="flex items-start gap-3">
          <i className="pi pi-video text-2xl text-primary" aria-hidden />
          <div className="flex-1">
            <h4 className="text-sm font-semibold">{t('mediaVideoTitle')}</h4>
            <p className="text-xs text-color-secondary mt-1">{t('mediaVideoDesc')}</p>
            <Button
              label={t('recordingStart')}
              icon="pi pi-circle-fill"
              size="small"
              severity="danger"
              className="mt-2"
              onClick={onSelectVideo}
              type="button"
            />
          </div>
        </div>
      </Card>

      <Card className="cursor-pointer hover:shadow-md transition-shadow">
        <div className="flex items-start gap-3">
          <i className="pi pi-forward text-2xl text-color-secondary" aria-hidden />
          <div className="flex-1">
            <h4 className="text-sm font-semibold">{t('mediaSkipTitle')}</h4>
            <p className="text-xs text-color-secondary mt-1">{t('mediaSkipDesc')}</p>
            <Button
              label={t('mediaSkipAction')}
              icon="pi pi-arrow-right"
              size="small"
              severity="secondary"
              className="mt-2"
              onClick={onSkip}
              type="button"
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
