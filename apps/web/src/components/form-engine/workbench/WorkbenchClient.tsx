'use client';

// Form Engine — workbench screen client component.
//
// Master-detail workbench (Casper `fe-workbench.js`, rewritten idiomatically):
//   - left:  service filter + form list (search / sort)  → WorkbenchFormList
//   - right: detail pane for the selected form           → WorkbenchDetail
//   - top:   source-document upload + ingest entry point → SourceFileUpload
//
// Data is TanStack Query against `/api/form-engine/*` (FE-2). Component +
// service scope is read from the `component` query-param so the dashboard can
// deep-link into a component's workbench.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import {
  useComponent,
  useDeleteWorkbenchForm,
  useServices,
  useWorkbenchForms,
} from '../hooks/useFormEngine';
import { SourceFileUpload } from '../upload/SourceFileUpload';
import { ComponentDetail } from './ComponentDetail';
import { WorkbenchDetail } from './WorkbenchDetail';
import { WorkbenchFormList } from './WorkbenchFormList';

interface WorkbenchClientProps {
  /** Component scope; null = whole project. */
  componentId: string | null;
}

export function WorkbenchClient({ componentId }: WorkbenchClientProps) {
  const t = useTranslations('formEngine.workbench');
  const [serviceId, setServiceId] = useState<string>('');
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const componentQuery = useComponent(componentId);
  const servicesQuery = useServices(componentId ?? undefined);
  const formsQuery = useWorkbenchForms({
    componentId: componentId ?? undefined,
    serviceId: serviceId || undefined,
  });
  const deleteForm = useDeleteWorkbenchForm();

  const forms = useMemo(() => formsQuery.data ?? [], [formsQuery.data]);
  const selectedForm = useMemo(
    () => forms.find((f) => f.id === selectedFormId) ?? null,
    [forms, selectedFormId],
  );

  function onDelete(formId: string) {
    const form = forms.find((f) => f.id === formId);
    const confirmed = window.confirm(
      t('confirmDelete', { name: form?.title ?? t('thisForm') }),
    );
    if (!confirmed) return;
    deleteForm.mutate(formId);
    if (selectedFormId === formId) setSelectedFormId(null);
  }

  const loadError = formsQuery.isError
    ? formsQuery.error instanceof ApiError
      ? t('loadError', { code: formsQuery.error.code })
      : t('loadErrorGeneric')
    : null;

  return (
    <div data-testid="fe-workbench" style={styles.wrap}>
      <div style={styles.toolbar}>
        <div style={styles.filterRow}>
          <label htmlFor="fe-svc-filter" style={styles.filterLabel}>
            {t('serviceFilter')}
          </label>
          <select
            id="fe-svc-filter"
            value={serviceId}
            onChange={(e) => {
              setServiceId(e.target.value);
              setSelectedFormId(null);
            }}
            style={styles.select}
          >
            <option value="">{t('allForms')}</option>
            <option value="unassigned">{t('unassigned')}</option>
            {(servicesQuery.data ?? []).map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setUploadOpen((v) => !v)}
          style={styles.uploadBtn}
          aria-expanded={uploadOpen}
        >
          <i className="pi pi-cloud-upload" />{' '}
          {uploadOpen ? t('hideUpload') : t('uploadDocuments')}
        </button>
      </div>

      {uploadOpen && (
        <SourceFileUpload
          componentId={componentId ?? undefined}
          serviceId={serviceId || undefined}
          onUploaded={(formId) => {
            setSelectedFormId(formId);
            void formsQuery.refetch();
          }}
        />
      )}

      {loadError && <div style={styles.error}>{loadError}</div>}

      <div style={styles.masterDetail}>
        <aside style={styles.master}>
          {formsQuery.isPending ? (
            <p style={styles.muted}>{t('loading')}</p>
          ) : (
            <WorkbenchFormList
              forms={forms}
              selectedFormId={selectedFormId}
              onSelect={setSelectedFormId}
              onDelete={onDelete}
            />
          )}
        </aside>

        <section style={styles.detail}>
          {selectedForm ? (
            <WorkbenchDetail form={selectedForm} />
          ) : componentQuery.data ? (
            <ComponentDetail
              component={componentQuery.data}
              services={servicesQuery.data ?? []}
              formCount={forms.length}
            />
          ) : (
            <div style={styles.placeholder}>
              <i
                className="pi pi-arrow-left"
                style={{ fontSize: 18, color: 'var(--color-muted)' }}
              />
              <p style={styles.muted}>{t('selectFormHint')}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 16 },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  filterRow: { display: 'flex', alignItems: 'center', gap: 8 },
  filterLabel: { fontSize: 12, color: 'var(--color-muted)' },
  select: {
    fontSize: 13,
    padding: '6px 8px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    background: 'var(--color-bg)',
  },
  uploadBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '7px 12px',
    fontSize: 13,
    cursor: 'pointer',
  },
  masterDetail: {
    display: 'grid',
    gridTemplateColumns: 'minmax(260px, 340px) 1fr',
    gap: 20,
    alignItems: 'start',
  },
  master: {
    borderInlineEnd: '1px solid var(--color-border)',
    paddingInlineEnd: 16,
  },
  detail: { minWidth: 0 },
  placeholder: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    padding: '48px 16px',
    textAlign: 'center',
  },
  muted: { fontSize: 13, color: 'var(--color-muted)', margin: 0 },
  error: {
    color: 'var(--color-danger, #dc2626)',
    fontSize: 13,
    background: 'color-mix(in srgb, var(--color-danger, #dc2626) 8%, transparent)',
    border: '1px solid color-mix(in srgb, var(--color-danger, #dc2626) 30%, transparent)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
  },
};
