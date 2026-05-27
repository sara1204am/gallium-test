'use client';

import { useEffect, useState } from 'react';
import { Message } from 'primereact/message';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useTranslations } from 'next-intl';
import { useBugReporterStore } from '@/store/bug-reporter.store';

export default function Step2DuplicateWarning() {
  const t = useTranslations('bugReporter');
  const contextData = useBugReporterStore((s) => s.contextData);
  const setCurrentStep = useBugReporterStore((s) => s.setCurrentStep);
  const [loading, setLoading] = useState(true);
  const [duplicateData, setDuplicateData] = useState<{ count: number } | null>(null);

  useEffect(() => {
    const pageUrl = encodeURIComponent(contextData.pageUrl || window.location.href);
    fetch(`/api/bug-reports/recent?pageUrl=${pageUrl}&hours=24`)
      .then((r) => r.json())
      .then((d) => {
        setDuplicateData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [contextData.pageUrl]);

  if (loading)
    return (
      <div className="flex justify-center py-4">
        <ProgressSpinner style={{ width: '32px', height: '32px' }} />
      </div>
    );

  if (!duplicateData || duplicateData.count === 0) {
    setCurrentStep(2);
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      <Message severity="warn" text={t('errorDuplicateWarning')} className="w-full" />
      <div className="flex gap-3">
        <Button
          label={t('duplicateYes')}
          severity="secondary"
          text
          size="small"
          onClick={() => setCurrentStep(3)}
        />
        <Button
          label={t('duplicateNo')}
          severity="info"
          size="small"
          onClick={() => setCurrentStep(2)}
        />
      </div>
    </div>
  );
}
