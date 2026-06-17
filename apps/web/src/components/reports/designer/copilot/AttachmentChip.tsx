'use client';
import { useTranslations } from 'next-intl';
import type { ImportStatus } from './useDocumentImport';

interface Props {
  fileName: string;
  fileSize: number;
  status: ImportStatus;
  onRemove: () => void;
}

// Visual confirmation that a file was attached + live status while the import
// runs. Without this the only feedback was a 14px spinner on the paperclip,
// which read as "nothing happened".
export function AttachmentChip({ fileName, fileSize, status, onRemove }: Props) {
  const t = useTranslations('reports.docImport');

  const icon = iconFor(fileName);
  const busy = status === 'analyzing' || status === 'converting';
  const isError = status === 'error';

  const subLabel =
    status === 'analyzing' ? t('analyzing') :
    status === 'converting' ? t('converting') :
    status === 'review' ? t('ready') :
    status === 'generating' ? t('generate') :
    status === 'refining' ? t('refineRun') :
    null;

  const borderColor = isError ? 'var(--color-danger, #ef4444)' : 'var(--color-border)';
  const accent = isError ? 'var(--color-danger, #ef4444)' : 'var(--color-primary)';

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 10px',
        margin: '6px 10px 0',
        border: `1px solid ${borderColor}`,
        borderRadius: 8,
        background: 'var(--color-bg)',
        fontSize: 12,
      }}
    >
      <i
        className={`pi ${busy ? 'pi-spin pi-spinner' : isError ? 'pi-exclamation-circle' : icon}`}
        style={{ color: accent, fontSize: 16, flexShrink: 0 }}
      />
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
        <span
          title={fileName}
          style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--color-text)' }}
        >
          {fileName}
        </span>
        <span style={{ color: 'var(--color-text-secondary)', fontSize: 11 }}>
          {formatBytes(fileSize)}
          {subLabel ? ` · ${subLabel}` : ''}
        </span>
      </div>
      <button
        type="button"
        aria-label={t('removeAttachment')}
        title={t('removeAttachment')}
        onClick={onRemove}
        style={{
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          color: 'var(--color-text-secondary)',
          padding: 4,
          lineHeight: 0,
          flexShrink: 0,
        }}
      >
        <i className="pi pi-times" style={{ fontSize: 12 }} />
      </button>
    </div>
  );
}

function iconFor(fileName: string): string {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  if (ext === 'pdf') return 'pi-file-pdf';
  if (ext === 'docx' || ext === 'doc') return 'pi-file-word';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'pi-image';
  return 'pi-file';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
