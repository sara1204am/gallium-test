'use client';

import { useTranslations } from 'next-intl';
import { Tag } from 'primereact/tag';
import { Tooltip } from 'primereact/tooltip';

interface BugReportSLABadgeProps {
  createdAt: string;
}

function tier(diffMs: number): 'green' | 'yellow' | 'red' {
  const days = diffMs / 86400_000;
  if (days < 1) return 'green';
  if (days <= 3) return 'yellow';
  return 'red';
}

const TIER_STYLE: Record<'green' | 'yellow' | 'red', { background: string; color: string }> = {
  green: { background: '#16a34a', color: '#fff' },
  yellow: { background: '#d97706', color: '#fff' },
  red: { background: '#dc2626', color: '#fff' },
};

export function BugReportSLABadge({ createdAt }: BugReportSLABadgeProps) {
  const t = useTranslations('adminBugReports.sla');
  const diff = Date.now() - new Date(createdAt).getTime();
  const days = Math.floor(diff / 86400_000);
  const hours = Math.floor(diff / 3600_000);
  const tt = tier(diff);
  const value = days >= 1 ? t('days', { d: days }) : t('hours', { h: Math.max(1, hours) });
  const id = `sla-${createdAt}`.replace(/[^\w]/g, '');
  return (
    <>
      <Tooltip target={`.${id}`} content={t('tooltip', { date: new Date(createdAt).toLocaleString() })} />
      <Tag value={value} className={id} style={TIER_STYLE[tt]} />
    </>
  );
}
