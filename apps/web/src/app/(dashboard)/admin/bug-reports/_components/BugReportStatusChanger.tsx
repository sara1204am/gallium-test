'use client';

import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { Toast } from 'primereact/toast';
import { ConfirmDialog as PDConfirmDialog } from 'primereact/confirmdialog';
import { BUG_REPORT_ALLOWED_TRANSITIONS, type BugReportStatus } from '@ga10/shared';

const STATUS_COLORS: Record<string, string> = {
  open: '#3b82f6',
  in_progress: '#d97706',
  resolved: '#16a34a',
  closed: '#6b7280',
  escalated: '#7c3aed',
};

interface Props {
  bugReportId: string;
  currentStatus: string;
  onStatusChanged: () => void;
}

export default function BugReportStatusChanger({
  bugReportId,
  currentStatus,
  onStatusChanged,
}: Props) {
  const t = useTranslations('adminBugReports');
  const toast = useRef<Toast>(null);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  const options = useMemo(() => {
    const allowed =
      (BUG_REPORT_ALLOWED_TRANSITIONS as Record<string, readonly string[]>)[currentStatus] ?? [];
    return allowed.map((s) => ({ label: t(`status.${s}`), value: s }));
  }, [currentStatus, t]);

  const currentLabel = t(`status.${currentStatus}`);
  const currentColor = STATUS_COLORS[currentStatus] ?? '#6b7280';

  function handleChange(newStatus: string) {
    setPendingStatus(newStatus);
    setShowConfirm(true);
  }

  async function confirmChange() {
    if (!pendingStatus) return;
    setLoading(true);
    try {
      const csrf = document.cookie
        .split(';')
        .find((c) => c.trim().startsWith('zn45_csrf='))
        ?.split('=')[1];

      const res = await fetch(`/api/admin/bug-reports/${bugReportId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({ status: pendingStatus }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error?.message ?? 'Failed');
      }

      toast.current?.show({
        severity: 'success',
        summary: t('statusChanger.success'),
        life: 3000,
      });
      onStatusChanged();
    } catch {
      toast.current?.show({
        severity: 'error',
        summary: t('statusChanger.error'),
        life: 5000,
      });
    } finally {
      setLoading(false);
      setShowConfirm(false);
      setPendingStatus(null);
    }
  }

  return (
    <>
      <Toast ref={toast} />
      <ConfirmDialog
        visible={showConfirm}
        onHide={() => setShowConfirm(false)}
        message={
          pendingStatus
            ? t('statusChanger.confirmMessage', {
                from: t(`status.${currentStatus}`),
                to: t(`status.${pendingStatus}`),
              })
            : ''
        }
        header={t('statusChanger.confirmTitle')}
        icon="pi pi-exclamation-triangle"
        acceptLabel="Sí"
        rejectLabel="No"
        accept={confirmChange}
        reject={() => {
          setShowConfirm(false);
          setPendingStatus(null);
        }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>
          {t('statusChanger.change')}:
        </span>
        <Dropdown
          value={currentStatus}
          options={options}
          onChange={(e) => handleChange(e.value as string)}
          placeholder={currentLabel}
          style={{ minWidth: 160 }}
          panelStyle={{ minWidth: 160 }}
          valueTemplate={(option) => {
            if (!option) return currentLabel;
            return (
              <span
                style={{
                  display: 'inline-block',
                  padding: '2px 10px',
                  borderRadius: 12,
                  fontSize: 13,
                  fontWeight: 500,
                  background: currentColor,
                  color: '#fff',
                }}
              >
                {currentLabel}
              </span>
            );
          }}
          itemTemplate={(option) => (
            <span
              style={{
                display: 'inline-block',
                padding: '2px 10px',
                borderRadius: 12,
                fontSize: 13,
                fontWeight: 500,
                background: STATUS_COLORS[option.value] ?? '#6b7280',
                color: '#fff',
              }}
            >
              {option.label}
            </span>
          )}
        />
      </div>
    </>
  );
}
