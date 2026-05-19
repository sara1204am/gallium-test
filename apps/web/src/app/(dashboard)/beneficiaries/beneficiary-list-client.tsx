'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { DataBrowser } from '@/components/DataBrowser';
import {
  listBeneficiaries,
  deleteBeneficiary,
  updateBeneficiary,
  type BeneficiaryRow,
} from '@/lib/api/beneficiary';
import { listOffices } from '@/lib/api/office';
import type { DataParams, DataPage, RowAction, BulkAction } from '@/components/DataBrowser/types';
import { BENEFICIARY_COLUMNS, BENEFICIARY_FILTERS } from './_browser-schema';

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function bulkBeneficiaries(body: Record<string, unknown>): Promise<void> {
  const csrf = getCsrf();
  const res = await fetch('/api/beneficiaries/bulk', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Bulk operation failed');
}

interface OfficeOption {
  label: string;
  value: string;
}

interface AssignOfficeDialogProps {
  visible: boolean;
  onHide: () => void;
  onConfirm: (officeId: string) => Promise<void>;
}

function AssignOfficeDialog({ visible, onHide, onConfirm }: AssignOfficeDialogProps) {
  const t = useTranslations('dashboardPages');
  const [offices, setOffices] = useState<OfficeOption[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  const onShow = useCallback(async () => {
    if (loaded.current) return;
    loaded.current = true;
    try {
      const result = await listOffices({ limit: 200 });
      setOffices(
        result.rows.map((o) => ({ label: `${o.name ?? o.code} (${o.code})`, value: o.id })),
      );
    } catch {
      setOffices([]);
    }
  }, []);

  async function handleConfirm() {
    if (!selected) return;
    setBusy(true);
    try {
      await onConfirm(selected);
      setSelected(null);
      onHide();
    } finally {
      setBusy(false);
    }
  }

  const footer = (
    <div className="flex justify-end gap-2">
      <Button label={t('beneficiaries.assignDialog.cancel')} outlined onClick={onHide} disabled={busy} />
      <Button label={t('beneficiaries.assignDialog.assign')} icon="pi pi-check" onClick={handleConfirm} loading={busy} disabled={!selected} />
    </div>
  );

  return (
    <Dialog
      header={t('beneficiaries.assignDialog.title')}
      visible={visible}
      style={{ width: '380px' }}
      onHide={onHide}
      onShow={onShow}
      footer={footer}
      modal
    >
      <div className="flex flex-col gap-2 pt-2">
        <label htmlFor="office-select" className="text-sm font-medium text-[var(--color-fg)]">
          {t('beneficiaries.assignDialog.selectLabel')}
        </label>
        <Dropdown
          inputId="office-select"
          value={selected}
          options={offices}
          onChange={(e) => setSelected(e.value as string)}
          placeholder={t('beneficiaries.assignDialog.selectPlaceholder')}
          filter
          filterPlaceholder={t('beneficiaries.assignDialog.filterPlaceholder')}
          className="w-full"
          emptyMessage={t('beneficiaries.assignDialog.emptyMessage')}
        />
      </div>
    </Dialog>
  );
}

export function BeneficiaryListClient() {
  const t = useTranslations('dashboardPages');
  const router = useRouter();
  const [dialogVisible, setDialogVisible] = useState(false);
  const pendingIds = useRef<string[]>([]);

  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<BeneficiaryRow>> => {
      const sort = params.sort ? `${params.sort.field}:${params.sort.dir}` : undefined;
      const result = await listBeneficiaries({
        cursor: params.cursor,
        limit: params.limit,
        sort,
        search: params.search,
        status: params.filters.status as string | undefined,
        genderCt: params.filters.genderCt as string | undefined,
        officeId: params.filters.officeId as string | undefined,
      });
      return { rows: result.rows, nextCursor: result.nextCursor, total: result.total };
    },
    [],
  );

  const onUpdate = useCallback(async (id: string, updates: Partial<BeneficiaryRow>) => {
    await updateBeneficiary(id, {
      status: updates.status as 'active' | 'inactive' | undefined,
      genderCt: updates.genderCt ?? undefined,
      gradeLevel: updates.gradeLevel ?? undefined,
      email: updates.email ?? undefined,
    });
  }, []);

  const rowActions: RowAction<BeneficiaryRow>[] = [
    // Soft-nav to `[id]/edit` opens the edit form as an intercepted modal.
    { label: t('beneficiaries.actions.edit'), onClick: (row) => router.push(`/beneficiaries/${row.id}/edit`) },
    { label: t('beneficiaries.actions.delete'), danger: true, onClick: async (row) => { await deleteBeneficiary(row.id); } },
  ];

  const bulkActions: BulkAction[] = [
    {
      label: t('beneficiaries.actions.deleteSelected'),
      danger: true,
      onClick: async (ids) => { await bulkBeneficiaries({ type: 'delete', ids }); },
    },
    {
      label: t('beneficiaries.actions.assignToOffice'),
      onClick: async (ids) => {
        pendingIds.current = ids;
        setDialogVisible(true);
      },
    },
  ];

  async function handleAssignConfirm(officeId: string) {
    await bulkBeneficiaries({ type: 'assign_office', ids: pendingIds.current, officeId });
  }

  return (
    <>
      <DataBrowser<BeneficiaryRow>
        moduleId="beneficiaries"
        columns={BENEFICIARY_COLUMNS}
        fetchData={fetchData}
        onUpdate={onUpdate}
        onRowClick={(row) => router.push(`/beneficiaries/${row.id}`)}
        rowActions={rowActions}
        bulkActions={bulkActions}
        exportFilename="beneficiaries"
        viewModes={['table', 'card']}
        syncUrl
        emptyStateCta={{ label: t('beneficiaries.addBtn'), href: '/beneficiaries/new' }}
        ai={{
          module: 'beneficiary',
          fields: [
            { name: 'first_name', type: 'text' },
            { name: 'last_name', type: 'text' },
            { name: 'email', type: 'text' },
            { name: 'gender_ct', type: 'enum' },
            { name: 'city_ct', type: 'text' },
            { name: 'status', type: 'enum', enumValues: ['active', 'inactive', 'suspended'] },
            { name: 'birth_date', type: 'date' },
          ],
        }}
      />
      <AssignOfficeDialog
        visible={dialogVisible}
        onHide={() => setDialogVisible(false)}
        onConfirm={handleAssignConfirm}
      />
    </>
  );
}
