'use client';

// Form Engine — ExportDialog.
//
// Modal dialog that lets admin users configure and trigger a CSV/XLSX export of
// form responses. Handles both the sync path (<500 rows → immediate rowCount)
// and the async path (≥500 rows → jobId polling via GET /export-jobs/[id]/download).

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Calendar } from 'primereact/calendar';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { RadioButton } from 'primereact/radiobutton';
import { Toast } from 'primereact/toast';
import type { Nullable } from 'primereact/ts-helpers';

export interface ExportDialogProps {
  visible: boolean;
  onHide: () => void;
  formId: string;
}

type Format = 'csv' | 'xlsx';
type StatusFilter = 'submitted' | 'draft' | '';

const STATUS_OPTIONS: Array<{ label: string; value: string }> = [
  { label: 'All', value: '' },
  { label: 'Submitted', value: 'submitted' },
  { label: 'Draft', value: 'draft' },
];

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 20; // 60 s max

export function ExportDialog({ visible, onHide, formId }: ExportDialogProps) {
  const t = useTranslations('formEngine.export');
  const toastRef = useRef<Toast>(null);

  const [format, setFormat] = useState<Format>('csv');
  const [from, setFrom] = useState<Nullable<Date>>(null);
  const [to, setTo] = useState<Nullable<Date>>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [loading, setLoading] = useState(false);

  const showToast = useCallback(
    (severity: 'success' | 'info' | 'error', detail: string) => {
      toastRef.current?.show({ severity, detail, life: 6000 });
    },
    [],
  );

  const pollForDownload = useCallback(
    async (jobId: string) => {
      let attempts = 0;
      const poll = async (): Promise<void> => {
        if (attempts >= MAX_POLL_ATTEMPTS) {
          showToast('error', t('failed'));
          return;
        }
        attempts += 1;
        try {
          const res = await fetch(
            `/api/form-engine/export-jobs/${encodeURIComponent(jobId)}/download`,
          );
          if (res.ok) {
            const data = (await res.json()) as { downloadUrl: string };
            if (data.downloadUrl) {
              showToast('success', t('ready'));
              window.location.href = data.downloadUrl;
              return;
            }
          }
          // Job not ready yet — retry
          await new Promise<void>((resolve) => {
            setTimeout(resolve, POLL_INTERVAL_MS);
          });
          return poll();
        } catch {
          showToast('error', t('failed'));
        }
      };
      await poll();
    },
    [showToast, t],
  );

  const handleDownload = useCallback(async () => {
    setLoading(true);
    try {
      const filters: Record<string, string> = {};
      if (from) filters.from = from.toISOString();
      if (to) filters.to = to.toISOString();
      if (statusFilter) filters.status = statusFilter;

      const res = await fetch(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/responses/export`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            format,
            filters: Object.keys(filters).length > 0 ? filters : undefined,
          }),
        },
      );

      if (!res.ok) {
        showToast('error', t('failed'));
        return;
      }

      const data = (await res.json()) as
        | { sync: true; rowCount: number }
        | { sync: false; jobId: string };

      if (data.sync) {
        showToast('success', `${t('ready')} (${data.rowCount} rows)`);
        onHide();
      } else {
        showToast('info', t('queued'));
        onHide();
        // Fire and forget — toast will fire again when download URL is ready
        void pollForDownload(data.jobId);
      }
    } catch {
      showToast('error', t('failed'));
    } finally {
      setLoading(false);
    }
  }, [format, from, to, statusFilter, formId, onHide, pollForDownload, showToast, t]);

  const footer = (
    <div className="fe-export-dialog-footer">
      <Button
        label={t('cancel')}
        severity="secondary"
        text
        onClick={onHide}
        disabled={loading}
      />
      <Button
        label={t('download')}
        icon="pi pi-download"
        onClick={handleDownload}
        loading={loading}
        disabled={loading}
      />
    </div>
  );

  return (
    <>
      <Toast ref={toastRef} position="top-right" />
      <Dialog
        visible={visible}
        onHide={onHide}
        header={t('title')}
        footer={footer}
        className="fe-export-dialog"
        style={{ width: '480px' }}
        dismissableMask
        draggable={false}
        resizable={false}
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-expect-error PrimeReact CSSTransitionProps type mismatch — runtime works fine
        transitionOptions={{ disabled: true }}
      >
        <div className="fe-export-dialog-body">
          {/* Format */}
          <section className="fe-export-section">
            <h4 className="fe-export-section-label">{t('format')}</h4>
            <div className="fe-export-radio-group">
              <label className="fe-export-radio-label">
                <RadioButton
                  inputId="fe-export-fmt-csv"
                  value="csv"
                  checked={format === 'csv'}
                  onChange={() => setFormat('csv')}
                />
                <span>{t('csv')}</span>
              </label>
              <label className="fe-export-radio-label">
                <RadioButton
                  inputId="fe-export-fmt-xlsx"
                  value="xlsx"
                  checked={format === 'xlsx'}
                  onChange={() => setFormat('xlsx')}
                />
                <span>{t('xlsx')}</span>
              </label>
            </div>
          </section>

          {/* Date range */}
          <section className="fe-export-section">
            <h4 className="fe-export-section-label">{t('dateRange')}</h4>
            <div className="fe-export-date-row">
              <span className="fe-export-date-hint">{t('from')}</span>
              <Calendar
                value={from}
                onChange={(e) => setFrom(e.value ?? null)}
                showIcon
                dateFormat="yy-mm-dd"
                maxDate={to ?? undefined}
                placeholder="YYYY-MM-DD"
                inputId="fe-export-from"
              />
              <span className="fe-export-date-hint">{t('to')}</span>
              <Calendar
                value={to}
                onChange={(e) => setTo(e.value ?? null)}
                showIcon
                dateFormat="yy-mm-dd"
                minDate={from ?? undefined}
                placeholder="YYYY-MM-DD"
                inputId="fe-export-to"
              />
            </div>
          </section>

          {/* Status filter */}
          <section className="fe-export-section">
            <h4 className="fe-export-section-label">{t('status')}</h4>
            <Dropdown
              value={statusFilter}
              options={STATUS_OPTIONS}
              onChange={(e) => setStatusFilter(e.value as StatusFilter)}
              className="fe-export-status-dropdown"
              inputId="fe-export-status"
            />
          </section>
        </div>
      </Dialog>
    </>
  );
}
