'use client';

import { useCallback, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';

export interface ImportDropzoneProps {
  multiple?: boolean;
  accept?: string;
  maxBytes?: number;
  maxFiles?: number;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  onError?: (message: string) => void;
}

export function ImportDropzone({
  multiple = false,
  accept = '.csv,.xlsx',
  maxBytes = 100 * 1024 * 1024,
  maxFiles = 1,
  disabled = false,
  onFiles,
  onError,
}: ImportDropzoneProps) {
  const t = useTranslations('dashboardPages.adminImport');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (list: FileList | null) => {
      if (!list || list.length === 0) return;
      const files = Array.from(list);
      if (files.length > maxFiles) {
        onError?.(t('dropzone.tooManyFiles', { max: maxFiles }));
        return;
      }
      for (const f of files) {
        if (f.size > maxBytes) {
          onError?.(t('dropzone.tooLarge', { name: f.name }));
          return;
        }
      }
      onFiles(files);
    },
    [maxBytes, maxFiles, onError, onFiles, t],
  );

  return (
    <div
      onDragOver={(e) => {
        if (disabled) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!disabled) handleFiles(e.dataTransfer.files);
      }}
      onClick={() => !disabled && inputRef.current?.click()}
      className="cursor-pointer transition-colors"
      style={{
        border: `2px dashed ${dragging ? 'var(--color-primary)' : 'var(--color-border)'}`,
        borderRadius: 'var(--radius)',
        padding: '36px 20px',
        textAlign: 'center',
        background: dragging ? 'var(--color-primary-bg, #eff6ff)' : 'transparent',
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <i className="pi pi-cloud-upload" style={{ fontSize: 32, color: 'var(--color-muted)' }} />
      <p style={{ margin: '10px 0 4px', fontWeight: 500, fontSize: 14 }}>{t('dropzone.title')}</p>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--color-muted)' }}>
        {t('dropzone.hint', { formats: accept })}
      </p>
      {multiple && (
        <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--color-muted)' }}>
          {t('dropzone.multiHint', { count: maxFiles })}
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={accept}
        style={{ display: 'none' }}
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <div style={{ marginTop: 12 }}>
        <Button
          type="button"
          label={t('dropzone.browse')}
          icon="pi pi-folder-open"
          severity="secondary"
          outlined
          size="small"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            inputRef.current?.click();
          }}
        />
      </div>
    </div>
  );
}
