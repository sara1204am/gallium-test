'use client';
import { useTranslations } from 'next-intl';

interface Props {
  errorCode: string | null;
  /** Dev-only technical detail (API error.details) shown under the message. */
  errorDetail?: string | null;
  /** Re-run the import with the same file. Absent if the file is gone. */
  onRetry?: () => void;
  onDismiss: () => void;
}

// Surfaces import failures. Previously `status === 'error'` rendered nothing, so
// a failed upload looked identical to idle — the UI went silent.
export function ImportErrorBanner({ errorCode, errorDetail, onRetry, onDismiss }: Props) {
  const t = useTranslations('reports.docImport');
  const isDev = process.env.NODE_ENV !== 'production';

  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        padding: '8px 10px',
        margin: '6px 10px 0',
        border: '1px solid var(--color-danger, #ef4444)',
        borderRadius: 8,
        background: 'color-mix(in srgb, var(--color-danger, #ef4444) 8%, var(--color-bg))',
        fontSize: 12,
      }}
    >
      <i className="pi pi-exclamation-triangle" style={{ color: 'var(--color-danger, #ef4444)', fontSize: 15, flexShrink: 0, marginTop: 1 }} />
      <div style={{ flex: 1, minWidth: 0, color: 'var(--color-text)' }}>
        <div>{messageFor(errorCode, t)}</div>
        {isDev && (errorCode || errorDetail) && (
          <div style={{ marginTop: 2, fontSize: 10, fontFamily: 'monospace', color: 'var(--color-text-secondary)', wordBreak: 'break-word' }}>
            {errorCode}{errorDetail ? `: ${errorDetail}` : ''}
          </div>
        )}
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--color-primary)', fontWeight: 600, fontSize: 12, padding: 4, whiteSpace: 'nowrap' }}
        >
          {t('retry')}
        </button>
      )}
      <button
        type="button"
        aria-label={t('removeAttachment')}
        title={t('removeAttachment')}
        onClick={onDismiss}
        style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--color-text-secondary)', padding: 4, lineHeight: 0, flexShrink: 0 }}
      >
        <i className="pi pi-times" style={{ fontSize: 12 }} />
      </button>
    </div>
  );
}

// Map a backend/client error code to a friendly localized message. Codes come
// from the import routes (invalid_file, file_too_large, recognition_failed, …)
// and the client hook (conversion_failed, conversion_timeout, bad_response).
function messageFor(code: string | null, t: ReturnType<typeof useTranslations>): string {
  switch (code) {
    case 'invalid_file':
    case 'file_required':
      return t('errUnsupportedType');
    case 'docx_unsupported':
      return t('errDocxUnsupported');
    case 'file_too_large':
      return t('errFileTooLarge');
    case 'file_infected':
      return t('errInfected');
    case 'conversion_failed':
      return t('errConversionFailed');
    case 'conversion_timeout':
      return t('errConversionTimeout');
    case 'recognition_failed':
    case 'recognition_invalid_json':
    case 'recognition_invalid_shape':
    case 'bad_response':
      return t('errAnalyze');
    case 'rate_limited':
    case 'error_429':
      return t('errRateLimited');
    case 'forbidden':
    case 'error_403':
      return t('errForbidden');
    case 'invalid_body':
      return t('errInvalidSpec');
    case 'refine_invalid_json':
    case 'refine_invalid_shape':
    case 'refine_failed':
      return t('errRefine');
    default:
      return t('errGeneric');
  }
}
