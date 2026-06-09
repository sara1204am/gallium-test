'use client';

import { useState } from 'react';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { AppDialog } from '@/components/ui/AppDialog';
import { useTranslations } from 'next-intl';
import { useImportTemplates, useCreateTemplate, useDeleteTemplate } from '@/hooks/useImportTemplates';
import type { ImportTemplate } from '@/lib/api/admin-import';

export interface TemplatePickerProps {
  entityType: string;
  value: ImportTemplate | null;
  onChange: (template: ImportTemplate | null) => void;
}

export function TemplatePicker({ entityType, value, onChange }: TemplatePickerProps) {
  const t = useTranslations('dashboardPages.adminImport');
  const { data, isLoading } = useImportTemplates(entityType);
  const createMut = useCreateTemplate();
  const deleteMut = useDeleteTemplate();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');

  const templates = data?.templates ?? [];
  const options = templates.map((tpl) => ({
    label: `${tpl.name}${tpl.isSharedWithOffice ? ' · office' : ''}`,
    value: tpl.id,
    template: tpl,
  }));

  return (
    <div className="flex items-end gap-2" style={{ width: '100%' }}>
      <div className="flex flex-col gap-1" style={{ flex: 1 }}>
        <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('template.label')}</label>
        <Dropdown
          value={value?.id ?? null}
          options={options}
          optionLabel="label"
          optionValue="value"
          placeholder={isLoading ? t('template.loading') : t('template.placeholder')}
          onChange={(e) => {
            const found = templates.find((tpl) => tpl.id === e.value) ?? null;
            onChange(found);
          }}
          showClear
          style={{ width: '100%' }}
        />
      </div>
      {value && (
        <Button
          type="button"
          icon="pi pi-trash"
          severity="danger"
          outlined
          size="small"
          disabled={deleteMut.isPending}
          onClick={() => deleteMut.mutate(value.id)}
          tooltip={t('template.deleteTooltip')}
        />
      )}
      <Button
        type="button"
        icon="pi pi-plus"
        label={t('template.saveAs')}
        outlined
        size="small"
        onClick={() => {
          setNewName('');
          setShowCreate(true);
        }}
      />
      <AppDialog
        header={t('template.createTitle')}
        visible={showCreate}
        onHide={() => setShowCreate(false)}
        style={{ width: 420 }}
        modal
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label style={{ fontSize: 13, fontWeight: 500 }}>{t('template.nameLabel')}</label>
            <InputText value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
          </div>
          <div className="flex justify-end gap-2">
            <Button label={t('cancel')} severity="secondary" outlined onClick={() => setShowCreate(false)} size="small" />
            <Button
              label={t('template.create')}
              icon="pi pi-check"
              size="small"
              disabled={!newName.trim() || createMut.isPending}
              loading={createMut.isPending}
              onClick={() => {
                createMut.mutate(
                  {
                    name: newName.trim(),
                    entityType,
                    level: 'SINGLE',
                    isSharedWithOffice: false,
                  },
                  { onSuccess: () => setShowCreate(false) },
                );
              }}
            />
          </div>
        </div>
      </AppDialog>
    </div>
  );
}
