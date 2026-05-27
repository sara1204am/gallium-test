'use client';

import { ProgressSpinner } from 'primereact/progressspinner';

/**
 * Full-page spinner shown while the Translation Manager bootstrap
 * (`scripts/seed-i18n.ts`) has not yet flipped the `bootstrapCompleted`
 * flag. Per requisitos §3.1 this is the first-run admin experience while
 * `messages/*.json` is being imported.
 */
export function BootstrapGate() {
  return (
    <div className="tm-bootstrap-gate">
      <ProgressSpinner
        aria-label="Loading translations"
        style={{ width: 64, height: 64 }}
        strokeWidth="4"
      />
      <div className="tm-bootstrap-gate-message" aria-live="polite">
        Loading translations for the first time…
      </div>
    </div>
  );
}
