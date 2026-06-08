// Auth Modules component library — shared across /login, /signup,
// /forgot-password and /reset-password. Ported from the auth-modules
// prototype; styled by src/styles/auth.css (scoped under `.auth-root`).

export { Icon, type IconName } from './Icon';
export { AuthField, type AuthFieldProps } from './AuthField';
export { PasswordField, type PasswordFieldProps } from './PasswordField';
export { RememberMe } from './RememberMe';
export { SubmitButton } from './SubmitButton';
export { PasskeyButton } from './PasskeyButton';
export { OrDivider } from './OrDivider';
export { StepIndicator } from './StepIndicator';
export { PasswordRequirementsChecklist } from './PasswordRequirementsChecklist';
export { Banner, type BannerKind } from './Banner';
export { ProgressBar } from './ProgressBar';
export { VerifySkeleton } from './VerifySkeleton';
export { AuthSuccess } from './AuthSuccess';
export { AuthShell, type AuthLayout } from './AuthShell';
export { BrandLockup } from './BrandLockup';
export { BrandArt } from './BrandArt';
export { BrandPanel, type BrandPanelProps, type BrandStat } from './BrandPanel';
export { AuthAlreadyLoggedInBanner } from './AuthAlreadyLoggedInBanner';
export { LoginConfigProvider, useLoginConfig, type LoginFeatureFlags } from './LoginConfigContext';
export { useRateCountdown, type RateCountdown } from './useRateCountdown';
export { PW_RULES, pwScore, type PwRule } from './pw-rules';
