'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { DataBrowser } from '@/components/DataBrowser';
import { makeFetchData } from '@/components/DataBrowser/createFetchData';
import { listCenters, type OrgRow } from '@/lib/api/organization';
import { ORG_COLUMNS } from '../_org/org-columns';

export function CentersListClient() {
  const router = useRouter();
  const fetchData = useMemo(
    () => makeFetchData<OrgRow>((opts) => listCenters(opts as Parameters<typeof listCenters>[0])),
    [],
  );

  return (
    <DataBrowser<OrgRow>
      moduleId="admin-centers"
      columns={ORG_COLUMNS}
      fetchData={fetchData}
      serverFilter
      onRowClick={(row) => router.push(`/admin/centers/${row.id}`)}
      exportFilename="centers"
      viewModes={['table']}
      syncUrl
    />
  );
}
