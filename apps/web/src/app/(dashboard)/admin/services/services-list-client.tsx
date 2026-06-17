'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { DataBrowser } from '@/components/DataBrowser';
import { makeFetchData } from '@/components/DataBrowser/createFetchData';
import { listServices, type OrgRow } from '@/lib/api/organization';
import { ORG_COLUMNS } from '../_org/org-columns';

export function ServicesListClient() {
  const router = useRouter();
  const fetchData = useMemo(
    () => makeFetchData<OrgRow>((opts) => listServices(opts as Parameters<typeof listServices>[0])),
    [],
  );

  return (
    <DataBrowser<OrgRow>
      moduleId="admin-services"
      columns={ORG_COLUMNS}
      fetchData={fetchData}
      serverFilter
      onRowClick={(row) => router.push(`/admin/services/${row.id}`)}
      exportFilename="services"
      viewModes={['table']}
      syncUrl
    />
  );
}
