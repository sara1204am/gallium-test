export type QueryFn = (params: Record<string, unknown>, userId: string) => Promise<unknown[]>;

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
