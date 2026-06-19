import type { FormField } from '@ga10/shared';

// The beneficiary create/edit form schema, rendered by Ga10FormsRenderer.
// Field `name`s match the `beneficiary` columns so `BeneficiaryFormEngine` maps
// values 1:1. Kept in sync with the seeded `beneficiary_base` form_definition
// (apps/web/prisma/seed.ts → SAMPLE_FORMS); the seed makes it admin-editable,
// this code copy is what the form renders at runtime (robust, no slug/id fetch).
export const BENEFICIARY_FORM_FIELDS: FormField[] = [
  { name: '__identity', type: 'section', label: 'Identity' },
  { name: 'firstName', type: 'text', label: 'First name', required: true, placeholder: 'e.g. Amara' },
  { name: 'lastName', type: 'text', label: 'Last name', required: true, placeholder: 'e.g. Okafor' },
  { name: 'email', type: 'email', label: 'Email', required: true, placeholder: 'name@example.org' },
  { name: 'username', type: 'text', label: 'Username', required: true, placeholder: 'aokafor' },
  {
    name: 'password',
    type: 'password',
    label: 'Password',
    required: false,
    help: 'Min 12 characters, 1 number and 1 symbol. Leave blank when editing to keep the current one.',
    validators: [
      { kind: 'minLength', args: { value: 12 } },
      { kind: 'pattern', args: { value: '(?=.*\\d)(?=.*[^A-Za-z0-9])', message: 'Min 12 chars, 1 number and 1 symbol.' } },
    ],
  },
  {
    name: 'status',
    type: 'select',
    label: 'Status',
    options: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
    ],
  },
  { name: 'profilePhoto', type: 'image', label: 'Profile photo', ui: { upload: 'dms', categoryCt: 'profile_photo' } },

  { name: '__profile', type: 'section', label: 'Profile' },
  { name: 'genderCt', type: 'select', label: 'Gender', catalog: { catalog: 'GENDER' } },
  { name: 'gradeLevel', type: 'select', label: 'Grade level', catalog: { catalog: 'GRADE_LEVEL' } },
  { name: 'cityCt', type: 'select', label: 'City', catalog: { catalog: 'CITY' } },
  { name: 'maritalStatusCt', type: 'select', label: 'Marital status', catalog: { catalog: 'MARITAL_STATUS' } },
  { name: 'educationLevelCt', type: 'select', label: 'Education level', catalog: { catalog: 'EDUCATION_LEVEL' } },
  { name: 'addressCountryCt', type: 'select', label: 'Country', catalog: { catalog: 'COUNTRY' } },
  { name: 'teacherCt', type: 'text', label: 'Teacher / caseworker', placeholder: 'e.g. Ms. Harper' },
  { name: 'birthDate', type: 'date', label: 'Birth date' },

  { name: '__assignment', type: 'section', label: 'Assignment' },
  { name: 'officeId', type: 'select', label: 'Office', required: true, catalog: { catalog: 'OFFICE' } },
  { name: 'caseType', type: 'select', label: 'Case type', catalog: { catalog: 'CASE_TYPE' } },
  { name: 'assignedWorkerId', type: 'select', label: 'Assigned worker', catalog: { catalog: 'ASSIGNED_WORKER' } },
  { name: 'referralDate', type: 'date', label: 'Referral date' },
  { name: 'riskLevelCt', type: 'select', label: 'Risk level', catalog: { catalog: 'RISK_LEVEL' } },
  // caseCode is intentionally omitted: field.disabled is not wired in the
  // renderer (only dynamic disabledIf/blocks are). caseCode will be shown
  // read-only in the header/summary (Slice 1 Task 5).
];
