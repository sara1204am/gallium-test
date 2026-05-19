'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DataBrowser } from '@/components/DataBrowser';
import { listAdminUsers, updateAdminUser, deactivateAdminUser, type AdminUserRow } from '@/lib/api/admin-user';
function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function bulkAdminUsers(body: Record<string, unknown>): Promise<void> {
  const res = await fetch('/api/admin/users/bulk', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Bulk operation failed');
}
import type { DataParams, DataPage, RowAction, BulkAction } from '@/components/DataBrowser/types';
import { ADMIN_USER_COLUMNS } from './_browser-schema';

export function AdminUserListClient() {
  const router = useRouter();
  const t = useTranslations('adminPages');

  const fetchData = useCallback(async (params: DataParams): Promise<DataPage<AdminUserRow>> => {
    const result = await listAdminUsers({
      cursor: params.cursor,
      limit: params.limit,
      search: params.search,
      status: params.filters.status as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined };
  }, []);

  const onUpdate = useCallback(async (id: string, updates: Partial<AdminUserRow>) => {
    await updateAdminUser(id, {
      firstName: updates.firstName ?? undefined,
      lastName: updates.lastName ?? undefined,
      email: updates.email ?? undefined,
      status: updates.status ?? undefined,
    });
  }, []);

  const rowActions: RowAction<AdminUserRow>[] = [
    { label: t('users.actions.edit'), onClick: (row) => router.push(`/admin/users/${row.id}`) },
    {
      label: t('users.actions.deactivate'),
      danger: true,
      disabled: (row) => row.status === 'inactive',
      onClick: async (row) => {
        await deactivateAdminUser(row.id);
      },
    },
  ];

  const bulkActions: BulkAction[] = [
    {
      label: t('users.actions.deactivateSelected'),
      danger: true,
      onClick: async (ids) => { await bulkAdminUsers({ type: 'deactivate', ids }); },
    },
    {
      label: t('users.actions.activateSelected'),
      onClick: async (ids) => { await bulkAdminUsers({ type: 'activate', ids }); },
    },
  ];

  return (
    <DataBrowser<AdminUserRow>
      moduleId="admin-users"
      columns={ADMIN_USER_COLUMNS}
      fetchData={fetchData}
      onUpdate={onUpdate}
      onRowClick={(row) => router.push(`/admin/users/${row.id}`)}
      rowActions={rowActions}
      bulkActions={bulkActions}
      exportFilename="admin-users"
      viewModes={['table']}
      syncUrl
      emptyStateCta={{ label: t('users.inviteUser'), href: '/admin/users/invite' }}
    />
  );
}
