'use client';

// Form Engine — ExportDialog.
//
// Modal dialog that lets admin users configure and trigger a CSV/XLSX export of
// form responses. The trigger runs through a TanStack Query mutation (no raw
// `fetch`); it handles both the sync path (<500 rows → immediate rowCount) and
// the async path (≥500 rows → jobId polling via the export-job download client).

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { Calendar } from 'primereact/calendar';
import { AppDialog } from '@/components/ui/AppDialog';
import { Dropdown } from 'primereact/dropdown';
import { RadioButton } from 'primereact/radiobutton';
import { useToast } from '@/context/ToastContext';
import type { Nullable } from 'primereact/ts-helpers';
import {
  type ExportResponsesFilters,
  exportFormResponses,
  getExportJobDownload,
} from '@/lib/api/form-engine';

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
  const toast = useToast();

  const [format, setFormat] = useState<Format>('csv');
  const [from, setFrom] = useState<Nullable<Date>>(null);
  const [to, setTo] = useState<Nullable<Date>>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');

  const showToast = useCallback(
    (severity: 'success' | 'info' | 'error', detail: string) => {
      if (severity === 'success') toast.success('', detail);
      else if (severity === 'error') toast.error('', detail);
      else toast.info('', detail);
    },
    [toast],
  );

  const pollForDownload = useCallback(
    async (jobId: string) => {
      for (let attempts = 0; attempts < MAX_POLL_ATTEMPTS; attempts += 1) {
        try {
          const { downloadUrl } = await getExportJobDownload(jobId);
          if (downloadUrl) {
            showToast('success', t('ready'));
            window.location.href = downloadUrl;
            return;
          }
        } catch {
          showToast('error', t('failed'));
          return;
        }
        // Job not ready yet — wait and retry.
        await new Promise<void>((resolve) => {
          setTimeout(resolve, POLL_INTERVAL_MS);
        });
      }
      showToast('error', t('failed'));
    },
    [showToast, t],
  );

  const exportMutation = useMutation({
    mutationFn: () => {
      const filters: ExportResponsesFilters = {};
      if (from) filters.from = from.toISOString();
      if (to) filters.to = to.toISOString();
      if (statusFilter) filters.status = statusFilter;
      return exportFormResponses(formId, {
        format,
        filters: Object.keys(filters).length > 0 ? filters : undefined,
      });
    },
    onSuccess: (result) => {
      if (result.sync) {
        showToast('success', `${t('ready')} (${result.rowCount} rows)`);
        onHide();
      } else {
        showToast('info', t('queued'));
        onHide();
        // Fire and forget — toast fires again when the download URL is ready.
        void pollForDownload(result.jobId);
      }
    },
    onError: () => {
      showToast('error', t('failed'));
    },
  });

  const loading = exportMutation.isPending;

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
        onClick={() => exportMutation.mutate()}
        loading={loading}
        disabled={loading}
      />
    </div>
  );

  return (
    <AppDialog
      visible={visible}
      onHide={onHide}
      header={t('title')}
      footer={footer}
      className="fe-export-dialog"
      style={{ width: '480px' }}
      dismissableMask
      transitionOptions={{ disabled: true } as object}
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
    </AppDialog>
  );
}
