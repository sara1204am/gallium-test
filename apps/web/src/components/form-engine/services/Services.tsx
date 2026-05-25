'use client';

// Form Engine — Services screen (spec §8).
//
// Master-detail manager of runtime service tabs and their N:N form assignments,
// rendered inside the section chrome (breadcrumb + H1 + sub-nav) from the route
// layout. The left `ServiceList` carries "+ New service" and the service rows.
// Selecting a service opens the right-hand `ServiceFormMatrix` (Assigned forms
// table + Assign / unassign). The New/Edit dialog runs `useCreateService` /
// `useUpdateService`.
//
// Data flow:
//   • `useServices(componentId)`   — the service list.
//   • `useProjectOverview()`       — the active-component scope.
//   • `useServiceForms(id)`        — the selected service's assigned form ids.
//   • `useWorkbenchForms({…})`     — resolve assigned forms + the assignable list
//                                     (only `ready`/`approved` are assignable).
//   • `useCreateService` / `useUpdateService` / `useDeleteService` — meta mutations.
//   • `useSetServiceForms`         — full-replace the assignment list.
//
// URL filter: `?component=<id>` scopes the screen to a component (falling back to
// the project's active component).

import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import type { FormEngineService, WorkbenchForm } from '@ga10/shared';
import {
  useServices,
  useProjectOverview,
  useServiceForms,
  useWorkbenchForms,
  useCreateService,
  useUpdateService,
  useDeleteService,
  useSetServiceForms,
} from '../hooks/useFormEngine';
import { MasterDetail } from '../ui/MasterDetail';
import { ServiceList } from './ServiceList';
import { ServiceFormMatrix } from './ServiceFormMatrix';
import {
  ServiceDialog,
  DEFAULT_COLOR,
  type ServiceDialogValues,
} from './ServiceDialog';
import { AssignFormsDialog } from './AssignFormsDialog';
import './services.css';

type DialogState =
  | { open: false }
  | { open: true; mode: 'create' }
  | { open: true; mode: 'edit'; service: FormEngineService };

/** Statuses a form must be in to be assignable to a service. */
const ASSIGNABLE_STATUSES = new Set(['ready', 'approved']);

