'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { listEnrollments, type EnrollmentRow } from '@/lib/api/beneficiary-case';

interface Props {
  beneficiaryId: string;
  canWrite: boolean;
  /** Called when the user clicks a row to navigate to its center tab. */
  onSelectEnrollment: (enrollmentId: string) => void;
  /** Opens the add-center enrollment modal (state-driven, no route). */
  onAddCenter: () => void;
}

export function EnrollmentsTab({ beneficiaryId, canWrite, onSelectEnrollment, onAddCenter }: Props) {
  const t = useTranslations('case.enrollmentsOverview');
  const locale = useLocale();
  const [rows, setRows] = useState<EnrollmentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const data = await listEnrollments(beneficiaryId);
      setRows(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [beneficiaryId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <div style={S.root}>
      <div style={S.titleRow}>
        <h3 style={S.title}>{t('title')}</h3>
        {canWrite && (
          <button type="button" onClick={onAddCenter} style={S.addBtn}>
            <i className="pi pi-plus" aria-hidden style={{ fontSize: 12 }} />
            {t('addCenter')}
          </button>
        )}
      </div>

      {error && <p style={S.error}>{error}</p>}

      {rows.length === 0 ? (
        <p style={S.empty}>{t('empty')}</p>
      ) : (
        <ul style={S.list}>
          {rows.map((r) => {
            const centerName =
              (r.center.nameTranslations as Record<string, string> | null)?.[locale] ??
              r.center.name;
            const isOpen = r.status === 'open';

            return (
              <li key={r.id} style={{ ...S.item, opacity: isOpen ? 1 : 0.65 }}>
                <div style={S.itemLeft}>
                  {r.center.icon && (
                    <i
                      className={r.center.icon}
                      aria-hidden
                      style={{ color: r.center.color ?? 'var(--color-primary)', fontSize: 16 }}
                    />
                  )}
                  <div style={S.itemMeta}>
                    <span style={S.centerName}>{centerName}</span>
                    <span style={S.enrolledOn}>
                      {t('enrolledOn')} {new Date(r.enrolledAt).toLocaleDateString(locale)}
                    </span>
                  </div>
                </div>
                <div style={S.itemRight}>
                  <span
                    style={{
                      ...S.statusPill,
                      background: isOpen ? 'var(--color-success-soft,#dcfce7)' : 'var(--color-surface-3,#f1f5f9)',
                      color: isOpen ? 'var(--color-success,#16a34a)' : 'var(--color-muted)',
                    }}
                  >
                    {isOpen ? t('statusOpen') : t('statusClosed')}
                  </span>
                  <button
                    type="button"
                    style={S.viewBtn}
                    onClick={() => onSelectEnrollment(r.id)}
                  >
                    {t('viewDetails')} →
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 14 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--color-fg,#0f172a)' },
  addBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 12px',
    borderRadius: 6,
    border: '1px solid var(--color-primary)',
    background: 'transparent',
    color: 'var(--color-primary)',
    fontSize: 13,
    fontWeight: 600,
    textDecoration: 'none',
    cursor: 'pointer',
  },
  error: { margin: 0, fontSize: 13, color: 'var(--color-danger,#dc2626)' },
  empty: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  item: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: '10px 14px',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    background: 'var(--color-surface,#fff)',
  },
  itemLeft: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 },
  itemMeta: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 },
  centerName: { fontSize: 14, fontWeight: 600, color: 'var(--color-fg,#0f172a)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  enrolledOn: { fontSize: 12, color: 'var(--color-muted)' },
  itemRight: { display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 },
  statusPill: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '2px 8px',
    borderRadius: 99,
    fontSize: 11,
    fontWeight: 600,
  },
  viewBtn: {
    background: 'none',
    border: 'none',
    padding: '2px 4px',
    cursor: 'pointer',
    fontSize: 12,
    color: 'var(--color-primary)',
    fontWeight: 600,
  },
};
