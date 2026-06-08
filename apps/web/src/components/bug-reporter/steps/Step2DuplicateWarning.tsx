'use client';

import { useTranslations } from 'next-intl';
import { Message } from 'primereact/message';
import { Button } from 'primereact/button';

interface Step2DuplicateWarningProps {
  lastReportId: string;
  onDiscard: () => void;
  onContinue: () => void;
}

export function Step2DuplicateWarning({ lastReportId, onDiscard, onContinue }: Step2DuplicateWarningProps) {
  const t = useTranslations('bugReporter');
  return (
    <div className="flex flex-col gap-3">
      <Message severity="warn" text={t('errorDuplicateWarning')} className="w-full" />
      <p className="text-sm text-color-secondary">#{lastReportId.slice(0, 8)}</p>
      <div className="flex gap-2 justify-end">
        <Button label={t('duplicateYes')} size="small" severity="secondary" onClick={onDiscard} type="button" />
        <Button label={t('duplicateNo')} size="small" onClick={onContinue} type="button" />
      </div>
    </div>
  );
}
