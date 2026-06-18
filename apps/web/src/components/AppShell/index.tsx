'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ProgressSpinner } from 'primereact/progressspinner';
import { logout, me, type AuthUser } from '@/lib/api/auth';
import { useIdleTimeout } from '@/hooks/useIdleTimeout';
import { IdleWarningModal } from '@/components/IdleWarningModal';
import { WsStatusBanner } from '@/components/WsStatusBanner';
import { TranslationsRefreshBanner } from '@/components/TranslationsRefreshBanner';
import { I18nCatalogCache } from '@/components/I18nCatalogCache';
import { LanguageSelector } from '@/components/LanguageSelector';
import { OfflineBadge } from '@/components/OfflineBadge';
import { ConnectivityBanner } from '@/components/ConnectivityBanner';
import { SessionExpiredModal } from '@/components/SessionExpiredModal';
import { AssistantWidget } from '@/components/ai/assistant/AssistantWidget';
import { PageTrackingMount } from '@/components/tracking/PageTrackingMount';
import { ConsoleCaptureMount } from '@/components/tracking/ConsoleCaptureMount';
import BugReporterMount from '@/components/bug-reporter/BugReporterMount';
import { FabDockToggle } from '@/components/FabDockToggle';
import { installForceLogoutHandler } from '@/lib/sync/force-logout';
import { installSessionSyncHandler } from '@/lib/auth/session-sync';
import { postSessionEnded } from '@/lib/auth/session-channel';
import { useConnectivity } from '@/hooks/useConnectivity';
import { RailSidebar } from './RailSidebar';

/* Panel open/closed preference (desktop). Replaces the old
   `ga10-sidebar-collapsed` flag now that the rail is always visible and only
   the 208px panel toggles. */
