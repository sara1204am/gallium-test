// Dark-mode override utilities for PrimeReact inputs inside settings.
// lara-light-blue hardcodes the input background and the PrimeReact→Gallium
// var bridge doesn't reach it, so we force the dark surface via Tailwind's
// `dark:` variant (wired to [data-mode="dark"]). `!` beats lara's specificity.
// Applied through className/inputClassName rather than global CSS because
// global-CSS HMR is unreliable in dev; Tailwind generates these from source.
export const DARK_INPUT =
  'dark:!bg-[var(--color-bg)] dark:!text-[var(--color-fg)] dark:!border-[var(--color-border)]';
