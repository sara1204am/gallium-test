'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { isSuperAdmin } from '@ga10/shared';
import type { AuthUser } from '@/lib/api/auth';
import type { BrandingPreset } from '@/components/PresetLogoMark';
import {
  NAV_CATEGORIES,
  allNavLinks,
  categoryForPath,
  type NavCategory,
} from './nav-config';
import { Rail, type BrandingData } from './Rail';
import { Panel } from './Panel';
import { RailThemePanel } from './RailThemePanel';
import { ProfileMenu } from './ProfileMenu';

const FAV_KEY = 'ga10-rail-favorites';
const CAT_KEY = 'ga10-rail-category';

/** Fetches the live branding (logos / preset / platform name) for the rail header. */
function useSystemBranding(): BrandingData {
  const [data, setData] = useState<BrandingData>({ logoH: null, logoV: null, platformName: 'Gallium', preset: null });
  useEffect(() => {
    fetch('/api/system/branding', { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { logoH?: string | null; logoV?: string | null; platformName?: string; preset?: string | null } | null) => {
        if (b) {
          setData({
            logoH: b.logoH ?? null,
            logoV: b.logoV ?? null,
            platformName: b.platformName ?? 'Gallium',
            preset: (b.preset as BrandingPreset | null) ?? null,
          });
        }
      })
      .catch(() => null);
  }, []);
  return data;
}

interface RailSidebarProps {
  open: boolean;
  panelOpen: boolean;
  onPanelOpenChange: (open: boolean) => void;
  pathname: string;
  user: AuthUser | null;
  onClose: () => void;
  onSignOut: () => void;
}

export function RailSidebar({ open, panelOpen, onPanelOpenChange, pathname, user, onClose, onSignOut }: RailSidebarProps) {
  const t = useTranslations('navigation');
  const branding = useSystemBranding();
  const isSuperadmin = isSuperAdmin(user?.roles ?? []);

  const [favorites, setFavorites] = useState<string[]>([]);
  const [activeCatId, setActiveCatId] = useState<string>('operations');
  const [openSubs, setOpenSubs] = useState<Record<string, boolean>>({});
  const [themeOpen, setThemeOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  /* Hydrate persisted state on mount (localStorage/sessionStorage are client-only). */
  useEffect(() => {
    try {
      const rawFav = localStorage.getItem(FAV_KEY);
      if (rawFav) setFavorites(JSON.parse(rawFav) as string[]);
    } catch { /* ignore */ }
    try {
      const storedCat = sessionStorage.getItem(CAT_KEY);
      setActiveCatId(storedCat || categoryForPath(pathname)?.id || 'operations');
    } catch {
      setActiveCatId(categoryForPath(pathname)?.id || 'operations');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Build the category list: role-filter items, then prepend a synthetic Pinned
     category when favorites exist. */
  const roleFiltered: NavCategory[] = NAV_CATEGORIES.map((cat) => ({
    ...cat,
    items: cat.items.filter((i) => !i.superadminOnly || isSuperadmin),
  }));
  const favLinks = allNavLinks().filter((l) => favorites.includes(l.id));
  const categories: NavCategory[] =
    favLinks.length > 0
      ? [{ id: '__fav__', labelKey: 'categories.pinned', icon: 'pi pi-bookmark-fill', items: favLinks, pinned: true }, ...roleFiltered]
      : roleFiltered;

  const curCat = categories.find((c) => c.id === activeCatId) ?? categories.find((c) => c.id === 'operations') ?? categories[0];

  /* Keep the active category valid when favorites/role change. */
  useEffect(() => {
    if (!categories.find((c) => c.id === activeCatId)) {
      setActiveCatId('operations');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favLinks.length, isSuperadmin]);

  const persistCat = (id: string) => {
    try { sessionStorage.setItem(CAT_KEY, id); } catch { /* ignore */ }
  };

  const handleSelectCat = useCallback(
    (id: string) => {
      if (id === activeCatId && panelOpen) {
        onPanelOpenChange(false);
      } else {
        setActiveCatId(id);
        persistCat(id);
        onPanelOpenChange(true);
      }
    },
    [activeCatId, panelOpen, onPanelOpenChange],
  );

  const toggleFav = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const toggleOpenSub = useCallback((id: string) => {
    setOpenSubs((s) => ({ ...s, [id]: !s[id] }));
  }, []);

  const closeOverlays = useCallback(() => {
    setThemeOpen(false);
    setProfileOpen(false);
  }, []);

  const onNavigate = useCallback(() => {
    closeOverlays();
    // Close the mobile drawer after navigating.
    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px)').matches) {
      onClose();
    }
  }, [closeOverlays, onClose]);

  const displayName = user ? [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email : '…';
  const roleLabel = user?.roles?.[0] ?? '';
  const catLabel = (cat: NavCategory) => t(cat.labelKey);

  return (
    <>
      {/* Mobile overlay */}
      {open && <div className="fixed inset-0 z-20 bg-black/30 lg:hidden" onClick={onClose} aria-hidden="true" />}

      <aside
        className={[
          'fixed inset-y-0 left-0 z-40 flex',
          'transition-transform duration-200 ease-in-out',
          // Keep an explicit z-index on desktop too: it makes the aside its own
          // stacking context that sits ABOVE the content column, so the rail's
          // fly-out popovers (notifications / theme / profile) overlay page
          // content instead of being painted under it.
          'lg:relative lg:translate-x-0 lg:z-40',
          open ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
      >
        <Rail
          categories={categories}
          activeCatId={activeCatId}
          panelOpen={panelOpen}
          pathname={pathname}
          branding={branding}
          user={user}
          catLabel={catLabel}
          onSelectCat={handleSelectCat}
          onToggleTheme={() => {
            setThemeOpen((o) => !o);
            setProfileOpen(false);
          }}
          themeActive={themeOpen}
          onOpenProfile={() => {
            setProfileOpen((o) => !o);
            setThemeOpen(false);
          }}
          labels={{ theme: t('theme.title'), profile: t('profile.account') }}
        />

        {panelOpen && curCat && (
          <Panel
            category={curCat}
            label={catLabel(curCat)}
            pathname={pathname}
            favorites={favorites}
            onToggleFav={toggleFav}
            openSubs={openSubs}
            onToggleOpen={toggleOpenSub}
            onCollapse={() => onPanelOpenChange(false)}
            onNavigate={onNavigate}
            onOpenProfile={() => {
              setProfileOpen((o) => !o);
              setThemeOpen(false);
            }}
            user={user}
            displayName={displayName}
            roleLabel={roleLabel}
            t={t}
            labels={{ collapse: t('collapsePanel'), pin: t('pin'), unpin: t('unpin') }}
          />
        )}

        {/* Theme popover (+ click-away backdrop) */}
        {themeOpen && (
          <>
            <div
              onClick={() => setThemeOpen(false)}
              style={{ position: 'fixed', inset: 0, zIndex: 59 }}
              aria-hidden="true"
            />
            <div style={{ position: 'absolute', left: 72, bottom: 58, zIndex: 60 }}>
              <RailThemePanel onClose={() => setThemeOpen(false)} />
            </div>
          </>
        )}

        {/* Profile popover */}
        {profileOpen && user && (
          <div style={{ position: 'absolute', left: 72, bottom: 12, zIndex: 60 }}>
            <ProfileMenu user={user} onSignOut={onSignOut} onClose={() => setProfileOpen(false)} />
          </div>
        )}
      </aside>
    </>
  );
}
