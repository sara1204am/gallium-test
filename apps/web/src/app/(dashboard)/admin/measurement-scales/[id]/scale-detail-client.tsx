'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { Checkbox } from 'primereact/checkbox';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import {
  getScale,
  createScaleOption,
  updateScaleOption,
  deleteScaleOption,
  type ScaleOptionRow,
  type ScaleOptionCreateBody,
  type ScaleOptionUpdateBody,
} from '@/lib/api/outcome';

interface OptionFormValues {
  code: string;
  label: string;
  rank: number | null;
  isNA: boolean;
  sortOrder: number;
}

export function ScaleDetailClient({ id }: { id: string }) {
  const t = useTranslations('outcomes.scales');
  const tOpts = useTranslations('outcomes.scales.options');
  const tCommon = useTranslations('outcomes.common');
  const router = useRouter();
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ScaleOptionRow | null>(null);
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null);

  const { data: scale, isLoading, error } = useQuery({
    queryKey: ['admin', 'scales', id],
    queryFn: () => getScale(id),
  });

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OptionFormValues>({
    defaultValues: { code: '', label: '', rank: null, isNA: false, sortOrder: 0 },
  });

  const createMut = useMutation({
    mutationFn: (body: ScaleOptionCreateBody) => createScaleOption(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'scales', id] });
      setDialogOpen(false);
      setToast({ message: tOpts('toast.created') });
    },
    onError: (e: Error) => setToast({ message: e.message, error: true }),
  });

  const updateMut = useMutation({
    mutationFn: ({ optionId, body }: { optionId: string; body: ScaleOptionUpdateBody }) =>
      updateScaleOption(id, optionId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'scales', id] });
      setDialogOpen(false);
      setToast({ message: tOpts('toast.updated') });
    },
    onError: (e: Error) => setToast({ message: e.message, error: true }),
  });

  const deleteMut = useMutation({
    mutationFn: (optionId: string) => deleteScaleOption(id, optionId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'scales', id] });
      setToast({ message: tOpts('toast.deleted') });
    },
    onError: (e: Error) => setToast({ message: e.message, error: true }),
  });

  useEffect(() => {
    if (!toast) return;
    const tid = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(tid);
  }, [toast]);

  const openCreate = useCallback(() => {
    setEditTarget(null);
    reset({ code: '', label: '', rank: null, isNA: false, sortOrder: 0 });
    setDialogOpen(true);
  }, [reset]);

  const openEdit = useCallback(
    (row: ScaleOptionRow) => {
      setEditTarget(row);
      reset({
        code: row.code,
        label: row.label,
        rank: row.rank,
        isNA: row.isNA,
        sortOrder: row.sortOrder,
      });
      setDialogOpen(true);
    },
    [reset],
  );

  const onSubmit = useCallback(
    (values: OptionFormValues) => {
      if (editTarget) {
        const body: ScaleOptionUpdateBody = {
          label: values.label.trim(),
          rank: values.rank,
          isNA: values.isNA,
          sortOrder: values.sortOrder,
        };
        updateMut.mutate({ optionId: editTarget.id, body });
      } else {
        const body: ScaleOptionCreateBody = {
          code: values.code.trim(),
          label: values.label.trim(),
          rank: values.rank,
          isNA: values.isNA,
          sortOrder: values.sortOrder,
        };
        createMut.mutate(body);
      }
    },
    [editTarget, createMut, updateMut],
  );

  const confirmDelete = useCallback(
    (row: ScaleOptionRow) => {
      confirmDialog({
        message: tOpts('confirm.deleteMessage', { code: row.code }),
        header: tOpts('confirm.deleteTitle'),
        icon: 'pi pi-exclamation-triangle',
        acceptClassName: 'p-button-danger',
        acceptLabel: tCommon('delete'),
        rejectLabel: tCommon('cancel'),
        accept: () => deleteMut.mutate(row.id),
      });
    },
    [tOpts, tCommon, deleteMut],
  );

  if (isLoading) {
    return <p style={{ color: 'var(--color-muted)', fontSize: 13 }}>{tCommon('loading')}</p>;
  }

  if (error || !scale) {
    return (
      <p style={{ color: '#b91c1c', fontSize: 13 }}>
        {error instanceof Error ? error.message : tCommon('notFound')}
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
          onClick={() => router.push('/admin/measurement-scales')}
        />
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>
            {scale.name}{' '}
            <span style={{ opacity: 0.5, fontSize: 15 }}>({scale.code})</span>
          </h1>
        </div>
      </div>

      <dl
        style={{
          fontSize: 13,
          display: 'grid',
          gridTemplateColumns: 'max-content 1fr',
          gap: '4px 16px',
          marginBottom: 28,
        }}
      >
        <dt style={{ color: 'var(--color-muted)' }}>{t('fields.kind')}</dt>
        <dd style={{ margin: 0 }}>{scale.kind}</dd>
      </dl>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{tOpts('title')}</h2>
        <Button
          label={tOpts('actions.add')}
          icon="pi pi-plus"
          size="small"
          onClick={openCreate}
        />
      </div>

      <DataTable
        value={scale.options}
        emptyMessage={tOpts('empty')}
        size="small"
        sortField="sortOrder"
        sortOrder={1}
      >
        <Column field="sortOrder" header={tOpts('columns.sortOrder')} style={{ width: 90 }} sortable />
        <Column field="code" header={tOpts('columns.code')} style={{ width: 140 }} />
        <Column field="label" header={tOpts('columns.label')} />
        <Column
          field="rank"
          header={tOpts('columns.rank')}
          style={{ width: 90 }}
          body={(row: ScaleOptionRow) => (row.rank != null ? row.rank : '—')}
        />
        <Column
          field="isNA"
          header={tOpts('columns.isNA')}
          style={{ width: 80 }}
          body={(row: ScaleOptionRow) =>
            row.isNA ? <Tag value="N/A" severity="warning" /> : null
          }
        />
        <Column
          style={{ width: 100 }}
          body={(row: ScaleOptionRow) => (
            <span style={{ display: 'flex', gap: 6 }}>
              <Button
                icon="pi pi-pencil"
                size="small"
                text
                aria-label={tCommon('edit')}
                onClick={() => openEdit(row)}
              />
              <Button
                icon="pi pi-trash"
                size="small"
                text
                severity="danger"
                aria-label={tCommon('delete')}
                onClick={() => confirmDelete(row)}
              />
            </span>
          )}
        />
      </DataTable>

      <Dialog
        visible={dialogOpen}
        onHide={() => setDialogOpen(false)}
        header={editTarget ? tOpts('dialog.titleEdit') : tOpts('dialog.titleCreate')}
        style={{ width: 440 }}
        modal
      >
        <form
          onSubmit={(e) => {
            void handleSubmit(onSubmit)(e);
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>
              {tOpts('fields.code')}
            </label>
            <Controller
              name="code"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <InputText
                  {...field}
                  disabled={!!editTarget}
                  className={errors.code ? 'p-invalid' : ''}
                  style={{ width: '100%' }}
                />
              )}
            />
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>
              {tOpts('fields.label')}
            </label>
            <Controller
              name="label"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <InputText
                  {...field}
                  className={errors.label ? 'p-invalid' : ''}
                  style={{ width: '100%' }}
                />
              )}
            />
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>
              {tOpts('fields.rank')}
            </label>
            <Controller
              name="rank"
              control={control}
              render={({ field }) => (
                <InputNumber
                  value={field.value}
                  onValueChange={(e) => field.onChange(e.value ?? null)}
                  useGrouping={false}
                  style={{ width: '100%' }}
                  placeholder={tOpts('fields.rankPlaceholder')}
                />
              )}
            />
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>
              {tOpts('fields.sortOrder')}
            </label>
            <Controller
              name="sortOrder"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <InputNumber
                  value={field.value}
                  onValueChange={(e) => field.onChange(e.value ?? 0)}
                  useGrouping={false}
                  style={{ width: '100%' }}
                />
              )}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Controller
              name="isNA"
              control={control}
              render={({ field }) => (
                <Checkbox
                  inputId="isNA"
                  checked={field.value}
                  onChange={(e) => field.onChange(e.checked ?? false)}
                />
              )}
            />
            <label htmlFor="isNA" style={{ fontSize: 13 }}>
              {tOpts('fields.isNA')}
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
            <Button
              type="button"
              label={tCommon('cancel')}
              size="small"
              text
              onClick={() => setDialogOpen(false)}
            />
            <Button
              type="submit"
              label={editTarget ? tCommon('save') : tCommon('create')}
              size="small"
              loading={isSubmitting || createMut.isPending || updateMut.isPending}
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
