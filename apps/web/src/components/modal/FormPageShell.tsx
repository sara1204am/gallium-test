// `<FormPageShell>` — page chrome for the full-page fallback of a modal form.
//
// Rendered on hard navigation / deep link / no-JS: the SAME chrome-agnostic form body the `@modal` interceptor uses, but
// wrapped in page chrome (breadcrumb + title) instead of dialog chrome.
//
// The form body is supplied via a render prop and wired with an `onDone` that
// navigates to the list (rather than `router.back()`, which on a hard nav has
// nowhere to go).
//
// Unsaved-changes guard: the body reports its dirty state via `onDirtyChange`;
// while dirty, `useUnsavedChangesGuard` attaches `beforeunload` + popstate +
// in-app click interceptors. The interceptor modal owns the equivalent guard
// via `<RouteModal>`'s PrimeReact `ConfirmDialog` — the full-page shell can't
// host a `ConfirmDialog` here without its own portal mount, so we fall back to
// `window.confirm` for in-app cases, which is consistent across browsers.
'use client';

import { useCallback, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';

export interface FormPageBodyArgs {
  /** Pass to the body's `onDone` — navigates to the list on success. */
  onDone: () => void;
  /** Pass to the body's `onDirtyChange` — wires the page-level dirty guard. */
  onDirtyChange: (dirty: boolean) => void;
}

export interface FormPageShellProps {
  /** Breadcrumb: root label + href. */
  rootLabel: string;
  /** Breadcrumb: list label. */
  listLabel: string;
  /** List route — breadcrumb link target + post-success destination. */
  listHref: string;
  /** Page title. */
  title: string;
  /** Renders the chrome-agnostic form body, wired with `onDone` + `onDirtyChange`. */
  children: (args: FormPageBodyArgs) => ReactNode;
}

/**
 * Full-page wrapper for a modal form's non-intercepted fallback.
 *
 */
export function FormPageShell({
  rootLabel,
  listLabel,
  listHref,
  title,
  children,
}: FormPageShellProps) {
  const router = useRouter();
  const t = useTranslations();
  const [isDirty, setIsDirty] = useState(false);

  useUnsavedChangesGuard(isDirty, { confirmMessage: t('modal.discard.message') });

  const onDone = useCallback(() => {
    // Clear dirty FIRST so the unsaved-changes guard disarms, then navigate on a
    // macrotask. The guard monkey-patches history.pushState while dirty; pushing
    // in the same tick (before its effect cleanup restores pushState) trips the
    // guard's "unsaved changes" confirm and cancels our own post-save redirect —
    // leaving the user on the form, which looks like "changes weren't saved".
    setIsDirty(false);
    setTimeout(() => {
      router.push(listHref);
      router.refresh();
    }, 0);
  }, [router, listHref]);

  const onDirtyChange = useCallback((dirty: boolean) => {
    setIsDirty(dirty);
  }, []);

  return (
    <main style={S.page}>
      <header style={S.header}>
        <p style={S.crumb}>
          <Link href="/">{rootLabel}</Link>
          {' / '}
          <Link href={listHref}>{listLabel}</Link>
          {' / '}
          {title}
        </p>
        <h1 style={S.title}>{title}</h1>
      </header>
      {children({ onDone, onDirtyChange })}
    </main>
  );
}

const S: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
};
