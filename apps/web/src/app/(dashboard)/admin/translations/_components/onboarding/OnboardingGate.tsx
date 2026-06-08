'use client';

/**
 * Client gate that decides whether to show the OnboardingWizard.
 *
 * Mount-time check (P1-5):
 *   - `bootstrapCompleted` must be true (no-op otherwise — the BootstrapGate
 *     screen is rendered earlier).
 *   - the MASTER suppress flag must be unset (`!isOnboardingSuppressed()`).
 *     "Skip setup" sets it, so a reload after a skip shows nothing here AND
 *     the SpotlightProvider stays silent for the whole browser profile.
 *   - the wizard must not already be done (`!isOnboardingDone()`).
 *
 * All persistence goes through the shared `storage.ts` contract so the gate,
 * the wizard, and the spotlight never drift apart.
 */
import { useEffect, useState } from 'react';
import { isOnboardingDone, isOnboardingSuppressed } from './storage';
import { OnboardingWizard } from './OnboardingWizard';

export interface OnboardingGateProps {
  bootstrapCompleted: boolean;
}

export function OnboardingGate({ bootstrapCompleted }: OnboardingGateProps) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!bootstrapCompleted) return;
    if (isOnboardingSuppressed()) return;
    if (isOnboardingDone()) return;
    setShow(true);
  }, [bootstrapCompleted]);

  if (!show) return null;
  return <OnboardingWizard open={show} onClose={() => setShow(false)} />;
}
