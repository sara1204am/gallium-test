'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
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
  listIndicators,
  listScales,
  createIndicator,
  updateIndicator,
  deleteIndicator,
  type IndicatorRow,
  type ScaleRow,
  type IndicatorCreateBody,
} from '@/lib/api/outcome';

interface FormValues {
  code: string;
  name: string;
  domain: string;
  scaleId: string;
  status: boolean;
}

export function IndicatorsListClient() {
  const t = useTranslations('outcomes.indicators');
  const tCommon = useTranslations('outcomes.common');
  const router = useRouter();
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<IndicatorRow | null>(null);
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null);
  const confirmOpenRef = useRef(false);

  const { data: indicatorsData, isLoading } = useQuery({
    queryKey: ['admin', 'indicators'],
    queryFn: () => listIndicators({ limit: 200 }),
  });

  const { data: scalesData } = useQuery({
    queryKey: ['admin', 'scales'],
    queryFn: () => listScales(),
  });

  const rows = indicatorsData?.rows ?? [];
  const scales = scalesData?.rows ?? [];

  const scaleOptions = scales.map((s: ScaleRow) => ({ label: `${s.code} — ${s.name}`, value: s.id }));

  const { control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    defaultValues: { code: '', name: '', domain: '', scaleId: '', status: true },
  });

  const createMut = useMutation({
    mutationFn: (body: IndicatorCreateBody) => createIndicator(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'indicators'] });
      setDialogOpen(false);
      setToast({ message: t('toast.created') });
    },
    onError: (e: Error) => setToast({ message: e.message, error: true }),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<IndicatorCreateBody> }) =>
      updateIndicator(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'indicators'] });
      setDialogOpen(false);
      setToast({ message: t('toast.updated') });
    },
    onError: (e: Error) => setToast({ message: e.message, error: true }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteIndicator(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'indicators'] });
      setToast({ message: t('toast.deleted') });
    },
    onError: (e: Error) => setToast({ message: e.message, error: true }),
  });

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  const openCreate = useCallback(() => {
    setEditTarget(null);
    reset({ code: '', name: '', domain: '', scaleId: scales[0]?.id ?? '', status: true });
    setDialogOpen(true);
  }, [reset, scales]);

  const openEdit = useCallback(
    (row: IndicatorRow) => {
      setEditTarget(row);
      reset({
        code: row.code,
        name: row.name,
        domain: row.domain ?? '',
        scaleId: row.scaleId,
        status: row.status,
      });
      setDialogOpen(true);
    },
    [reset],
  );

  const onSubmit = useCallback(
    (values: FormValues) => {
      const body: IndicatorCreateBody = {
        code: values.code.trim(),
        name: values.name.trim(),
        domain: values.domain.trim() || null,
        scaleId: values.scaleId,
        status: values.status,
      };
      if (editTarget) {
        const { code: _code, ...rest } = body;
        updateMut.mutate({ id: editTarget.id, body: rest });
      } else {
        createMut.mutate(body);
      }
    },
    [editTarget, createMut, updateMut],
  );

  const confirmDelete = useCallback(
    (row: IndicatorRow) => {
      if (confirmOpenRef.current) return;
      confirmOpenRef.current = true;
      confirmDialog({
        message: t('confirm.deleteMessage', { name: row.name }),
        header: t('confirm.deleteTitle'),
        icon: 'pi pi-exclamation-triangle',
        acceptClassName: 'p-button-danger',
        acceptLabel: tCommon('delete'),
        rejectLabel: tCommon('cancel'),
        accept: () => {
          confirmOpenRef.current = false;
          deleteMut.mutate(row.id);
        },
        reject: () => {
          confirmOpenRef.current = false;
        },
        onHide: () => {
          confirmOpenRef.current = false;
        },
      });
    },
    [t, tCommon, deleteMut],
  );

  /** Render the scale column: "CODE — Name" if both present; else code; else scaleId fallback. */
  const scaleDisplayFor = useCallback(
    (row: IndicatorRow) => {
      // Prefer server-side resolved fields (scaleCode/scaleName on the row itself)
      const code = row.scaleCode ?? scales.find((s) => s.id === row.scaleId)?.code;
      const name = row.scaleName ?? scales.find((s) => s.id === row.scaleId)?.name;
      if (code && name) return `${code} — ${name}`;
      if (code) return code;
      if (name) return name;
      return row.scaleId;
    },
    [scales],
  );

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

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <Button
          label={t('actions.create')}
          icon="pi pi-plus"
          size="small"
          onClick={openCreate}
        />
      </div>

      <DataTable
        value={rows}
        loading={isLoading}
        emptyMessage={t('empty')}
        size="small"
        onRowClick={(e) => router.push(`/admin/indicators/${(e.data as IndicatorRow).id}`)}
        rowHover
        style={{ cursor: 'pointer' }}
      >
        <Column field="code" header={t('columns.code')} style={{ width: 140 }} />
        <Column field="name" header={t('columns.name')} />
        <Column
          field="domain"
          header={t('columns.domain')}
          body={(row: IndicatorRow) => row.domain ?? '—'}
        />
        <Column
          field="scaleId"
          header={t('columns.scale')}
          body={(row: IndicatorRow) => scaleDisplayFor(row)}
          style={{ width: 200 }}
        />
        <Column
          field="status"
          header={t('columns.status')}
          style={{ width: 100 }}
          body={(row: IndicatorRow) => (
            <Tag
              value={row.status ? tCommon('active') : tCommon('inactive')}
              severity={row.status ? 'success' : 'secondary'}
            />
          )}
        />
        <Column
          style={{ width: 120 }}
          body={(row: IndicatorRow) => (
            <span onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 6 }}>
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
        header={editTarget ? t('dialog.titleEdit') : t('dialog.titleCreate')}
        style={{ width: 460 }}
        modal
      >
        <form onSubmit={(e) => { void handleSubmit(onSubmit)(e); }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>{t('fields.code')}</label>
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
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>{t('fields.name')}</label>
            <Controller
              name="name"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <InputText
                  {...field}
                  className={errors.name ? 'p-invalid' : ''}
                  style={{ width: '100%' }}
                />
              )}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>{t('fields.domain')}</label>
            <Controller
              name="domain"
              control={control}
              render={({ field }) => (
                <InputText {...field} style={{ width: '100%' }} placeholder={t('fields.domainPlaceholder')} />
              )}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>{t('fields.scale')}</label>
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
                  placeholder={t('fields.scalePlaceholder')}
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
