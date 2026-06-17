'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { DataBrowser } from '@/components/DataBrowser';
import { makeFetchData } from '@/components/DataBrowser/createFetchData';
import { listActivities, type OrgRow } from '@/lib/api/organization';
import { ORG_COLUMNS } from '../_org/org-columns';

export function ActivitiesListClient() {
  const router = useRouter();
  const fetchData = useMemo(
    () => makeFetchData<OrgRow>((opts) => listActivities(opts as Parameters<typeof listActivities>[0])),
    [],
  );

  return (
    <DataBrowser<OrgRow>
      moduleId="admin-activities"
      columns={ORG_COLUMNS}
      fetchData={fetchData}
      serverFilter
      onRowClick={(row) => router.push(`/admin/activities/${row.id}`)}
      exportFilename="activities"
      viewModes={['table']}
      syncUrl
    />
  );
}