const PANEL_KEY = 'ga10-rail-panel-open';

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('navigation');
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);

  // Shared `['me']` query — the same key the consent-accept and welcome-complete
  // flows refetch, so accepting a gate immediately unlocks the shell here.
  const meQuery = useQuery({ queryKey: ['me'], queryFn: me });
  const user: AuthUser | null = meQuery.data?.user ?? null;

  // Blocking gate target. Consent takes precedence over first-login. `null`
  // means the user is fully onboarded (or still loading) → render the shell.
  const gateTarget: '/consent' | '/welcome' | null = user
    ? user.staffConsentPending
      ? '/consent'
      : !user.firstLoginCompletedAt
        ? '/welcome'
        : null
    : null;

  /* Start open on large screens + restore panel preference */
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    setSidebarOpen(mq.matches);
    try {
      const v = localStorage.getItem(PANEL_KEY);
      if (v !== null) setPanelOpen(v === 'true');
    } catch { /* storage unavailable */ }
    const handler = (e: MediaQueryListEvent) => setSidebarOpen(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  /* Close drawer on navigation (mobile only) */
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    if (!mq.matches) setSidebarOpen(false);
  }, [pathname]);

  const setPanelOpenPersist = useCallback((open: boolean) => {
    setPanelOpen(open);
    try { localStorage.setItem(PANEL_KEY, String(open)); } catch { /* ignore */ }
  }, []);

  /* Hamburger: desktop toggles the panel, mobile toggles the drawer */
  const onToggleSidebar = useCallback(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    if (mq.matches) {
      setPanelOpen((c) => {
        const next = !c;
        try { localStorage.setItem(PANEL_KEY, String(next)); } catch { /* ignore */ }
        return next;
      });
    } else {
      setSidebarOpen((o) => !o);
    }
  }, []);

  /* Blocking consent / first-login gate. Any route a pending user lands on
     bounces straight back to the gate, so there's no way to navigate past it
     without accepting. The gate page itself renders without the shell chrome
     (see the render branch below), leaving nothing to click away with. */
  useEffect(() => {
    if (gateTarget && pathname !== gateTarget) {
      router.replace(`${gateTarget}?next=${encodeURIComponent(pathname)}`);
    }
  }, [gateTarget, pathname, router]);

  /* AUTH-007 — install the WS force_logout handler (wipe + redirect). */
  useEffect(() => installForceLogoutHandler(), []);

  /* AUTH-008 — install the cross-tab session sync handler (mirror logout /
     session-expired / login across open tabs). */
  useEffect(() => installSessionSyncHandler(), []);

  /* AUTH-006 — client-side idle logout. Counts inactivity on the dashboard
     and shows a countdown warning before forcing a logout. Server doesn't
     enforce idle today; if the user closes the tab, the next request after
     the access TTL will fall through to `redirectOnUnauthorized`.

     Read NEXT_PUBLIC_* directly via process.env: those vars are inlined by
     Next.js into the client bundle at build time, while `env` from
     `@/server/env` is server-only (it parses the full Zod schema including
     DATABASE_URL etc., which would fail on the client). */
  const [showIdleWarning, setShowIdleWarning] = useState(false);
  const idleTimeoutMin = Number(process.env.NEXT_PUBLIC_IDLE_TIMEOUT_MIN ?? 15);
  const idleWarningSec = Number(process.env.NEXT_PUBLIC_IDLE_WARNING_SEC ?? 60);

  /* Idle logout: clear the local + server session and bounce to /login with a
     dedicated reason so the login banner explains the eviction. Broadcast `idle`
     first so sibling tabs (which were also idle — any activity there would have
     reset this timer via the channel) mirror the end. Shared by the auto-timeout
     and the modal's "Sign out now". */
  const idleLogout = useCallback(async () => {
    setShowIdleWarning(false);
    postSessionEnded('idle');
    try { await logout(); } catch { /* ignore — proceed to redirect */ }
    router.replace('/login?reason=idle');
    router.refresh();
  }, [router]);

  const idle = useIdleTimeout({
    idleMs: idleTimeoutMin * 60_000,
    warningMs: idleWarningSec * 1000,
    onWarning: () => setShowIdleWarning(true),
    onTimeout: idleLogout,
  });

  /* Pause the idle timer while the warning modal is open (so the modal's own
     countdown is the single authority — ambient mouse/scroll no longer silently
     resets it behind the dialog) and while OFFLINE (an offline-first user with
     unsynced data must not be evicted to a login they can't reach; the timer
     resumes fresh on reconnect). */
  const { status: connStatus } = useConnectivity();
  const idleOffline = connStatus === 'offline';
  const { pause: idlePause, resume: idleResume } = idle;
  useEffect(() => {
    if (idleOffline || showIdleWarning) idlePause();
    else idleResume();
  }, [idleOffline, showIdleWarning, idlePause, idleResume]);

  async function onSignOut() {
    try { await logout(); } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  /* Pending gate → render the gate full-screen with no sidebar/topbar and none
     of the floating global mounts (bug reporter / AI assistant / help). A fixed
     full-viewport layer keeps the page itself from scrolling — only the gate's
     own card scrolls internally. When we're already on the gate route,
     `children` is the gate page; otherwise the redirect above is in flight, so
     show a blank canvas (never the protected page underneath). */
  /* The gate (consent / first-login) depends on the async ['me'] query. Until
     it resolves we render neither the shell nor `children`: doing so would
     flash the dashboard for a beat before redirecting to /welcome (or
     /consent). Show a neutral full-screen splash instead. On later navigations
     ['me'] is already cached, so `isPending` is false and this never shows.
     On error (e.g. 401) `isPending` is also false, so we fall through to the
     existing session-expired handling rather than hanging on the splash. */
  if (meQuery.isPending) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-gray-50 dark:bg-gray-950">
        <ProgressSpinner style={{ width: 48, height: 48 }} aria-label={t('loading')} />
      </div>
    );
  }

  if (gateTarget) {
    return (
      <div className="fixed inset-0 z-40 overflow-y-auto bg-gray-50 dark:bg-gray-950">
        {pathname === gateTarget ? children : null}
        <SessionExpiredModal />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950 overflow-hidden">
      <RailSidebar
        open={sidebarOpen}
        panelOpen={panelOpen}
        onPanelOpenChange={setPanelOpenPersist}
        pathname={pathname}
        user={user}
        onClose={() => setSidebarOpen(false)}
        onSignOut={onSignOut}
      />

      {/* Right column: topbar + content */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Topbar — slimmed: panel/drawer toggle, command palette, offline, language.
            Notifications, theme and the AI toggle now live in the rail. */}
        <header className="h-14 flex items-center gap-2 px-4 bg-white dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 shrink-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="p-2 rounded-md text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label={sidebarOpen ? t('closeMenu') : t('openMenu')}
            aria-expanded={panelOpen}
          >
            <i className="pi pi-bars" />
          </button>

          <div className="flex-1" />

          {/* Command palette trigger */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('commandpalette:open'))}
            className="hidden md:flex items-center gap-2 px-3 py-1.5 mr-2 rounded-md border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-sm"
            aria-label={t('search.open')}
          >
            <i className="pi pi-search text-xs" aria-hidden="true" />
            <span>{t('search.placeholder')}</span>
            <kbd className="ml-2 px-1.5 py-0.5 text-[10px] font-mono rounded bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
              ⌘K
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('commandpalette:open'))}
            className="md:hidden p-2 rounded-md text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label={t('search.open')}
          >
            <i className="pi pi-search" aria-hidden="true" />
          </button>

          {/* Offline sync indicator */}
          <OfflineBadge />

          {/* Language selector */}
          <LanguageSelector />
        </header>

        {/* Global connectivity / sync banner (UX-003) */}
        <ConnectivityBanner />

        {/* WS connectivity banner */}
        <WsStatusBanner />

        {/* "New translations published — reload" prompt (broadcast + reconnect) */}
        <TranslationsRefreshBanner />

        {/* Mirror the published catalog into the browser (Dexie) for offline/speed */}
        <I18nCatalogCache />

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>

      {/* AUTH-007 — blocking dialog when the session expires (silent refresh failed) */}
      <SessionExpiredModal />

      {/* AUTH-006 — countdown warning before the idle timeout fires. While it's
          open the idle hook is paused, so the modal's own countdown is the sole
          authority: reaching 0 calls onSignOut, "Stay" resumes the timer. */}
      <IdleWarningModal
        open={showIdleWarning}
        warningSec={idleWarningSec}
        onStay={() => setShowIdleWarning(false)}
        onSignOut={idleLogout}
      />

      {/* Global floating mounts — rendered by the shell (not via `children`) so
          the blocking gate branch above can suppress them. */}
      <PageTrackingMount />
      <ConsoleCaptureMount />
      <BugReporterMount />
      <AssistantWidget />
      <FabDockToggle />
    </div>
  );
}
