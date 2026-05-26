'use client';

// Form Engine — Workbench screen (spec §5).
//
// Master-detail authoring inbox, rendered inside the section chrome (breadcrumb +
// H1 + sub-nav) from the route layout. A toolbar above the MasterDetail carries
// a Service selector (All forms / Unassigned / each service) that filters the
// list, plus an "Upload documents" toggle that reveals an INLINE drag-and-drop
// dropzone (not a modal). Selecting a row opens its ingest-pipeline detail.
//
// Data flow:
//   • `useWorkbenchForms({ componentId })`  — the list (self-healing 3s poll while
//     any form is `analyzing`).
//   • `useServices(componentId)`            — the service combobox + client-side
//     service filtering (a service's `formIds` are the resolved N:N matrix).
//   • `useUploadFile()` (in UploadDropzone) — POST /files → MinIO + a new
//     workbench-form at status `uploaded`; AI analysis is Phase 8.
//   • `useDeleteWorkbenchForm()`            — per-row delete (not common/seed).
//
// URL filters: `?component=<id>` scopes the whole screen to a component (falls
// back to the project's active component); `?service=<id>` pre-selects a service
// in the combobox. Both are honored on mount.

import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import type { WorkbenchForm } from '@ga10/shared';
import {
  useWorkbenchForms,
  useServices,
  useProjectOverview,
  useDeleteWorkbenchForm,
} from '../hooks/useFormEngine';
import { useWorkbenchIngestProgress } from '../hooks/useWorkbenchIngestProgress';
import { MasterDetail } from '../ui/MasterDetail';
import { WorkbenchList } from './WorkbenchList';
import { WorkbenchDetail } from './WorkbenchDetail';
import { UploadDropzone } from './UploadDropzone';
import './workbench.css';

/** Sentinel option values for the service combobox. */
const SERVICE_ALL = '__all__';
const SERVICE_UNASSIGNED = '__unassigned__';

