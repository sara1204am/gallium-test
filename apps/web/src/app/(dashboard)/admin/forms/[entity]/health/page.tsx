// /admin/forms/[entity]/health — server-rendered field health dashboard.
// Shows drift alerts, PII flags, and block coverage for each field.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { buildContext } from '@/server/http/context';
import { getFormFieldHealth, type FieldHealth } from '@/server/services/form-builder.service';
import { verifyAccessToken } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { fullWidthPage } from '@/components/full-width-page';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props) {
  const { entity } = await params;
  const t = await getTranslations('adminPages');
  return { title: t('fieldHealth.metaTitle', { entity }) };
}

const STATUS_COLOR: Record<FieldHealth['status'], string> = {
  healthy: '#16a34a',
  drifted: '#d97706',
  pii_risk: '#2563eb',
  no_config: '#6b7280',
};

const PII_BADGE: Record<string, string> = {
  high: '#dc2626',
  medium: '#f59e0b',
  none: 'transparent',
};

interface Props {
  params: Promise<{ entity: string }>;
}

export default async function FieldHealthPage({ params }: Props) {
  const { entity } = await params;
  const t = await getTranslations('adminPages');

  const STATUS_LABEL: Record<FieldHealth['status'], string> = {
    healthy: t('fieldHealth.status.healthy'),
    drifted: t('fieldHealth.status.drifted'),
    pii_risk: t('fieldHealth.status.piiRisk'),
    no_config: t('fieldHealth.status.noConfig'),
  };

  // Build server context from cookie (RSC path — no req object).
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAMES.access)?.value ?? '';
  let claims: Awaited<ReturnType<typeof verifyAccessToken>> | null = null;
  try {
    claims = await verifyAccessToken(token);
  } catch {
    // fall through → show error
  }

  if (!claims) {
    redirect(`/login?next=/admin/forms/${entity}/health`);
  }

  const ctx = buildContext({ ip: '' });
  ctx.user = { id: claims.sub, email: claims.email, roles: claims.roles, officeIds: claims.officeIds };

  let health: Awaited<ReturnType<typeof getFormFieldHealth>> | null = null;
  let error: string | null = null;
  try {
    health = await getFormFieldHealth(ctx, claims.roles, entity);
  } catch (e) {
    error = (e as Error).message;
  }

  const driftCount = health?.fields.filter((f) => f.status === 'drifted').length ?? 0;
  const piiCount = health?.fields.filter((f) => f.piiRisk !== 'none').length ?? 0;

  return (
    <main style={page}>
      <header style={header}>
        <p style={crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('fieldHealth.breadcrumbForms')} /
          <Link href={`/admin/forms/${entity}`}> {entity}</Link> / {t('fieldHealth.breadcrumbHealth')}
        </p>
        <h1 style={title}>{t('fieldHealth.title', { entity })}</h1>
        <p style={sub}>{t('fieldHealth.subtitle')}</p>
        {(driftCount > 0 || piiCount > 0) && (
          <div style={alertBar}>
            {driftCount > 0 && <span style={{ color: '#d97706' }}>{t('fieldHealth.driftedAlert', { count: driftCount })}</span>}
            {piiCount > 0 && <span style={{ color: '#2563eb' }}>{t('fieldHealth.piiAlert', { count: piiCount })}</span>}
          </div>
        )}
      </header>

      {error && <p style={{ color: 'var(--color-danger)', padding: '12px 0' }}>Error: {error}</p>}

      {health && (
        <table style={table}>
          <thead>
            <tr>
              <th style={th}>{t('fieldHealth.columns.field')}</th>
              <th style={th}>{t('fieldHealth.columns.type')}</th>
              <th style={th}>{t('fieldHealth.columns.status')}</th>
              <th style={th}>{t('fieldHealth.columns.pii')}</th>
              <th style={th}>{t('fieldHealth.columns.blocksActive')}</th>
              <th style={th}>{t('fieldHealth.columns.issues')}</th>
            </tr>
          </thead>
          <tbody>
            {health.fields.map((f) => (
              <tr key={f.fieldName} style={f.status === 'drifted' ? rowDrifted : undefined}>
                <td style={td}>
                  <Link href={`/admin/forms/${entity}?field=${f.fieldName}`} style={{ color: 'var(--color-primary)' }}>
                    {f.fieldName}
                  </Link>
                </td>
                <td style={{ ...td, color: 'var(--color-muted)', fontFamily: 'monospace', fontSize: 12 }}>{f.fieldType}</td>
                <td style={{ ...td, color: STATUS_COLOR[f.status], fontWeight: 500 }}>
                  {STATUS_LABEL[f.status]}
                </td>
                <td style={td}>
                  {f.piiRisk !== 'none' && (
                    <span style={{ background: PII_BADGE[f.piiRisk], color: '#fff', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontWeight: 600 }}>
                      {f.piiRisk.toUpperCase()}
                    </span>
                  )}
                </td>
                <td style={{ ...td, fontFamily: 'monospace', fontSize: 11, color: 'var(--color-muted)' }}>
                  {f.blocks.length > 0 ? f.blocks.join(', ') : '—'}
                </td>
                <td style={td}>
                  {f.issues.length > 0 ? (
                    <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: '#d97706' }}>
                      {f.issues.map((issue, i) => <li key={i}>{issue}</li>)}
                    </ul>
                  ) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}

const page: React.CSSProperties = fullWidthPage;
const header: React.CSSProperties = { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 };
const crumb: React.CSSProperties = { margin: 0, color: 'var(--color-muted)', fontSize: 13 };
const title: React.CSSProperties = { margin: '4px 0 0', fontSize: 22, fontWeight: 600 };
const sub: React.CSSProperties = { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' };
const alertBar: React.CSSProperties = { display: 'flex', gap: 16, marginTop: 12, padding: '8px 12px', background: 'var(--color-surface)', borderRadius: 8, fontWeight: 500, fontSize: 14 };
const table: React.CSSProperties = { width: '100%', borderCollapse: 'collapse' };
const th: React.CSSProperties = { textAlign: 'left', padding: '8px 12px', borderBottom: '2px solid var(--color-border)', fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', textTransform: 'uppercase' };
const td: React.CSSProperties = { padding: '10px 12px', borderBottom: '1px solid var(--color-border)', verticalAlign: 'top', fontSize: 13 };
const rowDrifted: React.CSSProperties = { background: '#fffbeb' };
