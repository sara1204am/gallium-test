// Public pages a logged-out visitor is legitimately allowed to sit on.
//
// Background probes fired from global providers (the session `me()` check, the
// AI-capability query, …) return 401 on these pages by design. A 401 must
// NEVER bounce the visitor to /login while they are here — otherwise the
// email reset link (/reset-password/<token>), the signup form and the
// forgot-password flow become unusable for exactly the logged-out users who
// need them.
//
// Keep in sync with the *page* entries of PUBLIC_PATHS / PORTAL_PUBLIC_PATHS in
// `middleware.ts` (API paths are excluded — those never trigger a client-side
// redirect).
export const PUBLIC_PAGES = [
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/invitation',
  '/auth/recover',
  '/library/ql',
  '/portal/login',
  '/portal/verify',
];

/** True when `pathname` is (or is nested under) a public, no-auth page. */
export function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
