'use client';

import { createContext, useContext, type ReactNode } from 'react';

/**
 * Admin-configurable visibility flags for the sign-in form (from the
 * `/admin/system-settings/login` tab). Resolved server-side in `AuthScreen`
 * and handed to the client forms through this context — a single settings read
 * crossing the RSC boundary as serializable props, with no per-form fetch.
 */
export interface LoginFeatureFlags {
  showPasskey: boolean;
  showForgot: boolean;
  showRemember: boolean;
  showBeneficiary: boolean;
}

const DEFAULT_FLAGS: LoginFeatureFlags = {
  showPasskey: true,
  showForgot: true,
  showRemember: true,
  showBeneficiary: true,
};

const LoginConfigContext = createContext<LoginFeatureFlags>(DEFAULT_FLAGS);

export function LoginConfigProvider({ flags, children }: { flags: LoginFeatureFlags; children: ReactNode }) {
  return <LoginConfigContext.Provider value={flags}>{children}</LoginConfigContext.Provider>;
}

/**
 * Read the login feature flags. Falls back to all-enabled when no provider is
 * present (e.g. a form rendered outside AuthScreen in tests/storybook), keeping
 * the full form visible by default.
 */
export function useLoginConfig(): LoginFeatureFlags {
  return useContext(LoginConfigContext);
}
