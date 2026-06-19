'use client';

import { useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import { useForm, Controller } from 'react-hook-form';
import {
  getIndicator,
  listScales,
  listBindings,
  createBinding,
  deleteBinding,
  type IndicatorRow,
  type ScaleRow,
  type BindingRow,
  type BindingCreateBody,
} from '@/lib/api/outcome';
import { listFormDefinitions } from '@/lib/api/forms';
import type { SerializedFormDefinition } from '@ga10/shared';

interface BindingFormValues {
  formDefinitionId: string;
  fieldName: string;
  scaleId: string;
  valueMapJson: string;
}

export function IndicatorDetailClient({ id }: { id: string }) {
  const t = useTranslations('outcomes.indicators');
  const tB = useTranslations('outcomes.bindings');
  const tCommon = useTranslations('outcomes.common');
  const router = useRouter();
  const queryClient = useQueryClient();

  const [addBindingOpen, setAddBindingOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null);

  const showToast = useCallback((message: string, error = false) => {
    setToast({ message, error });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const { data: indicator, isLoading: loadingIndicator, error: indicatorError } = useQuery({
    queryKey: ['admin', 'indicators', id],
    queryFn: () => getIndicator(id),
  });

  const { data: scalesData } = useQuery({
    queryKey: ['admin', 'scales'],
    queryFn: () => listScales(),
  });

  const { data: bindingsData, isLoading: loadingBindings } = useQuery({
    queryKey: ['admin', 'bindings', 'indicator', id],
    queryFn: async () => {
      const result = await listBindings({ limit: 200 });
      return result.rows.filter((b: BindingRow) => b.indicatorId === id);
    },
  });

  const { data: formDefs = [] } = useQuery<SerializedFormDefinition[]>({
    queryKey: ['formDefinitions'],
    queryFn: () => listFormDefinitions(),
  });

  const scales = scalesData?.rows ?? [];
  const bindings = bindingsData ?? [];

  const scaleOptions = scales.map((s: ScaleRow) => ({ label: `${s.code} — ${s.name}`, value: s.id }));
  const formDefOptions = formDefs.map((f: SerializedFormDefinition) => ({
    label: f.schema.title ?? f.schema.code ?? f.formId,
    value: f.formId,
  }));

  const scaleNameFor = useCallback(
    (scaleId: string) => {
      const s = scales.find((sc: ScaleRow) => sc.id === scaleId);
      return s ? `${s.code} — ${s.name}` : scaleId;
    },
    [scales],
  );

  const formNameFor = useCallback(
    (formDefId: string) => {
      const f = formDefs.find((fd: SerializedFormDefinition) => fd.formId === formDefId);
      return f ? (f.schema.title ?? f.schema.code ?? f.formId) : formDefId;
    },
    [formDefs],
  );

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BindingFormValues>({
    defaultValues: {
      formDefinitionId: '',
      fieldName: '',
      scaleId: '',
      valueMapJson: '',
    },
  });

  const createMut = useMutation({
    mutationFn: (body: BindingCreateBody) => createBinding(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'bindings', 'indicator', id] });
      setAddBindingOpen(false);
      showToast(tB('toast.created'));
    },
    onError: (e: Error) => showToast(e.message, true),
  });

  const deleteMut = useMutation({
    mutationFn: (bindingId: string) => deleteBinding(bindingId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'bindings', 'indicator', id] });
      showToast(tB('toast.deleted'));
    },
    onError: (e: Error) => showToast(e.message, true),
  });

  const openAddBinding = useCallback(() => {
    reset({
      formDefinitionId: formDefOptions[0]?.value ?? '',
      fieldName: '',
      scaleId: indicator?.scaleId ?? scales[0]?.id ?? '',
      valueMapJson: '',
    });
    setAddBindingOpen(true);
  }, [reset, formDefOptions, indicator, scales]);

  const onSubmitBinding = useCallback(
    (values: BindingFormValues) => {
      let valueMap: Record<string, string> | null = null;
      if (values.valueMapJson.trim()) {
        try {
          valueMap = JSON.parse(values.valueMapJson) as Record<string, string>;
        } catch {
          showToast(tB('errors.invalidValueMap'), true);
          return;
        }
      }
      createMut.mutate({
        formDefinitionId: values.formDefinitionId,
        fieldName: values.fieldName.trim(),
        indicatorId: id,
        scaleId: values.scaleId,
        valueMap,
      });
    },
    [createMut, id, showToast, tB],
  );

  const confirmDeleteBinding = useCallback(
    (binding: BindingRow) => {
      confirmDialog({
        message: tB('confirm.deleteMessage', { field: binding.fieldName }),
        header: tB('confirm.deleteTitle'),
        icon: 'pi pi-exclamation-triangle',
        acceptClassName: 'p-button-danger',
        acceptLabel: tCommon('delete'),
        rejectLabel: tCommon('cancel'),
        accept: () => deleteMut.mutate(binding.id),
      });
    },
    [tB, tCommon, deleteMut],
  );

  if (loadingIndicator) {
    return <p style={{ color: 'var(--color-muted)', fontSize: 13 }}>{tCommon('loading')}</p>;
  }

  if (indicatorError || !indicator) {
    return (
      <p style={{ color: '#b91c1c', fontSize: 13 }}>
        {indicatorError instanceof Error ? indicatorError.message : tCommon('notFound')}
      </p>
    );
  }

  return (
    <div>
      <ConfirmDialog />

      {toast && (
        <div
          style={{
            marginBottom: 12,
            padding: '8px 14px',
            borderRadius: 6,
            background: toast.error ? '#fef2f2' : '#f0fdf4',
            color: toast.error ? '#b91c1c' : '#166534',
            fontSize: 13,
            border: `1px solid ${toast.error ? '#fecaca' : '#bbf7d0'}`,
          }}
        >
          {toast.message}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <Button
          icon="pi pi-arrow-left"
          text
          size="small"
          aria-label={tCommon('back')}
          onClick={() => router.push('/admin/indicators')}
        />
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>
            {indicator.name}{' '}
            <span style={{ opacity: 0.5, fontSize: 15 }}>({indicator.code})</span>
          </h1>
        </div>
      </div>

      <dl style={{ fontSize: 13, display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 16px', marginBottom: 28 }}>
        <dt style={{ color: 'var(--color-muted)' }}>{t('fields.domain')}</dt>
        <dd style={{ margin: 0 }}>{indicator.domain ?? '—'}</dd>
        <dt style={{ color: 'var(--color-muted)' }}>{t('fields.scale')}</dt>
        <dd style={{ margin: 0 }}>{scaleNameFor(indicator.scaleId)}</dd>
        <dt style={{ color: 'var(--color-muted)' }}>{t('columns.status')}</dt>
        <dd style={{ margin: 0 }}>
          <Tag
            value={indicator.status ? tCommon('active') : tCommon('inactive')}
            severity={indicator.status ? 'success' : 'secondary'}
          />
        </dd>
      </dl>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{tB('title')}</h2>
        <Button
          label={tB('actions.add')}
          icon="pi pi-plus"
          size="small"
          onClick={openAddBinding}
        />
      </div>

      <DataTable
        value={bindings}
        loading={loadingBindings}
        emptyMessage={tB('empty')}
        size="small"
      >
        <Column
          field="formDefinitionId"
          header={tB('columns.form')}
          body={(row: BindingRow) => formNameFor(row.formDefinitionId)}
        />
        <Column field="fieldName" header={tB('columns.fieldName')} style={{ width: 200 }} />
        <Column
          field="scaleId"
          header={tB('columns.scale')}
          body={(row: BindingRow) => scaleNameFor(row.scaleId)}
          style={{ width: 200 }}
        />
        <Column
          field="valueMap"
          header={tB('columns.valueMap')}
          style={{ width: 140 }}
          body={(row: BindingRow) =>
            row.valueMap ? (
              <code style={{ fontSize: 11 }}>{JSON.stringify(row.valueMap)}</code>
            ) : (
              '—'
            )
          }
        />
        <Column
          style={{ width: 80 }}
          body={(row: BindingRow) => (
            <Button
              icon="pi pi-trash"
              size="small"
              text
              severity="danger"
              aria-label={tCommon('delete')}
              onClick={() => confirmDeleteBinding(row)}
            />
          )}
        />
      </DataTable>

      <Dialog
        visible={addBindingOpen}
        onHide={() => setAddBindingOpen(false)}
        header={tB('dialog.title')}
        style={{ width: 500 }}
        modal
      >
        <form
          onSubmit={(e) => { void handleSubmit(onSubmitBinding)(e); }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>
              {tB('fields.formDefinition')}
            </label>
            <Controller
              name="formDefinitionId"
              control={control}
              rules={{ required: true }}
              render={({ field }) =>
                formDefOptions.length > 0 ? (
                  <Dropdown
                    {...field}
                    options={formDefOptions}
                    className={errors.formDefinitionId ? 'p-invalid' : ''}
                    style={{ width: '100%' }}
                    placeholder={tB('fields.formDefinitionPlaceholder')}
                    filter
                  />
                ) : (
                  <InputText
                    {...field}
                    className={errors.formDefinitionId ? 'p-invalid' : ''}
                    style={{ width: '100%' }}
                    placeholder={tB('fields.formDefinitionIdPlaceholder')}
                  />
                )
              }
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>
              {tB('fields.fieldName')}
            </label>
            <Controller
              name="fieldName"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <InputText
                  {...field}
                  className={errors.fieldName ? 'p-invalid' : ''}
                  style={{ width: '100%' }}
                  placeholder={tB('fields.fieldNamePlaceholder')}
                />
              )}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>
              {tB('fields.scale')}
            </label>
            <Controller
              name="scaleId"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <Dropdown
                  {...field}
                  options={scaleOptions}
                  className={errors.scaleId ? 'p-invalid' : ''}
                  style={{ width: '100%' }}
                />
              )}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>
              {tB('fields.valueMap')}
              <span style={{ color: 'var(--color-muted)', marginLeft: 6, fontWeight: 400 }}>
                {tB('fields.valueMapHint')}
              </span>
            </label>
            <Controller
              name="valueMapJson"
              control={control}
              render={({ field }) => (
                <InputText
                  {...field}
                  style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }}
                  placeholder={tB('fields.valueMapPlaceholder')}
                />
              )}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
            <Button
              type="button"
              label={tCommon('cancel')}
              size="small"
              text
              onClick={() => setAddBindingOpen(false)}
            />
            <Button
              type="submit"
              label={tCommon('add')}
              size="small"
              loading={isSubmitting || createMut.isPending}
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