export function Workbench() {
  const t = useTranslations('formEngine.workbench');
  const toastRef = useRef<Toast>(null);
  const searchParams = useSearchParams();

  const componentParam = searchParams.get('component');
  const serviceParam = searchParams.get('service');

  // Component scope: the URL param wins; otherwise the project's active one.
  const overview = useProjectOverview();
  const componentId =
    componentParam ?? overview.data?.project.activeComponentId ?? undefined;

  const formsQuery = useWorkbenchForms(
    componentId ? { componentId } : {},
  );
  const servicesQuery = useServices(componentId);
  const deleteForm = useDeleteWorkbenchForm();

  // Live AI ingest progress (Phase 8b). Subscribes to the analyze/translate WS
  // events, advances the per-form tracker, toasts on completion, and invalidates
  // the workbench-forms query so detected metadata / status reconcile.
  const { progressById } = useWorkbenchIngestProgress({
    onAnalyzeDone: (e) =>
      toastRef.current?.show({
        severity: 'success',
        detail: t('analyzeDone', { fieldCount: e.fieldCount }),
        life: 4000,
      }),
    onAnalyzeError: (e) =>
      toastRef.current?.show({
        severity: 'error',
        detail: t('analyzeFailed', { error: e.error }),
        life: 5000,
      }),
    onTranslateDone: (e) =>
      toastRef.current?.show({
        severity: 'success',
        detail: t('translateDone', {
          languages: e.translatedLanguages.join(', ').toUpperCase(),
        }),
        life: 4000,
      }),
    onTranslateError: (e) =>
      toastRef.current?.show({
        severity: 'error',
        detail: t('translateFailed', { error: e.error }),
        life: 5000,
      }),
  });

  // Combobox selection — defaults to the `?service` param, else "All forms".
  const [serviceFilter, setServiceFilter] = useState<string>(
    serviceParam ?? SERVICE_ALL,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);

  const forms = useMemo(() => formsQuery.data ?? [], [formsQuery.data]);
  const services = useMemo(
    () => servicesQuery.data ?? [],
    [servicesQuery.data],
  );

  // Service filter is client-side: each service carries its resolved `formIds`.
  const filteredForms = useMemo(() => {
    if (serviceFilter === SERVICE_ALL) return forms;
    if (serviceFilter === SERVICE_UNASSIGNED) {
      const assigned = new Set(services.flatMap((s) => s.formIds));
      return forms.filter((f) => !assigned.has(f.id));
    }
    const svc = services.find((s) => s.id === serviceFilter);
    if (!svc) return forms;
    const ids = new Set(svc.formIds);
    return forms.filter((f) => ids.has(f.id));
  }, [forms, services, serviceFilter]);

  const serviceOptions = useMemo(
    () => [
      { label: t('serviceAll'), value: SERVICE_ALL },
      { label: t('serviceUnassigned'), value: SERVICE_UNASSIGNED },
      ...services.map((s) => ({ label: s.name, value: s.id })),
    ],
    [services, t],
  );

  const selected = useMemo(
    () => filteredForms.find((f) => f.id === selectedId) ?? null,
    [filteredForms, selectedId],
  );

  function handleDelete(form: WorkbenchForm) {
    confirmDialog({
      message: t('deleteConfirm', { title: form.title }),
      header: t('deleteForm'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: () => {
        deleteForm.mutate(form.id, {
          onSuccess: () => {
            if (selectedId === form.id) setSelectedId(null);
            toastRef.current?.show({
              severity: 'success',
              detail: t('deleteSuccess'),
              life: 3000,
            });
          },
          onError: (err) => {
            toastRef.current?.show({
              severity: 'error',
              detail: err instanceof Error ? err.message : t('deleteError'),
              life: 4000,
            });
          },
        });
      },
    });
  }

  function handleUploaded(formId: string) {
    setShowUpload(false);
    setSelectedId(formId);
  }

  const list = (() => {
    if (formsQuery.isLoading) {
      return (
        <div className="fe-wb-list-state" role="status">
          <i className="pi pi-spinner pi-spin" aria-hidden />
          {t('loading')}
        </div>
      );
    }
    if (formsQuery.isError) {
      return (
        <div className="fe-wb-list-state" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden />
          {t('loadError')}
        </div>
      );
    }
    return (
      <WorkbenchList
        forms={filteredForms}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onDelete={handleDelete}
      />
    );
  })();

  return (
    <div className="fe-wb">
      <Toast ref={toastRef} position="top-right" />
      <ConfirmDialog />

      <div className="fe-wb-toolbar">
        <div className="fe-wb-toolbar-service">
          <label htmlFor="fe-wb-service">{t('serviceLabel')}</label>
          <Dropdown
            inputId="fe-wb-service"
            value={serviceFilter}
            options={serviceOptions}
            onChange={(e) => setServiceFilter(e.value)}
          />
        </div>
        <Button
          icon={showUpload ? 'pi pi-times' : 'pi pi-cloud-upload'}
          label={showUpload ? t('uploadToggleHide') : t('uploadToggle')}
          outlined
          onClick={() => setShowUpload((v) => !v)}
          aria-expanded={showUpload}
        />
      </div>

      {showUpload && (
        <UploadDropzone
          onUploaded={handleUploaded}
          onError={(message) =>
            toastRef.current?.show({
              severity: 'error',
              detail: message,
              life: 4000,
            })
          }
        />
      )}

      <MasterDetail
        list={list}
        detail={
          selected ? (
            <WorkbenchDetail
              form={selected}
              progress={progressById[selected.id]}
            />
          ) : undefined
        }
        emptyIcon="pi pi-arrow-left"
        empty={
          <div className="fe-master-detail-empty">
            <i className="pi pi-arrow-left" aria-hidden />
            <p>{t('emptyDetail')}</p>
          </div>
        }
        detailOpen={selected != null}
      />
    </div>
  );
}
