'use client';

import { useTranslations } from 'next-intl';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Button } from 'primereact/button';

export type Step4State =
  | { kind: 'submitting' }
  | { kind: 'success'; id: string }
  | { kind: 'error'; code: 'too_large' | 'rate_limited' | 'network' | 'generic'; message?: string };

interface Step4DoneProps {
  state: Step4State;
  onAnother: () => void;
  onClose: () => void;
  onRetry: () => void;
}

export function Step4Done({ state, onAnother, onClose, onRetry }: Step4DoneProps) {
  const t = useTranslations('bugReporter');

  if (state.kind === 'submitting') {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <ProgressSpinner style={{ width: 48, height: 48 }} />
        <p className="text-sm">{t('submitting')}</p>
      </div>
    );
  }

  if (state.kind === 'success') {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
        <i className="pi pi-check-circle text-6xl text-green-500" aria-hidden />
        <h3 className="text-lg font-semibold">{t('reportSentTitle')}</h3>
        <p className="text-sm text-color-secondary">{t('reportSentMessage')}</p>
        <div className="font-mono text-xs bg-surface-50 px-3 py-2 rounded">
          {t('reportReference')} {state.id.slice(0, 8)}
        </div>
        <div className="flex flex-wrap gap-2 justify-center mt-2">
          <Button label={t('sendAnother')} icon="pi pi-plus" size="small" severity="secondary" onClick={onAnother} type="button" />
          <Button label={t('closeButton')} icon="pi pi-times" size="small" onClick={onClose} type="button" />
        </div>
      </div>
    );
  }

  const errorMap = {
    too_large: t('errorTooLarge'),
    rate_limited: t('errorRateLimited'),
    network: t('errorNetwork'),
    generic: t('errorGeneric'),
  } as const;

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
      <i className="pi pi-exclamation-triangle text-6xl text-amber-500" aria-hidden />
      <h3 className="text-base font-semibold">{errorMap[state.code]}</h3>
      <div className="flex flex-wrap gap-2 justify-center mt-2">
        <Button label={t('retry')} icon="pi pi-refresh" size="small" onClick={onRetry} type="button" />
        <Button label={t('closeButton')} icon="pi pi-times" size="small" severity="secondary" onClick={onClose} type="button" />
      </div>
    </div>
  );
}
