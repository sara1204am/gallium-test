'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Dropdown } from 'primereact/dropdown';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputText } from 'primereact/inputtext';
import { Checkbox } from 'primereact/checkbox';
import { useTranslations } from 'next-intl';
import { useImportTables } from '@/hooks/useImportWizard';
import { useImportTemplates, useCreateTemplate, useDeleteTemplate } from '@/hooks/useImportTemplates';
import { useToast } from '@/context/ToastContext';

export function ImportTemplatesClient() {
  const t = useTranslations('dashboardPages.adminImport');
  const toast = useToast();
  const [entityType, setEntityType] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newShared, setNewShared] = useState(false);

  const tables = useImportTables();
  const templates = useImportTemplates(entityType ?? undefined);
  const createMut = useCreateTemplate();
  const deleteMut = useDeleteTemplate();

  const entityOptions = (tables.data?.entities ?? []).map((e) => ({ label: e.label, value: e.entityType }));

  return (
    <div className="flex flex-col gap-6">
      <header
        className="flex flex-col gap-1"
        style={{ paddingBottom: 16, borderBottom: '1px solid var(--color-border)' }}
      >
        <p style={{ margin: 0, color: 'var(--color-muted)', fontSize: 13 }}>
          <Link href="/admin/import">Admin / Import</Link> / {t('templates.breadcrumb')}
        </p>
        <h1 style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 600 }}>{t('templates.title')}</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' }}>{t('templates.subtitle')}</p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('templates.entityFilter')}</label>
          <Dropdown
            value={entityType}
            options={entityOptions}
            optionLabel="label"
            optionValue="value"
            placeholder={t('templates.allEntities')}
            onChange={(e) => setEntityType(e.value)}
            showClear
          />
        </div>
        <Button
          type="button"
          label={t('templates.new')}
          icon="pi pi-plus"
          size="small"
          disabled={!entityType}
          onClick={() => {
            setNewName('');
            setNewShared(false);
            setShowCreate(true);
          }}
        />
      </div>

      <DataTable
        value={templates.data?.templates ?? []}
        loading={templates.isLoading}
        size="small"
        paginator
        rows={20}
        emptyMessage={t('templates.empty')}
        stripedRows
      >
        <Column field="name" header={t('templates.columns.name')} />
        <Column field="entityType" header={t('templates.columns.entity')} />
        <Column
          field="level"
          header={t('templates.columns.level')}
          body={(row) => t(`level.${row.level.toLowerCase()}`)}
        />
        <Column
          field="isSharedWithOffice"
          header={t('templates.columns.shared')}
          body={(row) =>
            row.isSharedWithOffice ? (
              <span style={{ fontSize: 11, padding: '1px 8px', borderRadius: 10, background: '#dbeafe', color: '#1e40af' }}>
                {t('templates.sharedYes')}
              </span>
            ) : (
              <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>—</span>
            )
          }
        />
        <Column
          field="createdAt"
          header={t('templates.columns.created')}
          body={(row) => new Date(row.createdAt).toLocaleString()}
        />
        <Column
          header=""
          body={(row) => (
            <Button
              type="button"
              icon="pi pi-trash"
              size="small"
              text
              severity="danger"
              onClick={() => {
                if (window.confirm(t('templates.deleteConfirm', { name: row.name }))) {
                  deleteMut.mutate(row.id, {
                    onSuccess: () => toast.success(t('templates.deleted')),
                    onError: (e) => toast.error(t('templates.deleteFailed'), (e as Error).message),
                  });
                }
              }}
            />
          )}
        />
      </DataTable>

      <AppDialog
        header={t('templates.createTitle')}
        visible={showCreate}
        onHide={() => setShowCreate(false)}
        style={{ width: 420 }}
        modal
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label style={{ fontSize: 13, fontWeight: 500 }}>{t('templates.nameLabel')}</label>
            <InputText value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox inputId="shared" checked={newShared} onChange={(e) => setNewShared(Boolean(e.checked))} />
            <label htmlFor="shared" style={{ fontSize: 13 }}>
              {t('templates.shareWithOffice')}
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              label={t('cancel')}
              severity="secondary"
              outlined
              onClick={() => setShowCreate(false)}
              size="small"
            />
            <Button
              label={t('templates.create')}
              icon="pi pi-check"
              size="small"
              disabled={!newName.trim() || !entityType || createMut.isPending}
              loading={createMut.isPending}
              onClick={() => {
                createMut.mutate(
                  {
                    name: newName.trim(),
                    entityType: entityType!,
                    level: 'SINGLE',
                    isSharedWithOffice: newShared,
                  },
                  {
                    onSuccess: () => {
                      setShowCreate(false);
                      toast.success(t('templates.created'));
                    },
                    onError: (e) => toast.error(t('templates.createFailed'), (e as Error).message),
                  },
                );
              }}
            />
          </div>
        </div>
      </AppDialog>
    </div>
  );
}
