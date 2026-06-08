'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';

interface Step2VideoPreviewProps {
  source: Blob;
  onUse: () => void;
  onRetake: () => void;
  onSkip: () => void;
}

export function Step2VideoPreview({ source, onUse, onRetake, onSkip }: Step2VideoPreviewProps) {
  const t = useTranslations('bugReporter');
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(source);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [source]);

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{t('videoPreviewTitle')}</h3>
      {url && (
        <video controls className="max-w-full rounded border border-surface-200" src={url}>
          <track kind="captions" />
        </video>
      )}
      <div className="flex flex-wrap gap-2 justify-end">
        <Button label={t('retake')} icon="pi pi-refresh" size="small" severity="secondary" onClick={onRetake} type="button" />
        <Button label={t('skipVideo')} icon="pi pi-times" size="small" severity="secondary" onClick={onSkip} type="button" />
        <Button label={t('useVideo')} icon="pi pi-check" size="small" onClick={onUse} type="button" />
      </div>
    </div>
  );
}