export function Services() {
  const t = useTranslations('formEngine.services');
  const toastRef = useRef<Toast>(null);
  const searchParams = useSearchParams();

  const componentParam = searchParams.get('component');
  const overview = useProjectOverview();
  const componentId =
    componentParam ?? overview.data?.project.activeComponentId ?? undefined;

  const servicesQuery = useServices(componentId);
  const formsQuery = useWorkbenchForms(componentId ? { componentId } : {});
  const createService = useCreateService();
  const updateService = useUpdateService();
  const deleteService = useDeleteService();
  const setServiceForms = useSetServiceForms();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>({ open: false });
  const [assignOpen, setAssignOpen] = useState(false);

  const services = useMemo(
    () => servicesQuery.data ?? [],
    [servicesQuery.data],
  );
  const forms = useMemo(() => formsQuery.data ?? [], [formsQuery.data]);

  const selected = useMemo(
    () => services.find((s) => s.id === selectedId) ?? null,
    [services, selectedId],
  );

  // The selected service's assigned form ids (authoritative junction).
  const serviceFormsQuery = useServiceForms(selectedId);
  const assignedIds = useMemo(
    () => serviceFormsQuery.data ?? [],
    [serviceFormsQuery.data],
  );

  // Resolve assigned ids → forms (preserve the assignment order).
  const formById = useMemo(() => {
    const map = new Map<string, WorkbenchForm>();
    for (const f of forms) map.set(f.id, f);
    return map;
  }, [forms]);

  const assignedForms = useMemo(
    () =>
      assignedIds
        .map((id) => formById.get(id))
        .filter((f): f is WorkbenchForm => f != null),
    [assignedIds, formById],
  );

  // Assignable list: only ready/approved forms.
  const assignableForms = useMemo(
    () => forms.filter((f) => ASSIGNABLE_STATUSES.has(f.status)),
    [forms],
  );

  function toast(
    severity: 'success' | 'error',
    detail: string,
    life = severity === 'error' ? 4000 : 3000,
  ) {
    toastRef.current?.show({ severity, detail, life });
  }

  function handleSaveDialog(values: ServiceDialogValues) {
    if (!dialog.open) return;
    if (dialog.mode === 'create') {
      createService.mutate(
        {
          name: values.name,
          description: values.description,
          color: values.color || DEFAULT_COLOR,
          tabLabel: values.tabLabel || null,
          icon: values.icon || null,
          componentId: componentId ?? null,
        },
        {
          onSuccess: (created) => {
            setDialog({ open: false });
            setSelectedId(created.id);
            toast('success', t('createSuccess'));
          },
          onError: (err) =>
            toast(
              'error',
              err instanceof Error ? err.message : t('createError'),
            ),
        },
      );
    } else {
      updateService.mutate(
        {
          id: dialog.service.id,
          input: {
            name: values.name,
            description: values.description,
            color: values.color || DEFAULT_COLOR,
            tabLabel: values.tabLabel || null,
            icon: values.icon || null,
          },
        },
        {
          onSuccess: () => {
            setDialog({ open: false });
            toast('success', t('updateSuccess'));
          },
          onError: (err) =>
            toast(
              'error',
              err instanceof Error ? err.message : t('updateError'),
            ),
        },
      );
    }
  }

  function handleDelete(service: FormEngineService) {
    confirmDialog({
      message: t('deleteConfirm', { name: service.name }),
      header: t('deleteService'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: () => {
        deleteService.mutate(service.id, {
          onSuccess: () => {
            if (selectedId === service.id) setSelectedId(null);
            toast('success', t('deleteSuccess'));
          },
          onError: (err) =>
            toast(
              'error',
              err instanceof Error ? err.message : t('deleteError'),
            ),
        });
      },
    });
  }

  function handleAssign(formIds: string[]) {
    if (!selected) return;
    setServiceForms.mutate(
      { serviceId: selected.id, formIds },
      {
        onSuccess: () => {
          setAssignOpen(false);
          toast('success', t('assignSuccess'));
        },
        onError: (err) =>
          toast('error', err instanceof Error ? err.message : t('assignError')),
      },
    );
  }

  function handleUnassign(form: WorkbenchForm) {
    if (!selected) return;
    confirmDialog({
      message: t('unassignConfirm', { name: form.title || t('untitledForm') }),
      header: t('unassign'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: () => {
        const next = assignedIds.filter((id) => id !== form.id);
        setServiceForms.mutate(
          { serviceId: selected.id, formIds: next },
          {
            onSuccess: () => toast('success', t('unassignSuccess')),
            onError: (err) =>
              toast(
                'error',
                err instanceof Error ? err.message : t('assignError'),
              ),
          },
        );
      },
    });
  }

  const list = (() => {
    if (servicesQuery.isLoading) {
      return (
        <div className="fe-svc-list-state" role="status">
          <i className="pi pi-spinner pi-spin" aria-hidden />
          {t('loading')}
        </div>
      );
    }
    if (servicesQuery.isError) {
      return (
        <div className="fe-svc-list-state" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden />
          {t('loadError')}
        </div>
      );
    }
    return (
      <ServiceList
        services={services}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onNewService={() => setDialog({ open: true, mode: 'create' })}
      />
    );
  })();

  return (
    <div className="fe-svc">
      <Toast ref={toastRef} position="top-right" />
      <ConfirmDialog />

      <MasterDetail
        list={list}
        detail={
          selected ? (
            <ServiceFormMatrix
              key={selected.id}
              service={selected}
              assignedForms={assignedForms}
              onEdit={() =>
                setDialog({ open: true, mode: 'edit', service: selected })
              }
              onDelete={() => handleDelete(selected)}
              onOpenAssign={() => setAssignOpen(true)}
              onUnassign={handleUnassign}
            />
          ) : undefined
        }
        emptyIcon="pi pi-sitemap"
        empty={
          <div className="fe-master-detail-empty">
            <i className="pi pi-sitemap" aria-hidden />
            <p>{t('emptyDetail')}</p>
          </div>
        }
        detailOpen={selected != null}
      />

      <ServiceDialog
        open={dialog.open}
        mode={dialog.open ? dialog.mode : 'create'}
        saving={createService.isPending || updateService.isPending}
        initial={
          dialog.open && dialog.mode === 'edit'
            ? {
                name: dialog.service.name,
                description: dialog.service.description ?? '',
                color: dialog.service.color ?? DEFAULT_COLOR,
                tabLabel: dialog.service.tabLabel ?? '',
                icon: dialog.service.icon ?? '',
              }
            : undefined
        }
        onClose={() => setDialog({ open: false })}
        onSave={handleSaveDialog}
      />

      <AssignFormsDialog
        open={assignOpen}
        forms={assignableForms}
        assignedIds={assignedIds}
        saving={setServiceForms.isPending}
        onClose={() => setAssignOpen(false)}
        onAssign={handleAssign}
      />
    </div>
  );
}
