'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { DataBrowser } from '@/components/DataBrowser';
import { makeFetchData } from '@/components/DataBrowser/createFetchData';
import { listPathways, type OrgRow } from '@/lib/api/organization';
import { ORG_COLUMNS } from '../_org/org-columns';

export function PathwaysListClient() {
  const router = useRouter();
  const fetchData = useMemo(
    () => makeFetchData<OrgRow>((opts) => listPathways(opts as Parameters<typeof listPathways>[0])),
    [],
  );

  return (
    <DataBrowser<OrgRow>
      moduleId="admin-pathways"
      columns={ORG_COLUMNS}
      fetchData={fetchData}
      serverFilter
      onRowClick={(row) => router.push(`/admin/pathways/${row.id}`)}
      exportFilename="pathways"
      viewModes={['table']}
      syncUrl
    />
  );
}
