'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { DataBrowser } from '@/components/DataBrowser';
import { makeFetchData } from '@/components/DataBrowser/createFetchData';
import { listDonationItems, type OrgRow } from '@/lib/api/organization';
import { ORG_COLUMNS } from '../_org/org-columns';

export function DonationItemsListClient() {
  const router = useRouter();
  const fetchData = useMemo(
    () => makeFetchData<OrgRow>((opts) => listDonationItems(opts as Parameters<typeof listDonationItems>[0])),
    [],
  );
  return (
    <DataBrowser<OrgRow>
      moduleId="admin-donation-items"
      columns={ORG_COLUMNS}
      fetchData={fetchData}
      serverFilter
      onRowClick={(row) => router.push(`/admin/donation-items/${row.id}`)}
      exportFilename="donation-items"
      viewModes={['table']}
      syncUrl
    />
  );
}
