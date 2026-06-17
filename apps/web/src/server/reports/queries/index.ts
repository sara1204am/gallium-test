export type QueryFn = (params: Record<string, unknown>, userId: string) => Promise<unknown[]>;

import type { ParameterDef } from '@ga10/shared';
import { beneficiaryDetail } from './beneficiary-detail';
import { beneficiaryList } from './beneficiary-list';

export const whitelistedQueries: Record<string, QueryFn> = {
  'beneficiary-detail': beneficiaryDetail,
  'beneficiary-list': beneficiaryList,
};

const BENEFICIARY_FIELDS = [
  'id', 'firstName', 'lastName', 'email',
  'genderCt', 'gradeLevel', 'cityCt', 'teacherCt',
  'birthDate', 'status', 'officeId', 'createdAt',
];

export const queryFields: Record<string, string[]> = {
  'beneficiary-detail': BENEFICIARY_FIELDS,
  'beneficiary-list': BENEFICIARY_FIELDS,
};

// Runtime parameters each whitelisted query accepts. These are intrinsic to the
// query (read inside its QueryFn), so they are the single source of truth for what
// the generation dialog must prompt for — independent of whether a template's
// `parameters` column was derived. Surfaced via /api/reports/queries and merged
// into a template's effective parameters server-side.
//
// Each param also declares HOW to pick its value so the dialog renders a friendly
// control instead of a raw text box (and submits the canonical id/value):
//   - `widget: 'entity'` + `source: <entitySources key>` → searchable dropdown
//     that shows a human label (office name, beneficiary full name) and sends the id.
//   - `type: 'enum'` + `options` → a fixed-value dropdown.
// To add a new whitelisted query, declare its params here the same way; new entity
// sources are registered once in `components/reports/subscription/entity-sources.ts`.
export const queryParams: Record<string, ParameterDef[]> = {
  'beneficiary-detail': [
    { name: 'id', type: 'string', required: true, label: 'Beneficiario', widget: 'entity', source: 'beneficiary' },
  ],
  'beneficiary-list': [
    { name: 'officeId', type: 'string', required: false, label: 'Oficina', widget: 'entity', source: 'office' },
    { name: 'status', type: 'enum', required: false, label: 'Estado', options: ['active', 'inactive'] },
  ],
};
