// Form Engine editor — typed mock fixtures.
//
// FE-5 (visual schema editor). `editor-data.ts` is wired to the live
// `/api/form-engine/*` handlers; this module remains as a Storybook-only
// fixture set (`@ga10/shared` Zod-shaped) for stories and unit tests.

import {
  workbenchFormSchema,
  type FieldElement,
  type FormEngineCatalog,
  type FormEngineFormVersion,
  type WorkbenchForm,
} from '@ga10/shared';

const NOW = '2026-05-15T10:00:00.000Z';

const SAMPLE_SCHEMA: FieldElement[] = [
  { type: 'title', text: 'formEngine.sample.section.identity', style: 'section' },
  {
    type: 'text',
    key: 'first_name',
    uid: 'a1b2c3d4',
    label: 'formEngine.sample.field.first_name',
    validators: { required: true },
  },
  {
    type: 'text',
    key: 'last_name',
    uid: 'b2c3d4e5',
    label: 'formEngine.sample.field.last_name',
    validators: { required: true },
  },
  {
    type: 'datetime',
    key: 'date_of_birth',
    uid: 'c3d4e5f6',
    label: 'formEngine.sample.field.date_of_birth',
    showTime: false,
    validators: { required: true },
  },
  { type: 'title', text: 'formEngine.sample.section.contact', style: 'section' },
  {
    type: 'select',
    key: 'country',
    uid: 'd4e5f6a7',
    label: 'formEngine.sample.field.country',
    catalogCode: 'countries',
  },
  {
    type: 'number',
    key: 'household_size',
    uid: 'e5f6a7b8',
    label: 'formEngine.sample.field.household_size',
    step: 1,
  },
  {
    type: 'calculate',
    key: 'risk_score',
    uid: 'f6a7b8c9',
    label: 'formEngine.sample.field.risk_score',
    hidden: true,
    calculation: 'if(${household_size} > 5, 2, 1)',
  },
];

/** A fully-populated workbench form used as the editor's default fixture. */
export function mockWorkbenchForm(formUid: string): WorkbenchForm {
  const raw: WorkbenchForm = {
    id: `wb-${formUid}`,
    projectId: 'fe-project-singleton',
    componentId: 'cmp-beneficiaries',
    serviceId: null,
    formId: 'intake_form',
    title: 'Beneficiary Intake',
    titleI18n: { en: 'Beneficiary Intake', fr: 'Admission du bénéficiaire' },
    uid: formUid.length === 8 ? formUid : 'aaaaaaaa',
    fileName: 'intake.pdf',
    fileSize: 248_000,
    fileType: 'application/pdf',
    fileKey: 'form-engine/sources/intake.pdf',
    status: 'ready',
    serviceGroup: null,
    fields: SAMPLE_SCHEMA,
    choiceLists: {},
    choiceListMeta: {},
    detectedType: 'registration',
    detectedLanguages: ['en', 'fr'],
    confidence: 0.92,
    analyzeError: null,
    schema: SAMPLE_SCHEMA,
    role: 'data-collection',
    currentVersion: 3,
    reviewerApproved: false,
    reviewerApprovedAt: null,
    reviewerApprovedBy: null,
    note: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
  // Validate against the FE-0 contract so the fixture cannot drift.
  return workbenchFormSchema.parse(raw);
}

/** Catalogs available for select/multiselect/radio binding. */
export function mockCatalogs(): FormEngineCatalog[] {
  return [
    {
      id: 'cat-countries',
      projectId: 'fe-project-singleton',
      componentId: 'cmp-beneficiaries',
      name: 'Countries',
      description: 'ISO country list',
      uid: '11112222',
      options: [
        { uid: 'aa001122', value: 'sy', label: { en: 'Syria', fr: 'Syrie' } },
        { uid: 'bb001122', value: 'lb', label: { en: 'Lebanon', fr: 'Liban' } },
      ],
      aliases: ['countries', 'country_list'],
      editable: true,
      title: null,
      note: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'cat-gender',
      projectId: 'fe-project-singleton',
      componentId: 'cmp-beneficiaries',
      name: 'Gender',
      description: 'Gender options',
      uid: '33334444',
      options: [
        { uid: 'cc001122', value: 'f', label: { en: 'Female', fr: 'Femme' } },
        { uid: 'dd001122', value: 'm', label: { en: 'Male', fr: 'Homme' } },
      ],
      aliases: ['gender'],
      editable: false,
      title: null,
      note: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];
}

/** Version-history snapshots for the right-panel history tab. */
export function mockVersions(formId: string): FormEngineFormVersion[] {
  return [
    {
      id: 3,
      formId,
      version: 3,
      fields: SAMPLE_SCHEMA,
      choiceLists: {},
      changeSummary: { added: 1 },
      notes: 'Added risk score calculation',
      savedAt: NOW,
    },
    {
      id: 2,
      formId,
      version: 2,
      fields: SAMPLE_SCHEMA.slice(0, 5),
      choiceLists: {},
      changeSummary: null,
      notes: 'Contact section',
      savedAt: '2026-05-14T14:00:00.000Z',
    },
    {
      id: 1,
      formId,
      version: 1,
      fields: SAMPLE_SCHEMA.slice(0, 3),
      choiceLists: {},
      changeSummary: null,
      notes: 'Initial version',
      savedAt: '2026-05-13T09:00:00.000Z',
    },
  ];
}
