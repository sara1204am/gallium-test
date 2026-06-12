'use client';

import type { AuthUser } from '@/lib/api/auth';
import { UserAvatar } from '@/components/UserAvatar';
import { PresetLogoMark, type BrandingPreset } from '@/components/PresetLogoMark';
import { NotificationBell } from '@/components/NotificationBell/NotificationBell';
import { AssistantFabToggle } from '@/components/ai/assistant/AssistantFabToggle';
import { THEMES } from '@/lib/theme';
import type { NavCategory } from './nav-config';
import { categoryForPath } from './nav-config';

export interface BrandingData {
  logoH: string | null;
  logoV: string | null;
  platformName: string;
  preset: BrandingPreset | null;
}

/** Conic swatch of the 4 built-in preset colors — the theme-panel trigger. */
function ThemeSwatch({ size = 16 }: { size?: number }) {
  const colors = THEMES.filter((t) => t.id !== 'custom').map((t) => t.light.primary);
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        flexShrink: 0,
        background: `conic-gradient(${colors[0]} 0deg 90deg, ${colors[1]} 90deg 180deg, ${colors[2]} 180deg 270deg, ${colors[3]} 270deg 360deg)`,
        border: '1.5px solid rgba(255,255,255,0.35)',
        boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
      }}
    />
  );
}

function truncCat(label: string): string {
  return label.length > 9 ? `${label.slice(0, 8)}·` : label;
}

/** The permanent 64px rail: logo, category buttons, bottom action cluster, avatar. */
export function Rail({
  categories,
  activeCatId,
  panelOpen,
  pathname,
  branding,
  user,
  catLabel,
  onSelectCat,
  onToggleTheme,
  themeActive,
  onOpenProfile,
  labels,
}: {
  categories: NavCategory[];
  activeCatId: string;
  panelOpen: boolean;
  pathname: string;
  branding: BrandingData;
  user: AuthUser | null;
  catLabel: (cat: NavCategory) => string;
  onSelectCat: (id: string) => void;
  onToggleTheme: () => void;
  themeActive: boolean;
  onOpenProfile: () => void;
  labels: { theme: string; profile: string };
}) {
  const activeCatForPath = categoryForPath(pathname)?.id ?? null;
  const letter = branding.platformName.charAt(0).toUpperCase();

  return (
    <div
      style={{
        width: 64,
        background: 'var(--rail-hdr)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        borderRight: '1px solid var(--rail-border)',
        flexShrink: 0,
        height: '100%',
      }}
    >
      {/* Logo */}
      <div style={{ margin: '13px 0 10px', flexShrink: 0 }}>
        {branding.logoH ? (
          <div style={{ width: 32, height: 32, borderRadius: 9, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img src={branding.logoH} alt={branding.platformName} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
        ) : branding.logoV ? (
          <div style={{ width: 32, height: 32, borderRadius: 9, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img src={branding.logoV} alt={branding.platformName} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
        ) : branding.preset ? (
          <PresetLogoMark preset={branding.preset} size={32} letter={letter} />
        ) : (
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              background: 'var(--rail-acc)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--rail-bg)',
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            {letter}
          </div>
        )}
      </div>

      {/* Categories */}
      <div
        className="rail-cats"
        style={{
          flex: 1,
          overflowY: 'auto',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 2,
          padding: '2px 0',
          minHeight: 0,
        }}
      >
        {categories.map((cat) => {
          // `act`  — this category's panel is the one currently open.
          // `here` — the current page lives in this category (the "you are here"
          //          marker, shown even when you're browsing a different panel).
          const act = panelOpen && activeCatId === cat.id;
          const here = activeCatForPath === cat.id;
          const highlighted = act || here;
          const label = catLabel(cat);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCat(cat.id)}
              title={label}
              aria-current={here ? 'page' : undefined}
              style={{
                width: 52,
                padding: '7px 0 5px',
                borderRadius: 10,
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 3,
                position: 'relative',
                background: highlighted ? 'var(--rail-active-bg)' : 'transparent',
                color: highlighted ? 'var(--rail-text)' : 'var(--rail-text-muted)',
                transition: 'background .15s',
              }}
            >
              <i
                className={cat.icon}
                style={{ fontSize: cat.pinned ? 16 : 19, color: here && !act ? 'var(--rail-acc)' : undefined }}
              />
              <span
                style={{
                  fontSize: 8.5,
                  fontWeight: highlighted ? 600 : 500,
                  letterSpacing: '.02em',
                  lineHeight: 1,
                  color: here && !act ? 'var(--rail-acc)' : undefined,
                }}
              >
                {truncCat(label)}
              </span>
              {/* "You are here" — a bold left accent bar (replaces the old dot). */}
              {here && (
                <span
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 3.5,
                    height: 28,
                    borderRadius: '0 3px 3px 0',
                    background: 'var(--rail-acc)',
                  }}
                />
              )}
              {/* Right edge bar marks the panel that's currently open. */}
              {act && (
                <span
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 3,
                    height: 20,
                    borderRadius: '2px 0 0 2px',
                    background: 'var(--rail-acc)',
                    opacity: 0.9,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom actions */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 4,
          padding: '8px 0 4px',
          borderTop: '1px solid var(--rail-border)',
          width: '100%',
        }}
      >
        <div className="rail-action" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <AssistantFabToggle />
        </div>
        <div className="rail-action" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <NotificationBell />
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          title={labels.theme}
          aria-label={labels.theme}
          style={{
            width: 36,
            height: 36,
            borderRadius: 9,
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: themeActive ? 'var(--rail-active-bg)' : 'transparent',
            transition: 'background .1s',
          }}
        >
          <ThemeSwatch size={16} />
        </button>
      </div>

      {/* Avatar */}
      <button
        type="button"
        title={labels.profile}
        aria-label={labels.profile}
        onClick={onOpenProfile}
        style={{ padding: '6px 0 12px', cursor: 'pointer', background: 'none', border: 'none' }}
      >
        {user && <UserAvatar user={user} size="sm" />}
      </button>
    </div>
  );
}
