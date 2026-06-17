import type { BrowserColumn } from '@/components/DataBrowser/types';
import { textCol, dateCol, booleanCol } from '@/components/DataBrowser/columns';
import type { OrgRow } from '@/lib/api/organization';

export const ORG_COLUMNS: BrowserColumn<OrgRow>[] = [
  textCol<OrgRow>('code', 'Code'),
  textCol<OrgRow>('name', 'Name', { render: (_v, row) => row.name || '—' }),
  booleanCol<OrgRow>('status', 'Active', { trueLabel: 'Yes', falseLabel: 'No' }),
  dateCol<OrgRow>('createdAt', 'Created'),
];
