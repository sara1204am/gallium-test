'use client';

/**
 * ServiceEditor — master-detail service editor.
 * Left panel: service list. Right panel: service detail + form assignment matrix.
 * Data via TanStack Query against /api/form-engine/services.
 */

import { useState, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Controller } from 'react-hook-form';
import { ServiceList } from './ServiceList';
import { ServiceFormMatrix } from './ServiceFormMatrix';
import type { FormEngineService, WorkbenchForm } from '@ga10/shared';
import {
  listServices,
  createService,
  updateService,
  deleteService,
  listWorkbenchForms,
  getServiceFormIds,
  setServiceForms,
  unassignFormFromService,
} from '@/lib/api/form-engine';

// ─── Service form schema ──────────────────────────────────────────────────────

const serviceFormSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  color: z.string().optional(),
  icon: z.string().optional(),
  tabLabel: z.string().max(20).optional(),
});
type ServiceFormValues = z.infer<typeof serviceFormSchema>;

// ─── Service dialog ───────────────────────────────────────────────────────────

interface ServiceDialogProps {
  open: boolean;
  title: string;
  defaultValues?: Partial<ServiceFormValues>;
  onSave: (values: ServiceFormValues) => Promise<void>;
  onClose: () => void;
}

function ServiceDialog({ open, title, defaultValues, onSave, onClose }: ServiceDialogProps) {
  const t = useTranslations('formEngine.services');
  const tCommon = useTranslations('common');
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceFormSchema),
    defaultValues: defaultValues ?? { name: '', description: '', color: '', icon: '', tabLabel: '' },
  });

  const handleClose = () => { reset(); onClose(); };

  return (
    <Dialog
      header={title}
      visible={open}
      onHide={handleClose}
      className="w-full max-w-lg"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="rounded px-4 py-2 text-sm border border-[var(--color-border)] hover:bg-[var(--color-hover)]"
          >
            {tCommon('cancel')}
          </button>
          <button
            form="service-dialog-form"
            type="submit"
            disabled={isSubmitting}
            className="rounded px-4 py-2 text-sm bg-[var(--color-primary)] text-[var(--color-primary-fg)] font-medium disabled:opacity-50"
          >
            {tCommon('save')}
          </button>
        </div>
      }
    >
      <form
        id="service-dialog-form"
        onSubmit={handleSubmit(async (vals) => { await onSave(vals); reset(); onClose(); })}
        className="flex flex-col gap-4"
      >
        <div>
          <label className="block text-sm font-medium mb-1">{t('serviceName')} *</label>
          <Controller
            name="name"
            control={control}
            render={({ field }) => <InputText {...field} className="w-full" invalid={!!errors.name} />}
          />
          {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name.message}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('description')}</label>
          <Controller
            name="description"
            control={control}
            render={({ field }) => <InputTextarea {...field} className="w-full" rows={2} />}
          />
        </div>
        <div className="flex gap-4">
          <div className="flex-1">
            <label className="block text-sm font-medium mb-1">{t('tabColor')}</label>
            <Controller
              name="color"
              control={control}
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={field.value ?? ''}
                    onChange={(e) => field.onChange(e.target.value)}
                    className="w-8 h-8 rounded cursor-pointer border border-[var(--color-border)]"
                    aria-label={t('tabColor')}
                  />
                  <InputText
                    value={field.value ?? ''}
                    onChange={(e) => field.onChange(e.target.value)}
                    placeholder="#3b82f6"
                    className="flex-1 text-xs"
                  />
                </div>
              )}
            />
          </div>
          <div className="w-32">
            <label className="block text-sm font-medium mb-1">{t('tabLabel')}</label>
            <Controller
              name="tabLabel"
              control={control}
              render={({ field }) => (
                <InputText {...field} className="w-full text-xs" placeholder={t('tabLabelPlaceholder')} />
              )}
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('tabIcon')}</label>
          <Controller
            name="icon"
            control={control}
            render={({ field }) => (
              <InputText
                {...field}
                className="w-full text-xs"
                placeholder="e.g. home, medical_services"
              />
            )}
          />
          <p className="mt-1 text-xs text-[var(--color-muted)]">{t('tabIconHint')}</p>
        </div>
      </form>
    </Dialog>
  );
}

// ─── Service detail panel ─────────────────────────────────────────────────────

interface ServiceDetailProps {
  service: FormEngineService;
  allForms: WorkbenchForm[];
  projectLanguages: string[];
  componentId?: string;
  onEdit: () => void;
  onDelete: () => void;
}

