'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Toast } from 'primereact/toast';

const STATUS_COLORS: Record<string, string> = {
  open: '#3b82f6',
  in_progress: '#d97706',
  resolved: '#16a34a',
  closed: '#6b7280',
  escalated: '#7c3aed',
};

const STATUS_OPTIONS = [
  { label: 'Abierto', value: 'open' },
  { label: 'En curso', value: 'in_progress' },
  { label: 'Resuelto', value: 'resolved' },
  { label: 'Cerrado', value: 'closed' },
  { label: 'Escalado', value: 'escalated' },
];

interface Props {
  selectedIds: string[];
  onClear: () => void;
}

export default function BugReportBulkActions({ selectedIds, onClear }: Props) {
  const t = useTranslations('adminBugReports');
  const toast = useRef<Toast>(null);
  const [showAssignInput, setShowAssignInput] = useState(false);
  const [assignEmail, setAssignEmail] = useState('');
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [loadingAssign, setLoadingAssign] = useState(false);

  if (selectedIds.length === 0) return null;

  function getCsrf(): string {
    for (const part of document.cookie.split(';')) {
      const [k, ...rest] = part.trim().split('=');
      if (k === 'zn45_csrf') return decodeURIComponent(rest.join('='));
    }
    return '';
  }

  async function handleStatusChange(status: string) {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/admin/bug-reports/batch', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': getCsrf(),
        },
        body: JSON.stringify({ ids: selectedIds, status }),
      });
      if (!res.ok) throw new Error('Batch failed');
      toast.current?.show({ severity: 'success', summary: 'Estado actualizado', life: 3000 });
      onClear();
    } catch {
      toast.current?.show({ severity: 'error', summary: 'Error', life: 5000 });
    } finally {
      setLoadingStatus(false);
    }
  }

  async function handleAssign() {
    if (!assignEmail.trim()) return;
    setLoadingAssign(true);
    try {
      const results = await Promise.allSettled(
        selectedIds.map((id) =>
          fetch(`/api/admin/bug-reports/${id}/assign`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'content-type': 'application/json',
              'x-csrf-token': getCsrf(),
            },
            body: JSON.stringify({ assigneeEmail: assignEmail.trim() }),
          }),
        ),
      );
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed > 0) {
        toast.current?.show({
          severity: 'warn',
          summary: `${selectedIds.length - failed} asignados, ${failed} fallaron`,
          life: 5000,
        });
      } else {
        toast.current?.show({ severity: 'success', summary: 'Asignado correctamente', life: 3000 });
      }
      setShowAssignInput(false);
      setAssignEmail('');
      onClear();
    } catch {
      toast.current?.show({ severity: 'error', summary: 'Error', life: 5000 });
    } finally {
      setLoadingAssign(false);
    }
  }

  return (
    <>
      <Toast ref={toast} />
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 16px',
          marginBottom: 12,
          borderRadius: 8,
          background: '#1e293b',
          color: '#f1f5f9',
          boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 500, flexShrink: 0 }}>
          {t('bulk.count', { count: selectedIds.length })}
        </span>

        <Dropdown
          value={null}
          options={STATUS_OPTIONS}
          onChange={(e) => handleStatusChange(e.value as string)}
          placeholder={t('bulk.changeStatus')}
          disabled={loadingStatus}
          style={{ minWidth: 150, fontSize: 13 }}
          panelStyle={{ fontSize: 13 }}
          itemTemplate={(option) => (
            <span
              style={{
                display: 'inline-block',
                padding: '2px 8px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 500,
                background: STATUS_COLORS[option.value] ?? '#6b7280',
                color: '#fff',
              }}
            >
              {option.label}
            </span>
          )}
        />

        {showAssignInput ? (
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <InputText
              value={assignEmail}
              onChange={(e) => setAssignEmail(e.target.value)}
              placeholder={t('bulk.assignEmailPlaceholder')}
              type="email"
              style={{ width: 180, height: 34, fontSize: 13 }}
            />
            <Button
              label={t('bulk.assignConfirm')}
              size="small"
              onClick={handleAssign}
              loading={loadingAssign}
              disabled={!assignEmail.trim()}
            />
          </div>
        ) : (
          <Button
            label={t('bulk.assignTo')}
            icon="pi pi-user-plus"
            size="small"
            outlined
            text
            onClick={() => setShowAssignInput(true)}
            style={{ color: '#f1f5f9', borderColor: '#475569' }}
          />
        )}

        <div style={{ flex: 1 }} />

        <Button
          label={t('bulk.cancel')}
          icon="pi pi-times"
          size="small"
          text
          onClick={onClear}
          style={{ color: '#f1f5f9' }}
        />
      </div>
    </>
  );
}
