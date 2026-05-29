'use client';

/**
 * Client gate that decides whether to show the OnboardingWizard.
 *
 * Mount-time check:
 *   - `bootstrapCompleted` must be true (no-op otherwise — the BootstrapGate
 *     screen is rendered earlier).
 *   - `localStorage.ga10_tm_onboarding_done !== 'true'`.
 *
 * The wizard's "Read the docs" CTA dispatches `tm:open-docs` on window — pages
 * listening to that (e.g. `TranslationsClient`) can open the DocsSidebar.
 */
import { useEffect, useState } from 'react';
import { OnboardingWizard } from './OnboardingWizard';

const DONE_KEY = 'ga10_tm_onboarding_done';

export interface OnboardingGateProps {
  bootstrapCompleted: boolean;
}

export function OnboardingGate({ bootstrapCompleted }: OnboardingGateProps) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!bootstrapCompleted) return;
    if (typeof window === 'undefined') return;
    const done = window.localStorage.getItem(DONE_KEY) === 'true';
    if (!done) setShow(true);
  }, [bootstrapCompleted]);

  if (!show) return null;
  return <OnboardingWizard open={show} onClose={() => setShow(false)} />;
}
