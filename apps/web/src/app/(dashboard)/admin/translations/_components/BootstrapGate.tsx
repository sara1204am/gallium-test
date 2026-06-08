'use client';

import { useTranslations } from 'next-intl';
import { ProgressSpinner } from 'primereact/progressspinner';

/**
 * Full-page spinner shown while the Translation Manager bootstrap
 * (`scripts/seed-i18n.ts`) has not yet flipped the `bootstrapCompleted`
 * flag. Per requisitos §3.1 this is the first-run admin experience while
 * `messages/*.json` is being imported.
 */
export function BootstrapGate() {
  const tAria = useTranslations('translationManager.shell.aria');
  const tPreview = useTranslations('translationManager.preview');
  return (
    <div
      className="tm-bootstrap-gate"
      role="status"
      aria-live="polite"
    >
      <ProgressSpinner
        aria-label={tAria('loading')}
        style={{ width: 64, height: 64 }}
        strokeWidth="4"
      />
      <div className="tm-bootstrap-gate-message">{tPreview('loading')}</div>
    </div>
  );
}
