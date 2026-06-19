// REQ-26: beneficiary Forms tab — lists every form assigned to this
// beneficiary plus the assign workflow (assign a published form with optional
// due date, mark complete, unassign) and quick links to fill / re-open the
// latest response. Restored + rewired in Phase 7b.

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { Button } from 'primereact/button';

interface AssignmentRow {
  id: string;
  formDefinitionId: string;
  formName: string;
  formSlug: string;
  assignedAt: string;
  dueAt: string | null;
  completedAt: string | null;
  status: string;
}

interface AssignableForm {
  id: string;
  slug: string;
  name: string;
  version: number;
}

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

export default function BeneficiaryFormsPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const t = useTranslations('forms');
  const tInt = useTranslations('integrations.beneficiaryForms');
  const tCommon = useTranslations('common');

  const [rows, setRows] = useState<AssignmentRow[]>([]);
  const [assignable, setAssignable] = useState<AssignableForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedForm, setSelectedForm] = useState<string | null>(null);
  const [dueAt, setDueAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/beneficiaries/${encodeURIComponent(id)}/forms`, {
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error(`http_${res.status}`);
      const data = (await res.json()) as { items: AssignmentRow[]; assignable: AssignableForm[] };
      setRows(data.items);
      setAssignable(data.assignable);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'unknown');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const assign = async () => {
    if (!selectedForm) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/beneficiaries/${encodeURIComponent(id)}/forms`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ formDefinitionId: selectedForm, dueAt: dueAt ? dueAt.toISOString() : null }),
      });
      if (!res.ok) throw new Error(`http_${res.status}`);
      setSelectedForm(null);
      setDueAt(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'unknown');
    } finally {
      setBusy(false);
    }
  };

  const complete = async (assignmentId: string) => {
    const res = await fetch(
      `/api/beneficiaries/${encodeURIComponent(id)}/forms/${encodeURIComponent(assignmentId)}`,
      {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ status: 'completed' }),
      },
    );
    if (res.ok) await reload();
  };

  const unassign = async (assignmentId: string) => {
    const res = await fetch(
      `/api/beneficiaries/${encodeURIComponent(id)}/forms/${encodeURIComponent(assignmentId)}`,
      { method: 'DELETE', credentials: 'same-origin', headers: { 'x-csrf-token': getCsrf() } },
    );
    if (res.ok) await reload();
  };

  // Open an assignment by minting a single-use `form_access_token` bound to
  // the form's `form_standalone` and routing to `/f/<token>`. The `/forms`
  // runtime UI was removed; this endpoint is the only way staff (or a portal-
  // logged-in beneficiary) can reach the renderer for an assigned form.
  const open = async (assignmentId: string) => {
    setError(null);
    try {
      const res = await fetch(
        `/api/beneficiaries/${encodeURIComponent(id)}/forms/${encodeURIComponent(assignmentId)}/token`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        },
      );
      if (!res.ok) throw new Error(`http_${res.status}`);
      const data = (await res.json()) as { url: string };
      // The token URL is single-use; open in a new tab so staff keep the
      // beneficiary context behind.
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'unknown');
    }
  };

  return (
    <main style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ fontSize: 20, fontWeight: 600 }}>{t('list.title')}</h1>
        <Link href={`/beneficiaries/${id}`} style={{ fontSize: 13 }}>
          {tCommon('back')}
        </Link>
      </header>

      {error && (
        <div role="alert" style={{ color: 'var(--color-danger)' }}>
          {tInt('loadFailed', { msg: error })}
        </div>
      )}

      <section
        style={{
          display: 'flex',
          gap: 8,
          alignItems: 'flex-end',
          flexWrap: 'wrap',
          padding: 12,
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="forms-page-assign-form" style={{ fontSize: 12, color: 'var(--color-muted)' }}>{tInt('assignForm')}</label>
          <Dropdown
            inputId="forms-page-assign-form"
            value={selectedForm}
            options={assignable}
            optionLabel="name"
            optionValue="id"
            onChange={(e) => setSelectedForm(e.value)}
            placeholder={tInt('selectForm')}
            filter
            style={{ minWidth: 240 }}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 12, color: 'var(--color-muted)' }}>{tInt('dueDate')}</label>
          <Calendar value={dueAt} onChange={(e) => setDueAt((e.value as Date) ?? null)} showIcon />
        </div>
        <Button
          label={tInt('assign')}
          icon="pi pi-plus"
          onClick={assign}
          disabled={!selectedForm || busy}
          loading={busy}
        />
      </section>

      <DataTable value={rows} loading={loading} emptyMessage={t('list.empty')} size="small" stripedRows>
        <Column field="formName" header={tInt('cols.form')} sortable />
        <Column
          field="status"
          header={tInt('cols.status')}
          body={(row: AssignmentRow) => (
            <Tag
              value={row.status}
              severity={
                row.status === 'completed' ? 'success' : row.status === 'overdue' ? 'danger' : 'info'
              }
            />
          )}
          sortable
        />
        <Column
          field="assignedAt"
          header={tInt('cols.assigned')}
          body={(row: AssignmentRow) => new Date(row.assignedAt).toLocaleDateString()}
          sortable
        />
        <Column
          field="dueAt"
          header={tInt('cols.due')}
          body={(row: AssignmentRow) => (row.dueAt ? new Date(row.dueAt).toLocaleDateString() : '—')}
        />
        <Column
          header={tInt('cols.actions')}
          body={(row: AssignmentRow) => (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => open(row.id)}
                style={{ background: 'none', border: 'none', color: 'var(--color-primary)', cursor: 'pointer', padding: 0 }}
              >
                {tInt('open')}
              </button>
              {row.status !== 'completed' && (
                <button
                  type="button"
                  onClick={() => complete(row.id)}
                  style={{ background: 'none', border: 'none', color: 'var(--color-primary)', cursor: 'pointer', padding: 0 }}
                >
                  {tInt('markComplete')}
                </button>
              )}
              <button
                type="button"
                onClick={() => unassign(row.id)}
                style={{ background: 'none', border: 'none', color: 'var(--color-danger)', cursor: 'pointer', padding: 0 }}
              >
                {tInt('unassign')}
              </button>
            </div>
          )}
        />
      </DataTable>
    </main>
  );
}
