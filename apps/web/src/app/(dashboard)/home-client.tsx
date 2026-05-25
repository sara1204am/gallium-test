'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { me } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { listBeneficiaries } from '@/lib/api/beneficiary';
import { listNotifications } from '@/lib/api/notifications';
// TODO(form-redesign): listForms (lib/api/forms) removed in Phase 0 teardown; rebuilt in Phase 7.
import { listOffices } from '@/lib/api/office';
import { RecentItems } from '@/components/RecentItems/RecentItems';
import { UserAvatar } from '@/components/UserAvatar';

type QuickLink = { href: string; icon: string; labelKey: string };

const QUICK_LINKS: QuickLink[] = [
  { href: '/beneficiaries', icon: 'pi pi-users', labelKey: 'beneficiaries' },
  { href: '/dms', icon: 'pi pi-folder-open', labelKey: 'documents' },
  { href: '/forms', icon: 'pi pi-file-edit', labelKey: 'forms' },
  { href: '/reports', icon: 'pi pi-chart-bar', labelKey: 'reports' },
  { href: '/offices', icon: 'pi pi-building', labelKey: 'offices' },
  { href: '/admin/catalogs', icon: 'pi pi-tag', labelKey: 'catalogs' },
  { href: '/library', icon: 'pi pi-book', labelKey: 'library' },
  { href: '/ai', icon: 'pi pi-star', labelKey: 'aiAgent' },
];

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export function HomeClient() {
  const t = useTranslations('home');
  const tNav = useTranslations('navigation.items');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: me });
  // Prevent the redirect from firing more than once per mount even if rawUser
  // or router change reference due to TanStack Query background refetches or
  // React StrictMode double-invoking effects.
  const hasNavigatedRef = useRef(false);

  const rawUser = meQuery.data?.user;
  const user =
    rawUser?.staffConsentAcceptedAt && rawUser?.firstLoginCompletedAt
      ? rawUser
      : null;
  const error =
    meQuery.isError && !(meQuery.error instanceof ApiError && meQuery.error.status === 401)
      ? meQuery.error instanceof Error
        ? meQuery.error.message
        : String(meQuery.error)
      : null;

  const beneficiariesQuery = useQuery({
    queryKey: ['beneficiaries', 'count'],
    queryFn: () => listBeneficiaries({ limit: 1 }),
    enabled: !!user,
  });

  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'unread', 'count'],
    queryFn: () => listNotifications({ unread: true, limit: 1 }),
    enabled: !!user,
  });

  // TODO(form-redesign): forms count query stubbed during Phase 0 teardown; rebuilt in Phase 7.
  const formsQuery = { data: undefined as { items?: unknown[] } | undefined, isLoading: false };

  const officesQuery = useQuery({
    queryKey: ['offices', 'count'],
    queryFn: () => listOffices({ limit: 1 }),
    enabled: !!user,
  });

  const recentNotifsQuery = useQuery({
    queryKey: ['notifications', 'unread', 'recent'],
    queryFn: () => listNotifications({ unread: true, limit: 3 }),
    enabled: !!user,
  });

  useEffect(() => {
    if (hasNavigatedRef.current) return;
    if (rawUser) {
      if (!rawUser.staffConsentAcceptedAt) {
        hasNavigatedRef.current = true;
        router.replace('/consent?next=/');
      } else if (!rawUser.firstLoginCompletedAt) {
        hasNavigatedRef.current = true;
        router.replace('/welcome');
      }
    } else if (meQuery.error instanceof ApiError && meQuery.error.status === 401) {
      hasNavigatedRef.current = true;
      router.replace('/login');
    }
  }, [rawUser, meQuery.error, router]);

  interface StatEntry {
    key: string;
    icon: string;
    href: string;
    label: string;
    value: string;
    loading: boolean;
  }

  const stats: StatEntry[] = [
    {
      key: 'beneficiaries',
      icon: 'pi pi-users',
      href: '/beneficiaries',
      label: t('statsBeneficiaries'),
      value: beneficiariesQuery.data?.total !== undefined ? String(beneficiariesQuery.data.total) : '\u2014',
      loading: beneficiariesQuery.isLoading,
    },
    {
      key: 'notifications',
      icon: 'pi pi-bell',
      href: '/notifications',
      label: t('statsNotifications'),
      value: notificationsQuery.data?.unreadCount !== undefined ? String(notificationsQuery.data.unreadCount) : '\u2014',
      loading: notificationsQuery.isLoading,
    },
    {
      key: 'forms',
      icon: 'pi pi-file-edit',
      href: '/forms',
      label: t('statsForms'),
      value: formsQuery.data?.items?.length !== undefined ? String(formsQuery.data.items.length) : '\u2014',
      loading: formsQuery.isLoading,
    },
    {
      key: 'offices',
      icon: 'pi pi-building',
      href: '/offices',
      label: t('statsOffices'),
      value: officesQuery.data?.total !== undefined ? String(officesQuery.data.total) : '\u2014',
      loading: officesQuery.isLoading,
    },
  ];

  return (
    <div className="px-5 py-10">
      {error && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {t('loadError', { error })}
        </div>
      )}
      {!user && !error && (
        <p className="text-gray-400 text-sm">{tCommon('loading')}</p>
      )}
      {user && (
        <div className="space-y-8">
          {/* Welcome */}
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">
              {t('welcome', { name: user.firstName ?? user.email.split('@')[0] })}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {t('subtitle')}
            </p>
          </div>

          {/* Quick Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((s) => (
              <Link
                key={s.key}
                href={s.href}
                className="flex flex-col gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-4 shadow-sm hover:shadow-md hover:border-blue-400 transition-all no-underline group"
              >
                <div className="flex items-center justify-between">
                  <i className={`${s.icon} text-lg text-gray-400 group-hover:text-blue-600 transition-colors`} />
                </div>
                <span className="text-2xl font-bold text-gray-900 group-hover:text-blue-700 transition-colors">
                  {s.loading ? (
                    <span className="text-gray-300 animate-pulse">{'\u2014'}</span>
                  ) : (
                    s.value
                  )}
                </span>
                <span className="text-xs text-gray-500 group-hover:text-blue-600 transition-colors">
                  {s.label}
                </span>
                <span className="text-xs text-gray-400 group-hover:text-blue-500">
                  {t('statsViewAll')} →
                </span>
              </Link>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="px-6 py-3 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">{t('quickActions')}</h2>
            </div>
            <div className="px-4 py-3">
              <div className="grid grid-cols-3 gap-3">
                <Link
                  href="/beneficiaries"
                  className="flex flex-col items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm font-medium text-gray-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 transition-all no-underline"
                >
                  <i className="pi pi-plus-circle text-xl text-gray-400" />
                  {t('quickNewBeneficiary')}
                </Link>
                <Link
                  href="/dms"
                  className="flex flex-col items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm font-medium text-gray-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 transition-all no-underline"
                >
                  <i className="pi pi-upload text-xl text-gray-400" />
                  {t('quickUploadDocument')}
                </Link>
                <Link
                  href="/reports"
                  className="flex flex-col items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm font-medium text-gray-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 transition-all no-underline"
                >
                  <i className="pi pi-chart-bar text-xl text-gray-400" />
                  {t('quickCreateReport')}
                </Link>
              </div>
            </div>
          </div>

          {/* Quick links grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {QUICK_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-5 text-center shadow-sm hover:shadow-md hover:border-blue-400 transition-all no-underline group"
              >
                <i className={`${item.icon} text-2xl text-gray-400 group-hover:text-blue-600 transition-colors`} />
                <span className="text-sm font-medium text-gray-700 group-hover:text-blue-700">{tNav(item.labelKey)}</span>
              </Link>
            ))}
          </div>

          {/* Recent Notifications */}
          <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">{t('recentNotifications')}</h2>
              {recentNotifsQuery.data && recentNotifsQuery.data.items.length > 0 && (
                <Link href="/notifications" className="text-xs text-blue-600 hover:underline">
                  {t('viewAll')}
                </Link>
              )}
            </div>
            <div className="px-4 py-3">
              {recentNotifsQuery.isLoading ? (
                <p className="text-sm text-gray-400">{tCommon('loading')}</p>
              ) : recentNotifsQuery.isError ? (
                <p className="text-sm text-gray-400">{t('none')}</p>
              ) : recentNotifsQuery.data && recentNotifsQuery.data.items.length > 0 ? (
                <ul className="divide-y divide-gray-100">
                  {recentNotifsQuery.data.items.map((n) => (
                    <li key={n.id}>
                      {n.link ? (
                        <Link
                          href={n.link}
                          className="flex items-center gap-3 px-1 py-2.5 text-sm text-gray-700 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors no-underline group"
                        >
                          <i className="pi pi-bell text-base text-gray-400 group-hover:text-blue-500" />
                          <span className="flex-1 truncate">{n.title}</span>
                          <span className="text-xs text-gray-400 shrink-0">{relativeTime(n.createdAt)}</span>
                          <i className="pi pi-chevron-right text-xs text-gray-300 group-hover:text-blue-400" />
                        </Link>
                      ) : (
                        <div className="flex items-center gap-3 px-1 py-2.5 text-sm text-gray-700">
                          <i className="pi pi-bell text-base text-gray-400" />
                          <span className="flex-1 truncate">{n.title}</span>
                          <span className="text-xs text-gray-400 shrink-0">{relativeTime(n.createdAt)}</span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="py-4 text-center">
                  <i className="pi pi-bell-slash text-2xl text-gray-300 mb-2 block" />
                  <p className="text-sm text-gray-500">{t('noNotifications')}</p>
                </div>
              )}
            </div>
          </div>

          {/* Recent items */}
          <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">{t('recent')}</h2>
            </div>
            <div className="px-4 py-3">
              <RecentItems emptyMessage={t('noRecentItems')} clearLabel={tCommon('clearAll')} />
            </div>
          </div>

          {/* Account info */}
          <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 px-6 py-6">
              <div className="flex items-center gap-4">
                <UserAvatar user={user} size="lg" />
                <div className="text-white">
                  <h2 className="text-lg font-semibold">
                    {[user.firstName, user.lastName].filter(Boolean).join(' ') || user.email.split('@')[0]}
                  </h2>
                  <p className="text-sm text-blue-100">{user.email}</p>
                  {user.username && (
                    <p className="text-xs text-blue-200 mt-0.5">@{user.username}</p>
                  )}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 space-y-3">
              <div className="flex items-center gap-3">
                <i className="pi pi-shield text-sm text-gray-400 shrink-0 w-5" />
                <div className="flex flex-wrap gap-1.5">
                  {user.roles.length > 0 ? user.roles.map((role) => (
                    <span
                      key={role}
                      className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 capitalize"
                    >
                      {role}
                    </span>
                  )) : (
                    <span className="text-sm text-gray-500">{t('none')}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <i className="pi pi-building text-sm text-gray-400 shrink-0 w-5" />
                <span className="text-sm text-gray-700">
                  {user.officeIds.length > 0 ? user.officeIds.join(', ') : t('none')}
                </span>
              </div>
            </div>
            <div className="border-t border-gray-100 px-6 py-3 flex items-center gap-6">
              <Link href="/settings/profile" className="text-sm text-gray-600 hover:text-blue-600 transition-colors flex items-center gap-1.5">
                <i className="pi pi-cog text-xs" />
                {t('profile')}
              </Link>
              <Link href="/settings/security" className="text-sm text-blue-600 hover:underline ml-auto">
                {t('security')}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
