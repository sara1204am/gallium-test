'use client';

// Form Engine — Profiles tab (drawer content).
//
// Renders inside a right-side Sidebar drawer opened from the Editor toolbar.
// Shows a DataTable of form_profile_config records with scope / priority /
// field-override count. Supports Add, Edit, Delete.
//
// APIs consumed:
//   GET    /api/form-engine/workbench-forms/[formDefinitionId]/profile-configs
//   DELETE /api/form-engine/workbench-forms/[formDefinitionId]/profile-configs/[cfgId]

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import {
  ProfileConfigDialog,
  type FieldRef,
  type ProfileConfig,
} from './ProfileConfigDialog';

export interface ProfilesTabProps {
  formDefinitionId: string;
  formFields: FieldRef[];
}

const SCOPE_SEVERITY: Record<
  string,
  'info' | 'success' | 'warning' | 'danger' | 'secondary'
> = {
  user: 'info',
  role: 'success',
  office: 'warning',
};

export function ProfilesTab({ formDefinitionId, formFields }: ProfilesTabProps) {
  const t = useTranslations('formEngine.profiles');
  const tEd = useTranslations('formEngine.editor.profiles');

  const [configs, setConfigs] = useState<ProfileConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dialogVisible, setDialogVisible] = useState(false);
  const [editingConfig, setEditingConfig] = useState<ProfileConfig | undefined>(undefined);

  // Inline delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<ProfileConfig | null>(null);

  const fetchConfigs = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formDefinitionId)}/profile-configs`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { configs: ProfileConfig[] };
      setConfigs(data.configs ?? []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Load error');
    } finally {
      setLoading(false);
    }
  }, [formDefinitionId]);

  useEffect(() => {
    void fetchConfigs();
  }, [fetchConfigs]);

  const openAdd = useCallback(() => {
    setEditingConfig(undefined);
    setDialogVisible(true);
  }, []);

  const openEdit = useCallback((cfg: ProfileConfig) => {
    setEditingConfig(cfg);
    setDialogVisible(true);
  }, []);

  const handleSaved = useCallback((saved: ProfileConfig) => {
    setConfigs((prev) => {
      const idx = prev.findIndex((c) => c.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [...prev, saved];
    });
  }, []);

  async function confirmDelete() {
    if (!deleteTarget) return;
    const cfg = deleteTarget;
    setDeleteTarget(null);
    try {
      const res = await fetch(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formDefinitionId)}/profile-configs/${encodeURIComponent(cfg.id)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConfigs((prev) => prev.filter((c) => c.id !== cfg.id));
    } catch {
      void fetchConfigs();
    }
  }

  const scopeTypeBody = (row: ProfileConfig) => (
    <Tag
      value={row.scopeType}
      severity={SCOPE_SEVERITY[row.scopeType] ?? 'secondary'}
    />
  );

  const overridesCountBody = (row: ProfileConfig) =>
    Object.keys(row.fieldOverrides ?? {}).length;

  const actionsBody = (row: ProfileConfig) => (
    <div className="fe-pcfg-actions">
      <Button
        icon="pi pi-pencil"
        text
        rounded
        size="small"
        aria-label={t('edit')}
        tooltip={t('edit')}
        tooltipOptions={{ position: 'top' }}
        onClick={() => openEdit(row)}
      />
      <Button
        icon="pi pi-trash"
        text
        rounded
        size="small"
        severity="danger"
        aria-label={t('delete')}
        tooltip={t('delete')}
        tooltipOptions={{ position: 'top' }}
        onClick={() => setDeleteTarget(row)}
      />
    </div>
  );

  return (
    <div className="fe-profiles-tab">
      <div className="fe-profiles-header">
        <span className="fe-profiles-title">{t('title')}</span>
        <Button
          label={t('add')}
          icon="pi pi-plus"
          size="small"
          onClick={openAdd}
          className="fe-profiles-add-btn"
        />
      </div>

      {loadError && (
        <p className="fe-profiles-error" role="alert">
          {loadError}
        </p>
      )}

      <DataTable
        value={configs}
        loading={loading}
        dataKey="id"
        size="small"
        className="fe-profiles-table"
        stripedRows
        pt={{ emptyMessage: { style: { display: 'none' } } }}
      >
        <Column
          header={t('scopeType')}
          body={scopeTypeBody}
          style={{ width: '90px' }}
        />
        <Column field="scopeId" header={t('scopeId')} />
        <Column
          field="priority"
          header={t('priority')}
          style={{ width: '80px' }}
        />
        <Column
          header={t('fieldOverrides')}
          body={overridesCountBody}
          style={{ width: '100px' }}
        />
        <Column
          body={actionsBody}
          style={{ width: '88px', textAlign: 'right' }}
        />
      </DataTable>
      {!loading && configs.length === 0 && (
        <div className="fe-ed-empty">
          <i className="pi pi-shield" aria-hidden />
          <span className="fe-ed-empty-text">{t('add')}</span>
        </div>
      )}

      <ProfileConfigDialog
        visible={dialogVisible}
        onHide={() => setDialogVisible(false)}
        formDefinitionId={formDefinitionId}
        config={editingConfig}
        formFields={formFields}
        onSaved={handleSaved}
      />

      {/* Delete confirmation — inline overlay inside the drawer (not a true
          modal). Rendered as a plain div[role="dialog"] to keep it scoped to
          the drawer and avoid PrimeReact's Dialog portal/animation stack.
          See `form-engine.css` `.fe-delete-confirm`. */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('delete')}
          className="fe-delete-confirm"
        >
          <div className="fe-delete-confirm-card">
            <p className="fe-delete-confirm-msg">{t('deleteConfirm')}</p>
            <div className="fe-delete-confirm-footer">
              <Button
                label={tEd('confirmNo')}
                icon="pi pi-times"
                severity="secondary"
                onClick={() => setDeleteTarget(null)}
              />
              <Button
                label={tEd('confirmYes')}
                icon="pi pi-check"
                severity="danger"
                onClick={() => void confirmDelete()}
                aria-label={tEd('confirmYes')}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
