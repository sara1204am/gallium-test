/**
 * Shared localStorage contract for onboarding + spotlight persistence (P1-5).
 *
 * Three independent flags coordinate the first-run experience:
 *
 *   - `ga10_tm_onboarding_done`   — the 4-step wizard has been seen/skipped.
 *   - `ga10_tm_spotlight_<step>`  — a single spotlight tip (1..5) is complete.
 *   - `ga10_tm_onboarding_suppressed` — MASTER kill switch. When `'true'`, the
 *       gate renders NO wizard AND the SpotlightProvider renders NO tips for
 *       the lifetime of the browser profile. "Skip setup" sets this so the
 *       subsequent spotlight sequence can never block the module, and a reload
 *       stays clean.
 *
 * The master flag is honoured by BOTH `OnboardingGate` and `SpotlightProvider`,
 * which is why it lives here (single source of truth, no cross-component drift).
 *
 * Restart contract (owned by `settings/SettingsForm.tsx`, kept compatible):
 *   - "Restart onboarding" removes `ga10_tm_onboarding_done`.
 *   - "Reset UI tips"     removes every `ga10_tm_spotlight_*`.
 *   To make those buttons effective again after a Skip, each clears the master
 *   suppress flag too — see `clearOnboardingSuppressed`.
 *
 * Deterministic E2E suppression: set
 *   localStorage.setItem('ga10_tm_onboarding_suppressed', 'true')
 * before navigating, and neither overlay will ever mount.
 */

export const ONBOARDING_DONE_KEY = 'ga10_tm_onboarding_done';
export const ONBOARDING_SUPPRESSED_KEY = 'ga10_tm_onboarding_suppressed';
export const SPOTLIGHT_KEY_PREFIX = 'ga10_tm_spotlight_';
export const SPOTLIGHT_STEPS = [1, 2, 3, 4, 5] as const;

function hasWindow(): boolean {
  return typeof window !== 'undefined';
}

/** Master kill switch — true means render no onboarding/spotlight at all. */
export function isOnboardingSuppressed(): boolean {
  if (!hasWindow()) return true;
  return window.localStorage.getItem(ONBOARDING_SUPPRESSED_KEY) === 'true';
}

/**
 * Suppress the ENTIRE first-run experience for this browser: the wizard and
 * every spotlight tip. Called by "Skip setup" (and usable by E2E setup).
 * Persists across reloads.
 */
export function suppressOnboarding(): void {
  if (!hasWindow()) return;
  window.localStorage.setItem(ONBOARDING_SUPPRESSED_KEY, 'true');
  window.localStorage.setItem(ONBOARDING_DONE_KEY, 'true');
  for (const step of SPOTLIGHT_STEPS) {
    window.localStorage.setItem(SPOTLIGHT_KEY_PREFIX + step, 'true');
  }
}

/** Clears the master kill switch so a restart/reset path can re-show overlays. */
export function clearOnboardingSuppressed(): void {
  if (!hasWindow()) return;
  window.localStorage.removeItem(ONBOARDING_SUPPRESSED_KEY);
}

/** Marks only the wizard as done (e.g. completing the last step normally). */
export function markOnboardingDone(): void {
  if (!hasWindow()) return;
  window.localStorage.setItem(ONBOARDING_DONE_KEY, 'true');
}

export function isOnboardingDone(): boolean {
  if (!hasWindow()) return true;
  return window.localStorage.getItem(ONBOARDING_DONE_KEY) === 'true';
}

export function isSpotlightStepDone(step: number): boolean {
  if (!hasWindow()) return true;
  return window.localStorage.getItem(SPOTLIGHT_KEY_PREFIX + step) === 'true';
}

export function markSpotlightStepDone(step: number): void {
  if (!hasWindow()) return;
  window.localStorage.setItem(SPOTLIGHT_KEY_PREFIX + step, 'true');
}

export function markAllSpotlightStepsDone(): void {
  if (!hasWindow()) return;
  for (const step of SPOTLIGHT_STEPS) {
    window.localStorage.setItem(SPOTLIGHT_KEY_PREFIX + step, 'true');
  }
}
