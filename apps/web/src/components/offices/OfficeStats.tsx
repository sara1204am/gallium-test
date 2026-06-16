'use client';

// `OfficeStats` — Statistics card body for the office detail page.
// Fetches real relation counts via getOfficeStats. Spec §10.4 / §12.4.

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { getOfficeStats, type OfficeRelationEntity } from '@/lib/api/office';

// ─── StatBox ────────────────────────────────────────────────────────────────────

function StatBox({
  value,
  label,
  accent,
  icon,
  href,
  onClick,
}: {
  value: number;
  label: string;
  accent: string;
  icon: string;
  /** When set (and no onClick), the whole box links to a pre-filtered list. */
  href?: string;
  /** When set, the box becomes a button that selects the matching Relations tab
   *  (takes priority over `href`). */
  onClick?: () => void;
}) {
  const boxStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4,
    width: '100%',
    textAlign: 'center',
    background: '#f8fafc',
    borderRadius: 8,
    padding: '12px 6px',
    border: '1px solid #f1f5f9',
    textDecoration: 'none',
    color: 'inherit',
    cursor: onClick ? 'pointer' : 'default',
    font: 'inherit',
  };
  const body = (
    <>
      <span
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 28,
          height: 28,
          borderRadius: 7,
          background: accent + '18',
          color: accent,
        }}
      >
        <i className={icon} style={{ fontSize: 14 }} />
      </span>
      <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', lineHeight: 1.1 }}>{value}</div>
      <span style={{ fontSize: 11, color: '#64748b', fontWeight: 500, lineHeight: 1.2 }}>{label}</span>
    </>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} style={boxStyle}>
        {body}
      </button>
    );
  }
  return href && value > 0 ? (
    <Link href={href} style={boxStyle}>
      {body}
    </Link>
  ) : (
    <div style={boxStyle}>{body}</div>
  );
}

// ─── Skeleton ───────────────────────────────────────────────────────────────────

const shimmer: React.CSSProperties = {
  background: 'linear-gradient(90deg,#f1f5f9 25%,#e2e8f0 50%,#f1f5f9 75%)',
  backgroundSize: '200% 100%',
  animation: 'shimmer 1.4s infinite',
};

function StatsSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {[0, 1].map((i) => (
          <div key={i} style={{ height: 76, borderRadius: 8, ...shimmer }} />
        ))}
      </div>
      <div style={{ height: 6, borderRadius: 3, ...shimmer }} />
    </div>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────────

export function OfficeStats({
  officeId,
  onSelect,
}: {
  officeId: string;
  /** When set, each box becomes a button that activates the matching Relations
   *  tab on the detail page instead of deep-linking to a filtered list. */
  onSelect?: (entity: OfficeRelationEntity) => void;
}) {
  const t = useTranslations('dashboardPages.offices');
  const { data, isLoading, isError } = useQuery({
    queryKey: ['office-stats', officeId],
    queryFn: () => getOfficeStats(officeId),
  });

  if (isLoading) return <StatsSkeleton />;
  // On error, omit the card body entirely.
  if (isError || !data) return null;

  const total = data.beneficiaryCount + data.contactCount + data.documentCount + data.userCount;
  if (total === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '20px 12px', color: '#94a3b8' }}>
        <i className="pi pi-inbox" style={{ fontSize: 26 }} />
        <span style={{ fontSize: 13 }}>{t('stats.empty')}</span>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
        <StatBox
          value={data.beneficiaryCount}
          label={t('stats.beneficiaries')}
          accent="#3b82f6"
          icon="pi pi-users"
          href={`/beneficiaries?officeId=${officeId}`}
          onClick={onSelect ? () => onSelect('beneficiaries') : undefined}
        />
        <StatBox
          value={data.contactCount}
          label={t('stats.contacts')}
          accent="#10b981"
          icon="pi pi-id-card"
          href={`/address-book?officeId=${officeId}`}
          onClick={onSelect ? () => onSelect('contacts') : undefined}
        />
        <StatBox
          value={data.documentCount}
          label={t('stats.documents')}
          accent="#8b5cf6"
          icon="pi pi-file"
          onClick={onSelect ? () => onSelect('documents') : undefined}
        />
        <StatBox
          value={data.userCount}
          label={t('stats.users')}
          accent="#f59e0b"
          icon="pi pi-user"
          onClick={onSelect ? () => onSelect('users') : undefined}
        />
      </div>
    </div>
  );
}
