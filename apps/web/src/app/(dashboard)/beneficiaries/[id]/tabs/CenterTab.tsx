'use client';

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import {
  closeEnrollment,
  listEnrollmentEvents,
  reenroll,
  type EnrollmentEventRow,
  type EnrollmentRow,
} from '@/lib/api/beneficiary-case';
import { useCatalogs } from '@/hooks/useCatalogs';
import { useToast } from '@/context/ToastContext';
import { LogActivityDialog } from '@/components/beneficiaries/LogActivityDialog';

// ── Types ──────────────────────────────────────────────────────────────────────

interface Props {
  beneficiaryId: string;
  /** Display name used to pre-fill the locked beneficiary chip in LogActivityDialog. */
  beneficiaryName?: string;
  enrollmentId: string;
  enrollment: EnrollmentRow;
  canWrite: boolean;
  onChanged: () => void;
}

// ── Component ──────────────────────────────────────────────────────────────────

export function CenterTab({ beneficiaryId, beneficiaryName, enrollmentId, enrollment, canWrite, onChanged }: Props) {
  const t = useTranslations('case.centerTab');
  const tKind = useTranslations('case.logActivityDialog');
  const locale = useLocale();
  const toast = useToast();

  // ── Activity feed ────────────────────────────────────────────────────────────
  const [events, setEvents] = useState<EnrollmentEventRow[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const reloadEvents = useCallback(async () => {
    try {
      const rows = await listEnrollmentEvents(beneficiaryId, enrollmentId);
      setEvents(rows);
      setEventsError(null);
    } catch (err) {
      setEventsError(err instanceof Error ? err.message : String(err));
    }
  }, [beneficiaryId, enrollmentId]);

  useEffect(() => {
    void reloadEvents();
  }, [reloadEvents]);

  // ── CLOSURE_REASON catalog ───────────────────────────────────────────────────
  const { byCode: catalogs } = useCatalogs(['CLOSURE_REASON', 'ENROLLMENT_REASON']);

  const closureReasonOptions = useMemo(() => {
    const items = catalogs['CLOSURE_REASON'] ?? [];
    return items.map((it) => ({
      value: it.code,
      label: (it.labelTranslations as Record<string, string> | null)?.[locale] ?? it.label ?? it.code,
    }));
  }, [catalogs, locale]);

  const enrollmentReasonLabel = useMemo(() => {
    if (!enrollment.enrollmentReasonCode) return null;
    const items = catalogs['ENROLLMENT_REASON'] ?? [];
    const item = items.find((i) => i.code === enrollment.enrollmentReasonCode);
    if (!item) return enrollment.enrollmentReasonCode;
    return (item.labelTranslations as Record<string, string> | null)?.[locale] ?? item.label ?? item.code;
  }, [catalogs, enrollment.enrollmentReasonCode, locale]);

  const closureReasonLabel = useMemo(() => {
    if (!enrollment.closureReasonCode) return null;
    const items = catalogs['CLOSURE_REASON'] ?? [];
    const item = items.find((i) => i.code === enrollment.closureReasonCode);
    if (!item) return enrollment.closureReasonCode;
    return (item.labelTranslations as Record<string, string> | null)?.[locale] ?? item.label ?? item.code;
  }, [catalogs, enrollment.closureReasonCode, locale]);

  // ── a11y ids ─────────────────────────────────────────────────────────────────
  const closureReasonId = useId();

  // ── Action state ─────────────────────────────────────────────────────────────
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [selectedClosureReason, setSelectedClosureReason] = useState<string | null>(null);
  const [showLogForm, setShowLogForm] = useState(false);

  const handleClose = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await closeEnrollment(beneficiaryId, enrollmentId, selectedClosureReason ?? undefined);
      setShowCloseConfirm(false);
      setSelectedClosureReason(null);
      toast.success(t('closed'));
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      toast.error(t('closeFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleReenroll = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await reenroll(beneficiaryId, enrollmentId);
      toast.success(t('reenrolled'));
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      toast.error(t('reenrollFailed'));
    } finally {
      setBusy(false);
    }
  };

  // ── Derived display values ───────────────────────────────────────────────────
  const centerName = useMemo(() => {
    const translations = enrollment.center.nameTranslations as Record<string, string> | null;
    return translations?.[locale] ?? enrollment.center.name;
  }, [enrollment.center, locale]);

  const isOpen = enrollment.status === 'open';

  return (
    <div style={S.root}>
      {/* ── Header row ── */}
      <div style={{ ...S.header, borderLeftColor: enrollment.center.color ?? 'var(--color-primary)' }}>
        <div style={S.headerLeft}>
          {enrollment.center.icon && (
            <span style={{ ...S.centerIcon, color: enrollment.center.color ?? 'var(--color-primary)' }}>
              <i className={enrollment.center.icon} aria-hidden />
            </span>
          )}
          <h2 style={S.centerName}>{centerName}</h2>
        </div>
        <span
          style={{
            ...S.statusPill,
            background: isOpen ? 'var(--color-success-soft, #dcfce7)' : 'var(--color-surface-3, #f1f5f9)',
            color: isOpen ? 'var(--color-success, #16a34a)' : 'var(--color-muted)',
          }}
        >
          {isOpen ? t('statusOpen') : t('statusClosed')}
        </span>
      </div>

      {/* ── Service chips ── */}
      {enrollment.services.length > 0 && (
        <div style={S.section}>
          <p style={S.sectionLabel}>{t('services')}</p>
          <div style={S.chips}>
            {enrollment.services.map((svc) => {
              const svcName =
                (svc.nameTranslations as Record<string, string> | null)?.[locale] ?? svc.name;
              return (
                <span key={svc.id} style={S.chip}>
                  {svc.color && (
                    <span
                      style={{
                        display: 'inline-block',
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: svc.color,
                        marginRight: 5,
                        flexShrink: 0,
                      }}
                    />
                  )}
                  {svcName}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Enrollment metadata ── */}
      <div style={S.section}>
        <dl style={S.dl}>
          <div style={S.dlRow}>
            <dt style={S.dt}>{t('enrolledOn')}</dt>
            <dd style={S.dd}>{new Date(enrollment.enrolledAt).toLocaleDateString(locale)}</dd>
          </div>
          {enrollment.enrolledBy && (
            <div style={S.dlRow}>
              <dt style={S.dt}>{t('enrolledBy')}</dt>
              <dd style={S.dd}>{enrollment.enrolledBy}</dd>
            </div>
          )}
          {enrollmentReasonLabel && (
            <div style={S.dlRow}>
              <dt style={S.dt}>{t('enrollmentReason')}</dt>
              <dd style={S.dd}>{enrollmentReasonLabel}</dd>
            </div>
          )}
          {enrollment.recommendedBy && (
            <div style={S.dlRow}>
              <dt style={S.dt}>{t('recommendedBy')}</dt>
              <dd style={S.dd}>{enrollment.recommendedBy}</dd>
            </div>
          )}
          {enrollment.notes && (
            <div style={S.dlRow}>
              <dt style={S.dt}>{t('notes')}</dt>
              <dd style={{ ...S.dd, whiteSpace: 'pre-wrap' }}>{enrollment.notes}</dd>
            </div>
          )}
          {enrollment.closedAt && (
            <div style={S.dlRow}>
              <dt style={S.dt}>{t('closedOn')}</dt>
              <dd style={S.dd}>{new Date(enrollment.closedAt).toLocaleDateString(locale)}</dd>
            </div>
          )}
          {closureReasonLabel && (
            <div style={S.dlRow}>
              <dt style={S.dt}>{t('closureReason')}</dt>
              <dd style={S.dd}>{closureReasonLabel}</dd>
            </div>
          )}
        </dl>
      </div>

      {/* ── Actions ── */}
      {canWrite && (
        <div style={S.section}>
          {actionError && <p style={S.error}>{actionError}</p>}

          {isOpen && !showCloseConfirm && (
            <Button
              label={t('actionClose')}
              icon="pi pi-times-circle"
              severity="danger"
              outlined
              size="small"
              onClick={() => setShowCloseConfirm(true)}
              disabled={busy}
            />
          )}

          {isOpen && showCloseConfirm && (
            <div style={S.confirmBox}>
              <p style={S.confirmTitle}>{t('confirmClose')}</p>
              <p style={{ ...S.confirmBody }}>{t('confirmCloseBody')}</p>
              <div style={S.field}>
                <label htmlFor={closureReasonId} style={S.fieldLabel}>{t('closureReasonLabel')}</label>
                <Dropdown
                  inputId={closureReasonId}
                  value={selectedClosureReason}
                  options={closureReasonOptions}
                  onChange={(e) => setSelectedClosureReason(e.value as string | null)}
                  placeholder={t('closureReasonPlaceholder')}
                  showClear
                  style={{ width: '100%', fontSize: 13 }}
                  disabled={busy}
                />
              </div>
              <div style={S.confirmActions}>
                <Button
                  label={busy ? t('closing') : t('confirmCloseYes')}
                  severity="danger"
                  size="small"
                  loading={busy}
                  disabled={busy}
                  onClick={() => void handleClose()}
                />
                <Button
                  label={t('confirmCloseNo')}
                  severity="secondary"
                  outlined
                  size="small"
                  disabled={busy}
                  onClick={() => { setShowCloseConfirm(false); setSelectedClosureReason(null); }}
                />
              </div>
            </div>
          )}

          {!isOpen && (
            <Button
              label={busy ? t('reenrolling') : t('actionReenroll')}
              icon="pi pi-refresh"
              size="small"
              loading={busy}
              disabled={busy}
              onClick={() => void handleReenroll()}
            />
          )}
        </div>
      )}

      {/* ── Activity feed ── */}
      <div style={S.section}>
        <div style={S.activityHeader}>
          <p style={S.sectionLabel}>{t('activity')}</p>
          {canWrite && isOpen && !showLogForm && (
            <button
              type="button"
              style={S.addActivityBtn}
              onClick={() => setShowLogForm(true)}
            >
              {t('addActivity')}
            </button>
          )}
        </div>

        <LogActivityDialog
          visible={showLogForm && isOpen && canWrite}
          lockBeneficiary={{ id: beneficiaryId, name: beneficiaryName ?? beneficiaryId }}
          lockCenterId={enrollment.centerId}
          enrollmentId={enrollmentId}
          onLogged={() => {
            setShowLogForm(false);
            void reloadEvents();
          }}
          onCancel={() => setShowLogForm(false)}
        />

        {eventsError && (
          <p style={S.error}>{t('errorLoad', { detail: eventsError })}</p>
        )}

        {events.length === 0 && !eventsError ? (
          <p style={S.emptyText}>{t('activityEmpty')}</p>
        ) : events.length > 0 ? (
          <div style={S.tableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>{t('activityDate')}</th>
                  <th style={S.th}>{t('activityName')}</th>
                  <th style={{ ...S.th, textAlign: 'right' }}>{t('activityHours')}</th>
                  <th style={S.th}>{t('activityKind')}</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.id} style={S.tr}>
                    <td style={S.td}>{new Date(ev.eventDate).toLocaleDateString(locale)}</td>
                    <td style={S.td}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {ev.activity.icon && <i className={ev.activity.icon} aria-hidden style={{ color: ev.activity.color ?? undefined }} />}
                        {ev.activity.name}
                      </span>
                    </td>
                    <td style={{ ...S.td, textAlign: 'right' }}>{ev.hours}</td>
                    <td style={{ ...S.td, color: 'var(--color-muted)' }}>
                      {ev.hoursKind === 'direct' ? tKind('kindDirect') : tKind('kindIndirect')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 20 },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    justifyContent: 'space-between',
    padding: '14px 16px',
    borderRadius: 10,
    border: '1px solid var(--color-border)',
    borderLeft: '4px solid',
    background: 'var(--color-surface, #fff)',
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: 10 },
  centerIcon: { fontSize: 20 },
  centerName: { margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--color-fg, #0f172a)' },
  statusPill: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '3px 10px',
    borderRadius: 99,
    fontSize: 12,
    fontWeight: 600,
    flexShrink: 0,
  },
  section: {
    padding: '14px 16px',
    borderRadius: 10,
    border: '1px solid var(--color-border)',
    background: 'var(--color-surface, #fff)',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  sectionLabel: { margin: 0, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-muted)' },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '4px 10px',
    borderRadius: 99,
    border: '1px solid var(--color-border)',
    fontSize: 12,
    fontWeight: 500,
    color: 'var(--color-fg-2, #334155)',
    background: 'var(--color-surface-2, #f8fafc)',
  },
  dl: { margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  dlRow: { display: 'flex', gap: 12, alignItems: 'flex-start' },
  dt: { minWidth: 160, fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', flexShrink: 0 },
  dd: { margin: 0, fontSize: 13, color: 'var(--color-fg-2, #334155)' },
  confirmBox: {
    padding: '14px 16px',
    borderRadius: 8,
    border: '1px solid var(--color-danger-border, #fca5a5)',
    background: 'var(--color-danger-soft, #fef2f2)',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  confirmTitle: { margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--color-danger, #dc2626)' },
  confirmBody: { margin: 0, fontSize: 13, color: 'var(--color-fg-2, #334155)' },
  confirmActions: { display: 'flex', gap: 8 },
  field: { display: 'flex', flexDirection: 'column', gap: 5 },
  fieldLabel: { fontSize: 12, fontWeight: 600, color: 'var(--color-fg-2, #334155)' },
  error: { margin: 0, fontSize: 13, color: 'var(--color-danger, #dc2626)' },
  activityHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  addActivityBtn: {
    padding: '4px 10px',
    borderRadius: 6,
    border: '1px solid var(--color-primary)',
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
    background: 'transparent',
    color: 'var(--color-primary)',
  },
  emptyText: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  tableWrap: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: {
    padding: '6px 10px',
    textAlign: 'left',
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: 'var(--color-muted)',
    borderBottom: '1px solid var(--color-border)',
  },
  tr: { borderBottom: '1px solid var(--color-border-soft, #f1f5f9)' },
  td: { padding: '8px 10px', color: 'var(--color-fg-2, #334155)', verticalAlign: 'middle' },
};
