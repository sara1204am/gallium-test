// Form Engine — shared Zod schema tests.
//
// Focused on the TASK 3 column-management additions: `columnTypeSchema`,
// `tableColumnDefSchema`, and the `columns` / `linkedColumnKey` extensions
// on `workbenchFormSchema` / `leafFieldSchema`.

import { describe, expect, it } from 'vitest';

import {
  leafFieldSchema,
  tableColumnDefSchema,
  workbenchFormSchema,
} from './form-engine';

describe('tableColumnDefSchema', () => {
  const valid = {
    id: 'col_age',
    name: 'Age',
    type: 'number' as const,
    linkedFieldKeys: ['age'],
  };

  it('accepts a valid record', () => {
    expect(() => tableColumnDefSchema.parse(valid)).not.toThrow();
  });

  it('rejects an empty name', () => {
    expect(() =>
      tableColumnDefSchema.parse({ ...valid, name: '' }),
    ).toThrow();
  });

  it('rejects an unknown type', () => {
    expect(() =>
      tableColumnDefSchema.parse({ ...valid, type: 'foo' }),
    ).toThrow();
  });

  it('rejects unknown extra keys (.strict)', () => {
    expect(() =>
      tableColumnDefSchema.parse({ ...valid, extra: true }),
    ).toThrow();
  });
});

describe('workbenchFormSchema with columns', () => {
  const baseForm = {
    id: 'form_1',
    projectId: 'proj_1',
    componentId: null,
    serviceId: null,
    formId: 'intake',
    title: 'Intake',
    titleI18n: null,
    uid: null,
    fileName: 'intake.xlsx',
    fileSize: 0,
    fileType: 'application/vnd.openxmlformats',
    fileKey: null,
    status: 'ready' as const,
    serviceGroup: null,
    fields: [],
    choiceLists: {},
    choiceListMeta: {},
    detectedType: null,
    detectedLanguages: null,
    confidence: null,
    analyzeError: null,
    schema: null,
    role: 'data-collection' as const,
    currentVersion: 1,
    reviewerApproved: false,
    reviewerApprovedAt: null,
    reviewerApprovedBy: null,
    note: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('accepts a workbench form with columns populated', () => {
    expect(() =>
      workbenchFormSchema.parse({
        ...baseForm,
        columns: [
          {
            id: 'col_age',
            name: 'Age',
            type: 'number',
            linkedFieldKeys: ['age'],
          },
        ],
      }),
    ).not.toThrow();
  });

  it('accepts a workbench form without columns (optional)', () => {
    expect(() => workbenchFormSchema.parse(baseForm)).not.toThrow();
  });
});

describe('leafFieldSchema with linkedColumnKey', () => {
  it('accepts a leaf field with an optional linkedColumnKey', () => {
    expect(() =>
      leafFieldSchema.parse({
        type: 'text',
        key: 'name',
        linkedColumnKey: 'col_name',
      }),
    ).not.toThrow();
  });

  it('accepts a leaf field without linkedColumnKey', () => {
    expect(() =>
      leafFieldSchema.parse({
        type: 'text',
        key: 'name',
      }),
    ).not.toThrow();
  });
});
