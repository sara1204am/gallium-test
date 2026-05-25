// REQ-26: beneficiary Forms tab — lists every form assigned to this
// beneficiary plus quick links to fill / re-open the latest response.

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';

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

export default function BeneficiaryFormsPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const t = useTranslations('forms');
  const [rows, setRows] = useState<AssignmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/beneficiaries/${encodeURIComponent(id)}/forms`, { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`http_${res.status}`);
        return res.json() as Promise<{ items: AssignmentRow[] }>;
      })
      .then((data) => {
        if (cancelled) return;
        setRows(data.items);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'unknown');
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <main style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ fontSize: 20, fontWeight: 600 }}>{t('list.title')}</h1>
        <Link href={`/beneficiaries/${id}`} style={{ fontSize: 13 }}>
          ← Back to profile
        </Link>
      </header>

      {error && <div role="alert" style={{ color: 'var(--color-danger)' }}>Failed: {error}</div>}

      <DataTable
        value={rows}
        loading={loading}
        emptyMessage={t('list.empty')}
        size="small"
        stripedRows
      >
        <Column field="formName" header="Form" sortable />
        <Column
          field="status"
          header="Status"
          body={(row: AssignmentRow) => (
            <Tag
              value={row.status}
              severity={
                row.status === 'completed'
                  ? 'success'
                  : row.status === 'overdue'
                  ? 'danger'
                  : 'info'
              }
            />
          )}
          sortable
        />
        <Column
          field="assignedAt"
          header="Assigned"
          body={(row: AssignmentRow) => new Date(row.assignedAt).toLocaleDateString()}
          sortable
        />
        <Column
          field="dueAt"
          header="Due"
          body={(row: AssignmentRow) =>
            row.dueAt ? new Date(row.dueAt).toLocaleDateString() : '—'
          }
        />
        <Column
          header="Open"
          body={(row: AssignmentRow) => (
            <Link
              href={`/forms/${row.formSlug}?recordModel=beneficiary&recordId=${encodeURIComponent(id)}`}
              style={{ color: 'var(--color-primary)' }}
            >
              Open
            </Link>
          )}
        />
      </DataTable>
    </main>
  );
}
