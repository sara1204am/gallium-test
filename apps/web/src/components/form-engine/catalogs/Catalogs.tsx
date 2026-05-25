'use client';

// Form Engine — Catalogs screen (spec §7).
//
// Master-detail editor of reusable multilingual option lists, rendered inside the
// section chrome (breadcrumb + H1 + sub-nav) from the route layout. The left
// `CatalogList` carries "+ New catalog", the Editable / Used-as filters, and the
// alphabetical list with usage badges + lock icons. Selecting a catalog opens the
// right-hand option editor (toolbar + options table). The New/Edit dialog runs
// `useCreateCatalog` / `useUpdateCatalog`.
//
// Data flow:
//   • `useCatalogs(componentId)`     — the list.
//   • `useProjectOverview()`         — the language list + active component scope.
//   • `useWorkbenchForms({…})`       — scanned to derive each catalog's "Used as".
//   • `useCreateCatalog` / `useUpdateCatalog` / `useDeleteCatalog` — mutations.
//
// URL filter: `?component=<id>` scopes the screen to a component (falling back to
// the project's active component).

import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import {
  useCatalogs,
  useProjectOverview,
  useWorkbenchForms,
  useCreateCatalog,
  useUpdateCatalog,
  useDeleteCatalog,
} from '../hooks/useFormEngine';
import { MasterDetail } from '../ui/MasterDetail';
import type {
  FormEngineCatalog,
  FormEngineCatalogOption,
} from '@/lib/api/form-engine';
import { CatalogList } from './CatalogList';
import { CatalogOptionEditor } from './CatalogOptionEditor';
import { CatalogDialog, type CatalogDialogValues } from './CatalogDialog';
import { computeCatalogUsage } from './usage';
import './catalogs.css';

type DialogState =
  | { open: false }
  | { open: true; mode: 'create' }
  | { open: true; mode: 'edit'; catalog: FormEngineCatalog };

export function Catalogs() {
  const t = useTranslations('formEngine.catalogs');
  const toastRef = useRef<Toast>(null);
  const searchParams = useSearchParams();

  const componentParam = searchParams.get('component');
  const overview = useProjectOverview();
  const componentId =
    componentParam ?? overview.data?.project.activeComponentId ?? undefined;

  const catalogsQuery = useCatalogs(componentId);
  const formsQuery = useWorkbenchForms(componentId ? { componentId } : {});
  const createCatalog = useCreateCatalog();
  const updateCatalog = useUpdateCatalog();
  const deleteCatalog = useDeleteCatalog();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>({ open: false });

  const catalogs = useMemo(
    () => catalogsQuery.data ?? [],
    [catalogsQuery.data],
  );
  const languages = useMemo(
    () => overview.data?.project.languages ?? ['en'],
    [overview.data],
  );
  const usageMap = useMemo(
    () => computeCatalogUsage(formsQuery.data ?? []),
    [formsQuery.data],
  );

  const selected = useMemo(
    () => catalogs.find((c) => c.id === selectedId) ?? null,
    [catalogs, selectedId],
  );

  function toast(
    severity: 'success' | 'error',
    detail: string,
    life = severity === 'error' ? 4000 : 3000,
  ) {
    toastRef.current?.show({ severity, detail, life });
  }

  function handleSaveDialog(values: CatalogDialogValues) {
    if (!dialog.open) return;
    if (dialog.mode === 'create') {
      createCatalog.mutate(
        {
          name: values.name,
          description: values.description,
          title: values.title || null,
          note: values.note || null,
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
      updateCatalog.mutate(
        {
          id: dialog.catalog.id,
          input: {
            name: values.name,
            description: values.description,
            title: values.title || null,
            note: values.note || null,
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

  function handleSaveOptions(
    catalog: FormEngineCatalog,
    options: FormEngineCatalogOption[],
  ) {
    updateCatalog.mutate(
      { id: catalog.id, input: { options } },
      {
        onSuccess: () => toast('success', t('saveOptionsSuccess')),
        onError: (err) =>
          toast(
            'error',
            err instanceof Error ? err.message : t('saveOptionsError'),
          ),
      },
    );
  }

  function handleDelete(catalog: FormEngineCatalog) {
    confirmDialog({
      message: t('deleteConfirm', { name: catalog.name }),
      header: t('deleteCatalog'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: () => {
        deleteCatalog.mutate(catalog.id, {
          onSuccess: () => {
            if (selectedId === catalog.id) setSelectedId(null);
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

  const list = (() => {
    if (catalogsQuery.isLoading) {
      return (
        <div className="fe-cat-list-state" role="status">
          <i className="pi pi-spinner pi-spin" aria-hidden />
          {t('loading')}
        </div>
      );
    }
    if (catalogsQuery.isError) {
      return (
        <div className="fe-cat-list-state" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden />
          {t('loadError')}
        </div>
      );
    }
    return (
      <CatalogList
        catalogs={catalogs}
        usageMap={usageMap}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onNewCatalog={() => setDialog({ open: true, mode: 'create' })}
      />
    );
  })();

  return (
    <div className="fe-cat">
      <Toast ref={toastRef} position="top-right" />
      <ConfirmDialog />

      <MasterDetail
        list={list}
        detail={
          selected ? (
            <CatalogOptionEditor
              key={selected.id}
              catalog={selected}
              languages={languages}
              saving={updateCatalog.isPending}
              onEdit={() =>
                setDialog({ open: true, mode: 'edit', catalog: selected })
              }
              onDelete={() => handleDelete(selected)}
              onSaveOptions={(options) =>
                handleSaveOptions(selected, options)
              }
            />
          ) : undefined
        }
        emptyIcon="pi pi-tags"
        empty={
          <div className="fe-master-detail-empty">
            <i className="pi pi-tags" aria-hidden />
            <p>{t('emptyDetail')}</p>
          </div>
        }
        detailOpen={selected != null}
      />

      <CatalogDialog
        open={dialog.open}
        mode={dialog.open ? dialog.mode : 'create'}
        saving={createCatalog.isPending || updateCatalog.isPending}
        initial={
          dialog.open && dialog.mode === 'edit'
            ? {
                name: dialog.catalog.name,
                title: dialog.catalog.title ?? '',
                description: dialog.catalog.description ?? '',
                note: dialog.catalog.note ?? '',
              }
            : undefined
        }
        onClose={() => setDialog({ open: false })}
        onSave={handleSaveDialog}
      />
    </div>
  );
}
