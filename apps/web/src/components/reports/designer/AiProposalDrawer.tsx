'use client';
import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { SpecExplain, SpecReasonCode } from '@/lib/reports/ai-explain';

interface Props {
  templateId: string;
}

interface Handoff {
  explain: SpecExplain;
  payload?: unknown;
}

// SpecReasonCode → translation key suffix (avoids hyphens in i18n keys).
const REASON_KEY: Record<SpecReasonCode, string> = {
  'numeric-summary': 'reasonNumericSummary',
  'date-trend': 'reasonDateTrend',
  'category-compare': 'reasonCategoryCompare',
  'category-grouped': 'reasonCategoryGrouped',
  totals: 'reasonTotals',
  'detail-fields': 'reasonDetailFields',
  'formal-table': 'reasonFormalTable',
};

export function AiProposalDrawer({ templateId }: Props) {
  const t = useTranslations('reports.designer.aiProposal');
  const [explain, setExplain] = useState<SpecExplain | null>(null);
  const [open, setOpen] = useState(false);

  // Read the wizard → designer handoff once on mount, then clear it so a reload
  // doesn't re-open the panel.
  useEffect(() => {
    const key = `ga10-report-ai-proposal:${templateId}`;
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) {
        const h = JSON.parse(raw) as Handoff;
        setExplain(h.explain);
        setOpen(true);
        sessionStorage.removeItem(key);
      }
    } catch { /* sessionStorage unavailable / bad JSON */ }
  }, [templateId]);

  if (!open || !explain) return null;

  function summaryLine(item: SpecExplain['summary'][number]): string {
    switch (item.type) {
      case 'kpiRow':
        return t('summaryKpi', { count: item.count ?? 0 });
      case 'chart':
        return t('summaryChart', { type: item.chartType ? t(`chartType.${item.chartType}`) : '' });
      case 'table': {
        const base = item.groupBy
          ? t('summaryTableGrouped', { count: item.count ?? 0, groupBy: item.groupBy })
          : t('summaryTable', { count: item.count ?? 0 });
        return item.totals ? `${base} · ${t('summaryTotalsSuffix')}` : base;
      }
      case 'fields':
        return t('summaryFields', { count: item.count ?? 0 });
      default:
        return '';
    }
  }

  return (
    <div
      style={{
        position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 40,
        width: 'min(560px, calc(100% - 24px))', maxHeight: 'calc(100% - 24px)',
        display: 'flex', flexDirection: 'column',
        background: 'var(--color-surface, #fff)', border: '1px solid var(--color-border)',
        borderRadius: 12, boxShadow: '0 8px 28px rgba(0,0,0,0.16)', overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid var(--color-border)' }}>
        <i className="pi pi-sparkles" style={{ color: 'var(--color-primary, #2563eb)' }} />
        <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-fg)', flex: 1 }}>{t('title')}</span>
        <button type="button" onClick={() => setOpen(false)} aria-label={t('keepEditing')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-muted)', padding: 2 }}>
          <i className="pi pi-times" style={{ fontSize: 13 }} />
        </button>
      </div>

      {/* Body */}
      <div style={{ overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* What */}
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('whatTitle')}</div>
          <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {explain.summary.map((item, i) => (
              <li key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 12.5, color: 'var(--color-fg)' }}>
                <i className="pi pi-check" style={{ fontSize: 11, color: 'var(--color-success, #16a34a)', marginTop: 3 }} />
                <span>{summaryLine(item)}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Why */}
        {explain.reasons.length > 0 && (
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('whyTitle')}</div>
            <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 5 }}>
              {explain.reasons.map((r, i) => (
                <li key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 12, color: 'var(--color-muted)' }}>
                  <i className="pi pi-info-circle" style={{ fontSize: 11, color: 'var(--color-primary, #2563eb)', marginTop: 3 }} />
                  <span>{t(REASON_KEY[r.code], { fields: (r.fields ?? []).join(', ') })}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
