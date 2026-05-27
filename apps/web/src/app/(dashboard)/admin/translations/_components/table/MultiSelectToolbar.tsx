'use client';

import { bulkDeleteKeys, downloadExport, type ApiKey } from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { Icon } from '../ui';

export interface MultiSelectToolbarProps {
  selected: ApiKey[];
  onClear: () => void;
  onRefresh: () => void;
}

export function MultiSelectToolbar({ selected, onClear, onRefresh }: MultiSelectToolbarProps) {
  const toastRef = useTranslationsToast();

  if (selected.length === 0) return null;

  const showSuccess = (msg: string) =>
    toastRef.current?.show({ severity: 'success', summary: 'OK', detail: msg, life: 3000 });
  const showError = (msg: string) =>
    toastRef.current?.show({ severity: 'error', summary: 'Error', detail: msg, life: 4000 });

  const onDelete = async () => {
    if (!window.confirm(`Delete ${selected.length} key(s)? This will record a DELETE history row.`)) return;
    try {
      const res = await bulkDeleteKeys(selected.map((k) => k.id));
      showSuccess(`Deleted ${res.deleted} key(s)`);
      onClear();
      onRefresh();
    } catch (e) {
      showError(`Bulk delete failed${e instanceof Error ? `: ${e.message}` : ''}`);
    }
  };

  const onExportSelected = async () => {
    try {
      const { blob, filename } = await downloadExport({ status: 'draft', format: 'zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      showError(`Export failed${e instanceof Error ? `: ${e.message}` : ''}`);
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Selection actions"
      style={{
        position: 'fixed',
        bottom: 24,
        left: '50%',
        transform: 'translateX(-50%)',
        background: '#1c2337',
        color: '#fff',
        borderRadius: 10,
        padding: '10px 16px',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
        zIndex: 50,
        fontFamily: 'var(--tm-font)',
      }}
    >
      <span style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>{selected.length} selected</span>
      <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.15)' }} />
      <button
        type="button"
        disabled
        title="Coming in Phase 3"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          border: 'none',
          background: 'rgba(255,255,255,0.1)',
          color: '#e2e8f0',
          padding: '5px 10px',
          borderRadius: 6,
          cursor: 'not-allowed',
          fontSize: 12,
          opacity: 0.6,
        }}
      >
        <Icon name="sparkles" size={13} color="var(--tm-ai)" /> Generate with AI
      </button>
      <button
        type="button"
        onClick={onExportSelected}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          border: 'none',
          background: 'rgba(255,255,255,0.1)',
          color: '#e2e8f0',
          padding: '5px 10px',
          borderRadius: 6,
          cursor: 'pointer',
          fontSize: 12,
        }}
      >
        <Icon name="download" size={13} color="currentColor" /> Export selected
      </button>
      <button
        type="button"
        onClick={onDelete}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          border: 'none',
          background: 'rgba(220,38,38,0.15)',
          color: '#fca5a5',
          padding: '5px 10px',
          borderRadius: 6,
          cursor: 'pointer',
          fontSize: 12,
        }}
      >
        <Icon name="trash" size={13} color="currentColor" /> Delete selected
      </button>
      <button
        type="button"
        onClick={onClear}
        aria-label="Clear selection"
        style={{
          width: 24,
          height: 24,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: 'none',
          background: 'rgba(255,255,255,0.1)',
          borderRadius: 4,
          cursor: 'pointer',
          color: 'rgba(255,255,255,0.5)',
        }}
      >
        <Icon name="x" size={12} color="currentColor" />
      </button>
    </div>
  );
}
