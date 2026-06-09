'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ProgressSpinner } from 'primereact/progressspinner';
import { ApiError } from '@/lib/api/client';
import { rerunBootstrap } from '@/lib/api/translations';

/**
 * Full-page spinner shown while the Translation Manager bootstrap
 * (`scripts/seed-i18n.ts`) has not yet flipped the `bootstrapCompleted`
 * flag. Per requisitos §3.1 this is the first-run admin experience while
 * `messages/*.json` is being imported.
 *
 * Automatically triggers the bootstrap on mount and reloads the page on
 * success. On failure it shows the error and a retry button.
 */
export function BootstrapGate() {
  const tAria = useTranslations('translationManager.shell.aria');
  const tPreview = useTranslations('translationManager.preview');
  const t = useTranslations('translationManager.settings');
  const [running, setRunning] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      try {
        await rerunBootstrap();
        if (!cancelled) window.location.reload();
      } catch (e) {
        if (!cancelled) {
          if (e instanceof ApiError && e.code === 'insufficient_role') {
            setError(t('maintenance.insufficientRole'));
          } else {
            setError(e instanceof Error ? e.message : 'bootstrap_failed');
          }
          setRunning(false);
        }
      }
    }
    run();
    return () => { cancelled = true; };
  }, [t]);

  return (
    <div
      className="tm-bootstrap-gate"
      role="status"
      aria-live="polite"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}
    >
      {running && (
        <>
          <ProgressSpinner
            aria-label={tAria('loading')}
            style={{ width: 64, height: 64 }}
            strokeWidth="4"
          />
          <div className="tm-bootstrap-gate-message">{tAria('loading')}…</div>
        </>
      )}
      {error && (
        <>
          <div style={{ color: 'var(--color-danger, #dc2626)', fontSize: 13, textAlign: 'center', maxWidth: 420 }}>
            {error}
          </div>
          <button
            type="button"
            onClick={() => {
              setRunning(true);
              setError(null);
              rerunBootstrap()
                .then(() => window.location.reload())
                .catch((e) => {
                  if (e instanceof ApiError && e.code === 'insufficient_role') {
                    setError(t('maintenance.insufficientRole'));
                  } else {
                    setError(e instanceof Error ? e.message : 'bootstrap_failed');
                  }
                  setRunning(false);
                });
            }}
            className="p-button p-component p-button-outlined"
          >
            {t('maintenance.rerunButton')}
          </button>
        </>
      )}
    </div>
  );
}
