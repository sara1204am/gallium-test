'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';

interface Props {
  createdAt: string;
}

export default function BugReportSLABadge({ createdAt }: Props) {
  const t = useTranslations('adminBugReports');

  const { label, color, tooltip } = useMemo(() => {
    const created = new Date(createdAt);
    const now = new Date();
    const diffMs = now.getTime() - created.getTime();
    const diffHours = diffMs / (1000 * 60 * 60);
    const diffDays = diffMs / (1000 * 60 * 60 * 24);

    let label: string;
    let color: string;

    if (diffHours < 24) {
      const h = Math.max(1, Math.round(diffHours));
      label = `${h}h`;
      color = '#16a34a';
    } else if (diffDays <= 3) {
      const d = Math.round(diffDays);
      label = `${d}d`;
      color = '#d97706';
    } else {
      if (diffDays <= 14) {
        const d = Math.round(diffDays);
        label = `${d}d`;
      } else {
        const w = Math.round(diffDays / 7);
        label = `${w}s`;
      }
      color = '#dc2626';
    }

    const tooltipStr = t('detail.slaTooltip', {
      date: created.toLocaleDateString(),
    });

    return { label, color, tooltip: tooltipStr };
  }, [createdAt, t]);

  return (
    <span
      title={tooltip}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 32,
        height: 24,
        padding: '0 8px',
        borderRadius: 12,
        fontSize: 12,
        fontWeight: 600,
        background: color,
        color: '#fff',
      }}
    >
      {label}
    </span>
  );
}
