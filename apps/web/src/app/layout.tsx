import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { getLocale, getMessages, getTimeZone } from 'next-intl/server';
import NextTopLoader from 'nextjs-toploader';
import { Providers } from '@/components/Providers';
import { SyncWorkerProvider } from '@/components/SyncWorkerProvider';
import { buildContext } from '@/server/http/context';
import { getSystemBranding } from '@/server/services/system-settings.service';
import { getRuntimeSettings } from '@/server/system-settings/runtime';
import { setDateTimeConfig, type DateFormat, type TimeFormat } from '@/lib/format/datetime-config';
// globals.css MUST load before the PrimeReact CSS: it declares the cascade
// `@layer` order so PrimeReact's `@layer primereact` outranks Tailwind v4's
// Preflight (`@layer base`). Reorder these and inputs/buttons lose their style.
import './globals.css';
import 'primereact/resources/themes/lara-light-blue/theme.css';
import 'primereact/resources/primereact.css';
import 'primeicons/primeicons.css';
// DataTable re-skin — must come AFTER the PrimeReact theme so overrides win.
import '../styles/prime-datatable-gallium.css';
// Auth Modules design system — scoped under `.auth-root`; comes last so it
// outranks PrimeReact for the auth surfaces (login/signup/forgot/reset).
import '../styles/auth.css';
// Beneficiary Portal v2 design system — scoped under `.portal-root`; comes
// after PrimeReact so its tokens/primitives outrank the Lara theme on the
// portal surface. Isolated from the staff `--g-*` system.
import '../styles/portal.css';

// Plus Jakarta Sans — the auth-modules typeface (§3.2 of the spec). Exposed as
// the `--font-auth` CSS variable, consumed only by `.auth-root` in auth.css so
// the rest of the app keeps its system/Inter stack.
const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-auth',
  display: 'swap',
});

// The whole app renders per-request: the root layout reads the locale/timezone
// from cookies+headers (next-intl cookie strategy, no [locale] routing),
// `generateMetadata` reads DB-backed branding, and almost every page is already
// `force-dynamic`. Next 16's stricter static export otherwise tries to
// prerender the few public pages (login, /auth/recover, …) that transitively
// call `getTranslations()`/`cookies()` and fails. Declaring the root segment
// dynamic makes the app's real rendering model explicit and covers every route.
// (When Cache Components / PPR are adopted per-module, replace this with
// `'use cache'` on the static shells — see the Next 16 ADR.)
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const ctx = buildContext({ ip: 'system' });
  const branding = await getSystemBranding(ctx).catch(() => null);
  const icons: Metadata['icons'] = branding?.faviconSizes
    ? {
        icon: [
          { url: branding.faviconSizes['16'], sizes: '16x16', type: 'image/png' },
          { url: branding.faviconSizes['32'], sizes: '32x32', type: 'image/png' },
          { url: branding.faviconSizes['192'], sizes: '192x192', type: 'image/png' },
        ],
        apple: branding.faviconSizes['180'],
      }
    : branding?.favicon
      ? { icon: branding.favicon }
      : undefined;
  return {
    title: 'Gallium',
    description: 'Gallium platform — Tier 1',
    ...(icons ? { icons } : {}),
  };
}

// Blocking inline script — runs before React hydration so the correct
// data-theme / data-mode attributes are set before first paint, preventing a
// flash of the wrong theme. Reads localStorage keys `ga10-theme` and
// `ga10-mode`. Silently migrates legacy 'midnight' → default + dark.
const THEME_INIT = `(function(){
  var VALID_T = ['default','ocean','forest','sunset','custom'];
  var VALID_M = ['light','dark'];
  try {
    var t = localStorage.getItem('ga10-theme') || 'default';
    var m = localStorage.getItem('ga10-mode')  || 'light';
    if (t === 'midnight') {
      t = 'default'; m = 'dark';
      try { localStorage.setItem('ga10-theme','default'); localStorage.setItem('ga10-mode','dark'); } catch(e){}
    }
    if (VALID_T.indexOf(t) === -1) t = 'default';
    if (VALID_M.indexOf(m) === -1) m = 'light';
    if (t !== 'default') document.documentElement.setAttribute('data-theme', t);
    if (m === 'dark')    document.documentElement.setAttribute('data-mode',  'dark');
  } catch(e) {}
})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // CRIT-4: the production CSP is `script-src 'self' 'nonce-…' 'strict-dynamic'`,
  // so this blocking THEME_INIT <script> MUST carry the per-request nonce the
  // middleware stamped on `x-nonce` — otherwise the browser blocks it and the
  // pre-paint theme init silently fails (console CSP error on every page).
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const locale = await getLocale();
  const messages = await getMessages();
  const timeZone = await getTimeZone();
  // Runtime UX settings, applied on reload via Providers (D4). Reads the same
  // cached `system:settings:v1` key as branding; fail-safe to code defaults.
  const rt = await getRuntimeSettings(buildContext({ ip: 'system' }));
  // Set the SERVER module instance of the datetime config so RSCs that format
  // dates during SSR match the client (Providers sets the client instance). The
  // server/client module graphs are separate, so both calls are needed.
  setDateTimeConfig({
    dateFormat: rt.get('loc_date_format', 'long') as DateFormat,
    timeFormat: rt.get('loc_time_format', '24h') as TimeFormat,
    timeZone: rt.get('loc_timezone', 'UTC'),
  });
  return (
    // suppressHydrationWarning: THEME_INIT mutates <html>'s data-theme/data-mode
    // before hydration from localStorage, which the server can't read. The
    // divergence is intentional; suppression applies only to this element's own
    // attributes, so children are still hydration-checked.
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} className={plusJakarta.variable} suppressHydrationWarning>
      <head>
        {/* suppressHydrationWarning: browsers strip the `nonce` content attribute
            from the DOM after parsing (an HTML-spec CSP measure), so on the client
            `getAttribute('nonce')` reads `''` while the server rendered the real
            nonce. React 19 has no nonce hydration special-case, so without this it
            flags an unavoidable, harmless attribute mismatch on every page (the
            blocking script has already executed at parse time). Mirrors the portal
            layout's nonce'd script. The <html> suppressHydrationWarning above only
            covers <html>'s own attributes, not this child <script>. */}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: THEME_INIT is a hardcoded constant; no user input */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#2563eb" />
        <link rel="apple-touch-icon" href="/icons/icon-192.png" />
      </head>
      <body>
        <NextTopLoader />
        <Providers
          locale={locale}
          messages={messages}
          timeZone={timeZone ?? 'UTC'}
          enableSw={process.env.ENABLE_SW !== '0'}
          uxFontFamily={rt.get('ux_font_family', 'system')}
          uxEnableTransitions={rt.get('ux_enable_transitions', true)}
          uxDisableExternalAvatars={rt.get('ux_disable_external_avatars', false)}
          pageSizeDefault={rt.get('page_size_default', 25)}
          pageSizeMax={rt.get('page_size_max', 100)}
          catalogMaxAgeMs={rt.get('cache_catalog_client_max_age_ms', 604_800_000)}
          locDateFormat={rt.get('loc_date_format', 'long')}
          locTimeFormat={rt.get('loc_time_format', '24h')}
          locTimezone={rt.get('loc_timezone', 'UTC')}
        >
          {/* SyncWorkerProvider connects the SharedWorker sync engine but only
              starts flush/pull once the session is authenticated (SYN-004). */}
          <SyncWorkerProvider>{children}</SyncWorkerProvider>
        </Providers>
      </body>
    </html>
  );
}
