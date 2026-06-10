import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { PORTAL_COOKIE_NAMES } from '@/server/auth/portal-cookies';
import { verifyPortalAccessToken } from '@/server/auth/portal-jwt';
import { buildContext } from '@/server/http/context';
import { getDashboardSummary } from '@/server/services/portal-dashboard.service';
import { Card } from '@/components/portal/ui/Card';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { Icon } from '@/components/portal/ui/Icon';

export const dynamic = 'force-dynamic';

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({
  icon,
  label,
  count,
  href,
  viewAll,
}: {
  icon: string;
  label: string;
  count: number;
  href: string;
  viewAll: string;
}) {
  return (
    <Card pad hover>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--r-md)',
              background: 'var(--primary-soft)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
              color: 'var(--primary)',
            }}
          >
            <Icon name={icon} size={20} />
          </div>
          <div>
            <div
              style={{ fontSize: 28, fontWeight: 700, lineHeight: 1, color: 'var(--fg-primary)' }}
            >
              {count}
            </div>
            <div style={{ fontSize: 13, color: 'var(--fg-secondary)', marginTop: 2 }}>{label}</div>
          </div>
        </div>
        <Link
          href={href}
          style={{
            fontSize: 13,
            color: 'var(--primary)',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
            alignSelf: 'center',
          }}
        >
          {viewAll}
        </Link>
      </div>
    </Card>
  );
}

// ── Dashboard page ─────────────────────────────────────────────────────────────

export default async function PortalDashboardPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(PORTAL_COOKIE_NAMES.access)?.value;
  if (!token) redirect('/portal/login');

  let beneficiaryId: string;
  try {
    const claims = await verifyPortalAccessToken(token);
    beneficiaryId = claims.beneficiaryId;
  } catch {
    redirect('/portal/login');
  }

  const ctx = buildContext({});
  const t = await getTranslations('portal.dashboard');

  const summary = await getDashboardSummary(ctx, beneficiaryId);

  return (
    <div
      style={{
        maxWidth: 960,
        margin: '0 auto',
        padding: '0 var(--pad-page) 40px',
      }}
    >
      {/* Page title */}
      <h1
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: 'var(--fg-primary)',
          margin: '0 0 24px',
        }}
      >
        {t('title')}
      </h1>

      {/* ── Stat cards row ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 16,
          marginBottom: 32,
        }}
      >
        <StatCard
          icon="fileText"
          label={t('pendingForms')}
          count={summary.pendingForms}
          href="/portal/forms"
          viewAll={t('viewAll')}
        />
        <StatCard
          icon="bell"
          label={t('unreadNotifications')}
          count={summary.unreadNotifications}
          href="/portal/notifications"
          viewAll={t('viewAll')}
        />
      </div>

      {/* ── Lower grid: events + documents ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 16,
        }}
      >
        {/* Upcoming Events */}
        <Card pad>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 16,
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: 15,
                fontWeight: 600,
                color: 'var(--fg-primary)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Icon name="calendar" size={16} />
              {t('upcomingEvents')}
            </h2>
            <Link
              href="/portal/calendar"
              style={{ fontSize: 13, color: 'var(--primary)', textDecoration: 'none' }}
            >
              {t('viewAll')}
            </Link>
          </div>

          {summary.upcomingEvents.length === 0 ? (
            <EmptyState icon="calendar" title={t('noEvents')} />
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {summary.upcomingEvents.map((ev) => (
                <li
                  key={ev.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '10px 0',
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <div
                    style={{
                      flexShrink: 0,
                      width: 36,
                      textAlign: 'center',
                      color: 'var(--primary)',
                    }}
                  >
                    <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1 }}>
                      {new Date(ev.startsAt).getDate()}
                    </div>
                    <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      {new Date(ev.startsAt).toLocaleString('en', { month: 'short' })}
                    </div>
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 500,
                        color: 'var(--fg-primary)',
                        lineHeight: 1.3,
                      }}
                    >
                      {ev.title}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--fg-tertiary)', marginTop: 2 }}>
                      {new Date(ev.startsAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Recent Documents */}
        <Card pad>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 16,
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: 15,
                fontWeight: 600,
                color: 'var(--fg-primary)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Icon name="folder" size={16} />
              {t('recentDocuments')}
            </h2>
            <Link
              href="/portal/documents"
              style={{ fontSize: 13, color: 'var(--primary)', textDecoration: 'none' }}
            >
              {t('viewAll')}
            </Link>
          </div>

          {summary.recentDocuments.length === 0 ? (
            <EmptyState icon="folder" title={t('noDocuments')} />
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {summary.recentDocuments.map((doc) => (
                <li
                  key={doc.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 0',
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <Icon name="fileText" size={16} color="var(--fg-tertiary)" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 500,
                        color: 'var(--fg-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {doc.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--fg-tertiary)', marginTop: 2 }}>
                      {doc.createdAt.slice(0, 10)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
