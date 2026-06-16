'use client';

// "Archive & delete logs by date range" modal. Destructive flow:
//   pick a date range → preview impact count → name the archive file → give a
//   reason → confirm. On success the rows are archived to a downloadable file
//   and then permanently deleted; we render a success view with the count and a
//   download link before closing.
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Calendar } from 'primereact/calendar';
import { AppDialog } from '@/components/ui/AppDialog';
import { useToast } from '@/context/ToastContext';
import { ApiError } from '@/lib/api/auth';
import { useArchiveDeleteLogs } from '@/lib/api/admin-logs';
import { LOG_SOURCES, defaultArchiveName } from './log-sources';

const ERROR_CODES = ['no_rows_in_range', 'range_too_large', 'forbidden', 'http_error'] as const;
type ErrorCode = (typeof ERROR_CODES)[number];

function mapErrorCode(code: string, status?: number): ErrorCode {
  if (status === 403) return 'forbidden';
  return (ERROR_CODES as readonly string[]).includes(code) ? (code as ErrorCode) : 'http_error';
}

interface SuccessState {
  count: number;
  fileName: string;
  downloadUrl: string;
}

export function ArchiveDeleteModal({
  tab,
  sourceLabel,
  onClose,
}: {
  tab: string;
  sourceLabel: string;
  onClose: () => void;
}) {
  const t = useTranslations('adminLogs.archive');
  const toast = useToast();
  const source = LOG_SOURCES[tab];
  const model = source?.model ?? tab;

  const [from, setFrom] = useState<Date | null>(null);
  const [to, setTo] = useState<Date | null>(null);
  const [fileName, setFileName] = useState(() => defaultArchiveName(model, new Date()));
  const [reason, setReason] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessState | null>(null);

  const mutation = useArchiveDeleteLogs();
  const pending = mutation.isPending;

  const rangeValid = !!from && !!to && from <= to;

  // Impact preview: when both dates are set and valid, debounce a probe to the
  // source's list endpoint and read `.total` (some sources omit it → hide).
  useEffect(() => {
    if (!source || !rangeValid || !from || !to) {
      setCount(null);
      return;
    }
    let cancelled = false;
    const fromISO = from.toISOString();
    const toISO = to.toISOString();
    const handle = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/admin/logs/${source.endpoint}?from=${encodeURIComponent(fromISO)}&to=${encodeURIComponent(toISO)}&limit=1`,
          { credentials: 'include' },
        );
        const text = await res.text();
        let body: unknown = null;
        if (text) {
          try {
            body = JSON.parse(text);
          } catch {
            body = null;
          }
        }
        if (cancelled) return;
        const total = (body as { total?: number } | null)?.total;
        setCount(typeof total === 'number' ? total : null);
      } catch {
        if (!cancelled) setCount(null);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [source, rangeValid, from, to]);

  const confirmDisabled = useMemo(
    () => !rangeValid || reason.trim().length < 3 || pending || count === 0,
    [rangeValid, reason, pending, count],
  );

  const handleFileNameBlur = () => {
    const trimmed = fileName.trim();
    if (trimmed && !trimmed.toLowerCase().endsWith('.json')) {
      setFileName(`${trimmed}.json`);
    }
  };

  const handleConfirm = async () => {
    if (!source || !from || !to || !rangeValid) return;
    setError(null);
    try {
      const res = await mutation.mutateAsync({
        model: source.model,
        moduleId: source.moduleId,
        from: from.toISOString(),
        to: to.toISOString(),
        fileName: fileName.trim(),
        reason: reason.trim(),
      });
      toast.success(t('successTitle'), t('successDetail', { count: res.deletedCount, fileName: res.fileName }));
      setSuccess({ count: res.deletedCount, fileName: res.fileName, downloadUrl: res.downloadUrl });
    } catch (err) {
      const code = err instanceof ApiError ? mapErrorCode(err.code, err.status) : 'http_error';
      setError(t(`errors.${code}`));
      toast.error(t(`errors.${code}`));
    }
  };

  return (
    <AppDialog
      visible
      onHide={onClose}
      style={{ width: '34rem' }}
      header={<span style={{ fontSize: 16, fontWeight: 600 }}>{t('title')}</span>}
      // While the purge runs, lock the dialog: no X, no Escape, no mask-dismiss.
      closable={!pending}
      closeOnEscape={!pending}
      dismissableMask={!pending}
    >
      {success ? (
        <SuccessView success={success} onClose={onClose} />
      ) : (
        <div style={styles.body}>
          <div style={styles.banner}>
            <i className="pi pi-exclamation-triangle" aria-hidden />
            <span>
              <b style={{ display: 'block', marginBottom: 2 }}>{sourceLabel}</b>
              {t('warning')}
            </span>
          </div>

          <div style={styles.row}>
            <label style={styles.field}>
              <span style={styles.fieldLabel}>{t('from')}</span>
              <Calendar
                value={from}
                onChange={(e) => setFrom((e.value as Date | null) ?? null)}
                dateFormat="yy-mm-dd"
                showIcon
                readOnlyInput
                maxDate={to ?? undefined}
              />
            </label>
            <label style={styles.field}>
              <span style={styles.fieldLabel}>{t('to')}</span>
              <Calendar
                value={to}
                onChange={(e) => setTo((e.value as Date | null) ?? null)}
                dateFormat="yy-mm-dd"
                showIcon
                readOnlyInput
                minDate={from ?? undefined}
              />
            </label>
          </div>

          {rangeValid && count !== null ? (
            count === 0 ? (
              <p style={styles.countMuted}>{t('impact', { count: 0 })}</p>
            ) : (
              <p style={styles.count}>{t('impact', { count })}</p>
            )
          ) : null}

          <label style={styles.field}>
            <span style={styles.fieldLabel}>{t('fileName')}</span>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              onBlur={handleFileNameBlur}
              style={styles.input}
            />
          </label>

          <label style={styles.field}>
            <span style={styles.fieldLabel}>{t('reason')}</span>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('reasonPlaceholder')}
              style={styles.textarea}
            />
          </label>

          {error ? <p style={styles.error}>{error}</p> : null}

          <div style={styles.footer}>
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              style={{ ...btnSecondary, ...(pending ? disabledStyle : {}) }}
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={confirmDisabled}
              style={{ ...btnDanger, ...(confirmDisabled ? disabledStyle : {}) }}
            >
              {pending ? (
                <>
                  <i className="pi pi-spinner pi-spin" style={{ fontSize: 13, marginRight: 6 }} aria-hidden />
                  {t('deleting')}
                </>
              ) : (
                t('confirm')
              )}
            </button>
          </div>
        </div>
      )}
    </AppDialog>
  );
}

function SuccessView({ success, onClose }: { success: SuccessState; onClose: () => void }) {
  const t = useTranslations('adminLogs.archive');
  return (
    <div style={styles.body}>
      <div style={styles.successHead}>
        <i className="pi pi-check-circle" style={{ fontSize: 18, color: 'var(--color-success, #15803d)' }} aria-hidden />
        <span style={{ fontWeight: 600 }}>{t('successTitle')}</span>
      </div>
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
        {t('successDetail', { count: success.count, fileName: success.fileName })}
      </p>
      <div style={styles.footer}>
        <a href={success.downloadUrl} target="_blank" rel="noopener noreferrer" style={btnDownload}>
          <i className="pi pi-download" style={{ fontSize: 13 }} aria-hidden />
          {t('download')}
        </a>
        <button type="button" onClick={onClose} style={btnSecondary}>
          {t('done')}
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  body: { display: 'flex', flexDirection: 'column', gap: 14 },
  sourceLabel: { fontSize: 13, fontWeight: 600, color: 'var(--color-fg)' },
  warningLine: { fontSize: 12, color: 'var(--color-muted)', marginTop: 2, lineHeight: 1.45 },
  banner: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 8,
    padding: '10px 12px',
    fontSize: 12.5,
    lineHeight: 1.45,
    color: 'var(--color-danger, #b91c1c)',
    background: 'var(--color-danger-soft, #fef2f2)',
    border: '1px solid var(--color-danger, #b91c1c)',
    borderRadius: 6,
  },
  row: { display: 'flex', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, flex: 1 },
  fieldLabel: { color: 'var(--color-muted)' },
  input: { padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 4, fontSize: 13 },
  textarea: {
    padding: '6px 8px',
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    fontSize: 13,
    fontFamily: 'inherit',
    resize: 'vertical',
  },
  count: { margin: 0, fontSize: 13, fontWeight: 500, color: 'var(--color-fg)' },
  countMuted: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  error: { margin: 0, fontSize: 12, color: 'var(--color-danger, #b91c1c)' },
  footer: { display: 'flex', justifyContent: 'flex-end', gap: 8, alignItems: 'center' },
  successHead: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 },
};

const btnSecondary: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--color-border)',
  borderRadius: 4,
  padding: '6px 12px',
  fontSize: 13,
  cursor: 'pointer',
};

const btnDanger: React.CSSProperties = {
  background: '#b91c1c',
  color: '#fff',
  border: '1px solid #b91c1c',
  borderRadius: 4,
  padding: '6px 12px',
  fontSize: 13,
  cursor: 'pointer',
};

const disabledStyle: React.CSSProperties = { opacity: 0.6, cursor: 'not-allowed' };

const btnDownload: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  background: 'var(--color-primary)',
  color: '#fff',
  border: '1px solid var(--color-primary)',
  borderRadius: 4,
  padding: '6px 12px',
  fontSize: 13,
  textDecoration: 'none',
  cursor: 'pointer',
};
