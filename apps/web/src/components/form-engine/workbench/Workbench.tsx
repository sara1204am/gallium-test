'use client';

// Form Engine — Workbench screen (spec §5).
//
// Faithful port of the Claude Design prototype `WorkbenchView`
// (tmp/form_engine/src/workbench.jsx). Lives inside the section chrome
// (breadcrumb + H1 + sub-nav) supplied by the route layout. Top to bottom:
//   • Toolbar     — Service combobox (All forms / Unassigned / each service)
//                   + right-aligned "+ Add form" primary dropdown (Upload a
//                   document / Create blank form / From template).
//   • Upload zone — Inline dashed warm card; expanded by "Upload a document".
//                   On upload-success the new workbench-form becomes selected
//                   and the zone collapses.
//   • Master/Det. — 380px scrollable list (left) + sticky detail panel (right);
//                   stacks on narrow viewports.
//
// Data flow:
//   • `useWorkbenchForms({ componentId })`     — the list (self-healing 3s poll
//     while any form is `analyzing`).
//   • `useServices(componentId)`               — the combobox + client-side
//     service filtering (a service's `formIds` are the resolved N:N matrix).
//   • `useUploadFile()` (in UploadDropzone)    — POST /files → MinIO + a new
//     workbench-form at status `uploaded`.
//   • `useDeleteWorkbenchForm()`               — per-row delete (not protected).
//   • `useAnalyzeWorkbenchForm()`              — Re-analyze (in WorkbenchDetail).
//
// URL filters: `?component=<id>` scopes the whole screen to a component (falls
// back to the project's active component); `?service=<id>` pre-selects a service
// in the combobox. Both are honored on mount.

import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { Dropdown } from 'primereact/dropdown';
import type { WorkbenchForm } from '@ga10/shared';
import {
  useWorkbenchForms,
  useServices,
  useProjectOverview,
  useDeleteWorkbenchForm,
} from '../hooks/useFormEngine';
import { useWorkbenchIngestProgress } from '../hooks/useWorkbenchIngestProgress';
import { useMediaQuery, FE_BREAKPOINT_TABLET } from '../hooks/useMediaQuery';
import { WorkbenchList } from './WorkbenchList';
import { WorkbenchDetail } from './WorkbenchDetail';
import { UploadDropzone } from './UploadDropzone';
import { AddFormMenu } from './AddFormMenu';
import { CreateBlankFormDialog } from './CreateBlankFormDialog';
import { WorkbenchTemplateModal } from './WorkbenchTemplateModal';
import './workbench.css';

/** Sentinel option values for the Service combobox. */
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
  // "+ Add form" dropdown state. The menu opens below the trigger and pivots
  // into one of three flows: expand the inline upload dropzone, open the
  // blank-form dialog, or open the templates modal.
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [showBlankDialog, setShowBlankDialog] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);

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

  const selected = useMemo(
    () => filteredForms.find((f) => f.id === selectedId) ?? null,
    [filteredForms, selectedId],
  );

  // Drill-down on narrow viewports: when the parent is ≤1024px and a form is
  // selected, the detail pane fills the area and the list is hidden behind a
  // "Back to list" affordance. Desktop ignores this and always shows both.
  const isNarrow = useMediaQuery(FE_BREAKPOINT_TABLET);
  const detailOpen = isNarrow && selected != null;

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
        <div className="fe-wb-state" role="status">
          <i className="pi pi-spinner pi-spin" aria-hidden />
          {t('loading')}
        </div>
      );
    }
    if (formsQuery.isError) {
      return (
        <div className="fe-wb-state" role="alert">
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
      <ConfirmDialog pt={{ root: { className: "g-confirm" } }} />

      <div className="fe-wb-toolbar">
        <div className="fe-wb-toolbar-service">
          <label htmlFor="fe-wb-service">{t('serviceLabel')}</label>
          <Dropdown
            inputId="fe-wb-service"
            className="fe-wb-service-select"
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.value)}
            options={[
              { label: t('serviceAll'), value: SERVICE_ALL },
              { label: t('serviceUnassigned'), value: SERVICE_UNASSIGNED },
              ...services.map((s) => ({ label: s.name, value: s.id })),
            ]}
          />
        </div>
        <div className="fe-wb-addform-trigger">
          <Button
            className="fe-wb-addform-btn"
            onClick={() => setAddMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={addMenuOpen}
          >
            <i className="pi pi-plus" aria-hidden />
            <span>{t('addForm.label')}</span>
            <i className="pi pi-chevron-down fe-wb-addform-caret" aria-hidden />
          </Button>
          {addMenuOpen && (
            <AddFormMenu
              onClose={() => setAddMenuOpen(false)}
              onUpload={() => {
                setAddMenuOpen(false);
                setShowUpload(true);
              }}
              onBlank={() => {
                setAddMenuOpen(false);
                setShowBlankDialog(true);
              }}
              onTemplate={() => {
                setAddMenuOpen(false);
                setShowTemplateModal(true);
              }}
            />
          )}
        </div>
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

      <div
        className={`fe-wb-grid${detailOpen ? ' is-detail-open' : ''}`}
      >
        <div className="fe-wb-list">{list}</div>
        {selected ? (
          <div className="fe-wb-detail-wrap">
            {isNarrow && (
              <Button
                className="fe-wb-back"
                icon="pi pi-arrow-left"
                label={t('backToList')}
                onClick={() => setSelectedId(null)}
                text
              />
            )}
            <WorkbenchDetail
              form={selected}
              progress={progressById[selected.id]}
            />
          </div>
        ) : (
          // Hidden on narrow viewports — the list already fills the column;
          // showing an empty card below it just wastes vertical space.
          <div className="fe-wb-empty">
            <div className="fe-wb-empty-tile">
              <i className="pi pi-arrow-left" aria-hidden />
            </div>
            <p className="fe-wb-empty-text">{t('emptyDetail')}</p>
          </div>
        )}
      </div>

      <CreateBlankFormDialog
        visible={showBlankDialog}
        onHide={() => setShowBlankDialog(false)}
        componentId={componentId ?? null}
        toastRef={toastRef}
      />
      <WorkbenchTemplateModal
        visible={showTemplateModal}
        onHide={() => setShowTemplateModal(false)}
        componentId={componentId ?? null}
        toastRef={toastRef}
      />
    </div>
  );
}
