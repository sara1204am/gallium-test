'use client';

// `OfficeStats` — Statistics card body for the office detail page.
// Fetches real counts + AI spend via getOfficeStats. Spec §10.4 / §12.4.

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ProgressBar } from 'primereact/progressbar';
import { getOfficeStats } from '@/lib/api/office';

// ─── AiProgressBar ──────────────────────────────────────────────────────────────

/**
 * AI Budget progress bar. Color thresholds (by pct = used / limit * 100):
 *   < 70  → blue, 70–90 → amber, >= 90 → red.
 */
function AiProgressBar({ used, limit }: { used: number; limit: number }) {
  const t = useTranslations('dashboardPages.offices');
  const pct = limit > 0 ? (used / limit) * 100 : 0;
  const color = pct >= 90 ? '#ef4444' : pct >= 70 ? '#f59e0b' : '#3b82f6';
  return (
    <div style={{ marginTop: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          marginBottom: 6,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>
          {t('stats.aiBudget')}
        </span>
        <span style={{ fontSize: 12, color: '#64748b', fontFamily: 'monospace' }}>
          ${used.toFixed(1)} / ${limit}/mo
        </span>
      </div>
      <ProgressBar
        value={Math.min(100, Math.round(pct))}
        showValue={false}
        style={{ height: 6 }}
        color={color}
      />
    </div>
  );
}

// ─── StatBox ────────────────────────────────────────────────────────────────────

function StatBox({
  value,
  label,
  accent,
  icon,
}: {
  value: number;
  label: string;
  accent: string;
  icon: string;
}) {
  return (
    <div
      style={{
        background: '#f8fafc',
        borderRadius: 8,
        padding: '10px 12px',
        border: '1px solid #f1f5f9',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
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
        <span style={{ fontSize: 12, color: '#64748b', fontWeight: 500 }}>{label}</span>
      </div>
      <div style={{ fontSize: 22, fontWeight: 700, color: '#0f172a' }}>{value}</div>
    </div>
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

export function OfficeStats({ officeId }: { officeId: string }) {
  const t = useTranslations('dashboardPages.offices');
  const { data, isLoading, isError } = useQuery({
    queryKey: ['office-stats', officeId],
    queryFn: () => getOfficeStats(officeId),
  });

  if (isLoading) return <StatsSkeleton />;
  // On error, omit the card body entirely.
  if (isError || !data) return null;

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <StatBox
          value={data.beneficiaryCount}
          label={t('stats.beneficiaries')}
          accent="#3b82f6"
          icon="pi pi-users"
        />
        <StatBox
          value={data.documentCount}
          label={t('stats.documents')}
          accent="#8b5cf6"
          icon="pi pi-file"
        />
      </div>
      <AiProgressBar used={data.aiUsageCurrentMonthUsd} limit={data.aiMonthlyLimitUsd} />
    </div>
  );
}