function ServiceDetail({ service, allForms, projectLanguages, componentId, onEdit, onDelete }: ServiceDetailProps) {
  const t = useTranslations('formEngine.services');
  const [activeLang] = useState(projectLanguages[0] ?? 'en');
  const qc = useQueryClient();

  const formIdsQuery = useQuery<string[]>({
    queryKey: ['form-engine', 'service-forms', service.id],
    queryFn: () => getServiceFormIds(service.id),
  });

  const assignMutation = useMutation({
    mutationFn: (formIds: string[]) => setServiceForms(service.id, formIds),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['form-engine', 'service-forms', service.id] }),
  });

  const unassignMutation = useMutation({
    mutationFn: (formId: string) => unassignFormFromService(service.id, formId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['form-engine', 'service-forms', service.id] }),
  });

  return (
    <div className="flex flex-col gap-6 p-6 overflow-y-auto">
      {/* Service header */}
      <div className="flex items-start gap-4">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {service.color && (
            <span
              className="shrink-0 w-4 h-4 rounded-full"
              style={{ background: service.color }}
            />
          )}
          {service.icon && (
            <span className="material-symbols-outlined text-2xl shrink-0" aria-hidden>
              {service.icon}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-lg font-semibold truncate">{service.name}</h2>
            {service.description && (
              <p className="text-sm text-[var(--color-muted)] mt-0.5">{service.description}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onEdit}
            className="rounded border border-[var(--color-border)] px-3 py-1.5 text-xs hover:bg-[var(--color-hover)]"
          >
            {t('edit')}
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="rounded border border-red-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
          >
            {t('delete')}
          </button>
        </div>
      </div>

      {/* Branding strip */}
      {(service.tabLabel || service.color) && (
        <div className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] px-4 py-3 text-sm">
          <span className="text-[var(--color-muted)] text-xs">{t('tabPreview')}</span>
          <span
            className="rounded px-3 py-1 text-white text-xs font-medium"
            style={{ background: service.color ?? 'var(--color-primary)' }}
          >
            {service.tabLabel || service.name}
          </span>
        </div>
      )}

      {/* Form assignment matrix */}
      {formIdsQuery.isLoading ? (
        <p className="text-sm text-[var(--color-muted)]">{t('loadingForms')}</p>
      ) : (
        <ServiceFormMatrix
          service={service}
          allForms={allForms}
          assignedFormIds={formIdsQuery.data ?? []}
          activeLang={activeLang}
          onAssignForms={async (ids) => { await assignMutation.mutateAsync(ids); }}
          onUnassignForm={async (id) => { await unassignMutation.mutateAsync(id); }}
        />
      )}
    </div>
  );
}

// ─── Main ServiceEditor ───────────────────────────────────────────────────────

export interface ServiceEditorProps {
  componentId?: string;
  projectLanguages: string[];
}

export function ServiceEditor({ componentId, projectLanguages }: ServiceEditorProps) {
  const t = useTranslations('formEngine.services');
  const qc = useQueryClient();

  const { data: services = [], isLoading, error } = useQuery<FormEngineService[]>({
    queryKey: ['form-engine', 'services', componentId],
    queryFn: () => listServices(componentId),
  });

  const { data: allForms = [] } = useQuery<WorkbenchForm[]>({
    queryKey: ['form-engine', 'workbench-forms', componentId],
    queryFn: () => listWorkbenchForms({ componentId }),
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editSvc, setEditSvc] = useState<FormEngineService | null>(null);

  const selectedService = services.find((s) => s.id === selectedId) ?? null;

  const createMutation = useMutation({
    mutationFn: (vals: ServiceFormValues) =>
      createService({
        name: vals.name,
        description: vals.description ?? '',
        color: vals.color ?? null,
        icon: vals.icon ?? null,
        tabLabel: vals.tabLabel ?? null,
        nameI18n: null,
        tabLabelI18n: null,
        projectId: '',
        componentId: componentId ?? null,
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['form-engine', 'services'] });
      setSelectedId(created.id);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, vals }: { id: string; vals: ServiceFormValues }) =>
      updateService(id, {
        name: vals.name,
        description: vals.description ?? '',
        color: vals.color ?? null,
        icon: vals.icon ?? null,
        tabLabel: vals.tabLabel ?? null,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['form-engine', 'services'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteService(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['form-engine', 'services'] });
      setSelectedId(null);
    },
  });

  const handleDeleteService = useCallback(async () => {
    if (!selectedService) return;
    if (!confirm(t('deleteServiceConfirm', { name: selectedService.name }))) return;
    deleteMutation.mutate(selectedService.id);
  }, [selectedService, deleteMutation, t]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-[var(--color-muted)]">
        {t('loading')}
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-4 py-8 text-center text-sm text-red-600">{t('loadError')}</div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden rounded-lg border border-[var(--color-border)]">
      {/* Left: service list */}
      <div className="w-64 shrink-0">
        <ServiceList
          services={services}
          selectedId={selectedId}
          onSelect={(svc) => setSelectedId(svc.id)}
          onCreateService={() => setCreateOpen(true)}
        />
      </div>

      {/* Right: detail panel */}
      <div className="flex-1 overflow-hidden">
        {selectedService ? (
          <ServiceDetail
            service={selectedService}
            allForms={allForms}
            projectLanguages={projectLanguages}
            componentId={componentId}
            onEdit={() => setEditSvc(selectedService)}
            onDelete={handleDeleteService}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-sm text-[var(--color-muted)]">
            {t('selectServicePrompt')}
          </div>
        )}
      </div>

      {/* Create dialog */}
      <ServiceDialog
        open={createOpen}
        title={t('newService')}
        onSave={async (vals) => { await createMutation.mutateAsync(vals); }}
        onClose={() => setCreateOpen(false)}
      />

      {/* Edit dialog */}
      {editSvc && (
        <ServiceDialog
          open={true}
          title={t('editService')}
          defaultValues={{
            name: editSvc.name,
            description: editSvc.description ?? '',
            color: editSvc.color ?? '',
            icon: editSvc.icon ?? '',
            tabLabel: editSvc.tabLabel ?? '',
          }}
          onSave={async (vals) => {
            await updateMutation.mutateAsync({ id: editSvc.id, vals });
            setEditSvc(null);
          }}
          onClose={() => setEditSvc(null)}
        />
      )}
    </div>
  );
}
