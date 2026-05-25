// Form Engine — package-builder tests.
//
// Property-style assertions on the builder plus a fixture build. The FE
// repositories are mocked so the builder is exercised in isolation.
//
// Rewritten from master for the new canonical authoring contract: the workbench
// form's field list lives on `schema` (was `fields`), leaves key on `key` (was
// `name`) and nest validators under `validators` (was top-level `required` /
// `constraint`), and sections are flat `{ type:'title', style:'section' }`
// sentinels (was `begin_section` / `end_section` pairs). The i18n namespace is
// `forms` (was `casper`).

import { formEnginePackageSchema } from '@ga10/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../repositories/form-engine/project.repository', () => ({
  findProjectById: vi.fn(),
}));
vi.mock('../../repositories/form-engine/workbench-form.repository', () => ({
  findWorkbenchFormsByProject: vi.fn(),
}));
vi.mock('../../repositories/form-engine/service.repository', () => ({
  findServicesByProject: vi.fn(),
}));
vi.mock('../../repositories/form-engine/catalog.repository', () => ({
  findCatalogsByProject: vi.fn(),
}));

import type { RequestContext } from '../../http/context';
import { findCatalogsByProject } from '../../repositories/form-engine/catalog.repository';
import { findProjectById } from '../../repositories/form-engine/project.repository';
import { findServicesByProject } from '../../repositories/form-engine/service.repository';
import { findWorkbenchFormsByProject } from '../../repositories/form-engine/workbench-form.repository';
import {
  buildPackage,
  PACKAGE_FORMAT,
  serviceKey,
  slugify,
} from './package-builder.service';

// ─── Fixtures ────────────────────────────────────────────────────────────────

function ctxStub(): RequestContext {
  return { prisma: {} as RequestContext['prisma'] } as RequestContext;
}

const PROJECT = {
  id: 'proj_1',
  name: 'Test Project',
  code: 'tp',
  description: '',
  languages: ['en', 'bg'],
  defaultLanguage: 'en',
  activeComponentId: 'cmp_1',
  createdAt: '2026-05-15T00:00:00Z',
  updatedAt: 0,
};

/** A minimal workbench form (`WorkbenchFormWithExtras` DTO shape). */
function wbForm(over: Record<string, unknown> = {}) {
  return {
    id: 'wf_1',
    projectId: 'proj_1',
    componentId: 'cmp_1',
    formId: '01-intake',
    title: 'Intake Form',
    titleI18n: { en: 'Intake Form', bg: 'Прием' },
    uid: 'aabbccdd',
    fileName: '',
    fileSize: 0,
    fileType: '',
    fileKey: null,
    status: 'ready',
    serviceGroup: null,
    schema: [
      { type: 'title', text: { en: 'Main', bg: 'Главна' }, style: 'section' },
      {
        type: 'text',
        key: 'applicant_name',
        uid: '11112222',
        label: { en: 'Applicant name', bg: 'Име' },
        validators: { required: true },
      },
      {
        type: 'number',
        key: 'age',
        uid: '33334444',
        label: { en: 'Age' },
        validators: { constraint: '. >= 0' },
      },
    ],
    columns: [],
    choiceLists: {},
    choiceListMeta: {},
    detectedType: null,
    detectedLanguages: null,
    confidence: null,
    fieldCount: 2,
    analyzeError: null,
    role: 'data-collection',
    pdfSettings: null,
    currentVersion: 1,
    reviewerApproved: false,
    reviewerApprovedAt: null,
    reviewerApprovedBy: null,
    note: null,
    softDelete: false,
    createdAt: '2026-05-15T00:00:00Z',
    updatedAt: 0,
    serviceIds: ['svc_1'],
    health: null,
    ...over,
  };
}

function svc(over: Record<string, unknown> = {}) {
  return {
    id: 'svc_1',
    projectId: 'proj_1',
    componentId: 'cmp_1',
    name: 'General',
    description: 'General services',
    isDefault: true,
    color: '#7c3aed',
    icon: 'work',
    tabLabel: 'Gen',
    nameI18n: { en: 'General', bg: 'Общи' },
    tabLabelI18n: { en: 'Gen', bg: 'Общи' },
    descriptionI18n: { en: 'General services' },
    formIds: ['wf_1'],
    createdAt: '2026-05-15T00:00:00Z',
    updatedAt: 0,
    ...over,
  };
}

function cat(over: Record<string, unknown> = {}) {
  return {
    id: 'cat_1',
    projectId: 'proj_1',
    componentId: 'cmp_1',
    name: 'Gender',
    description: '',
    uid: 'cafe1234',
    options: [
      { uid: 'aa00aa00', value: 'male', label: { en: 'Male', bg: 'Мъжки' } },
      { uid: 'bb00bb00', value: 'female', label: { en: 'Female', bg: 'Женски' } },
    ],
    aliases: [],
    editable: true,
    title: null,
    note: null,
    createdAt: '2026-05-15T00:00:00Z',
    updatedAt: 0,
    ...over,
  };
}

function mockRepos(opts: {
  project?: unknown;
  forms?: unknown[];
  services?: unknown[];
  catalogs?: unknown[];
}) {
  const project = 'project' in opts ? opts.project : PROJECT;
  vi.mocked(findProjectById).mockResolvedValue(project as never);
  vi.mocked(findWorkbenchFormsByProject).mockResolvedValue((opts.forms ?? []) as never);
  vi.mocked(findServicesByProject).mockResolvedValue((opts.services ?? []) as never);
  vi.mocked(findCatalogsByProject).mockResolvedValue((opts.catalogs ?? []) as never);
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('slugify', () => {
  it('lower-snakes ascii', () => {
    expect(slugify('General Services!')).toBe('general_services');
  });
  it('returns "x" for an empty / non-ascii-only string', () => {
    expect(slugify('   ')).toBe('x');
    expect(slugify('ЦНСТ')).toBe('x');
  });
});

describe('serviceKey', () => {
  it('uses the ascii name slug when available', () => {
    expect(serviceKey({ name: 'Community Support', id: 'svc_9' })).toBe('community_support');
  });
  it('falls back to the English i18n for non-ascii names', () => {
    expect(
      serviceKey({ name: 'ЦНСТ', nameI18n: { en: 'Residential Care' }, id: 'svc_9' }),
    ).toBe('residential_care');
  });
  it('falls back to the service id when no slug is derivable', () => {
    expect(serviceKey({ name: 'ЦНСТ', id: 'svc_9' })).toBe('svc_9');
  });
});

describe('buildPackage — happy path', () => {
  beforeEach(() => vi.clearAllMocks());

  it('emits a schema-valid package', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    expect(formEnginePackageSchema.safeParse(pkg).success).toBe(true);
    expect(pkg.package.version).toBe(PACKAGE_FORMAT);
  });

  it('keeps the section sentinel + leaf fields', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    const schema = pkg.forms[0]!.schema;
    expect(schema).toHaveLength(3);
    expect(schema[0]).toMatchObject({ type: 'title', style: 'section' });
    expect(schema.filter((e) => e.type !== 'title')).toHaveLength(2);
  });

  it('records field labels into the per-language i18n tree under forms.formFields', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    expect(pkg.i18n.en?.forms?.formFields).toMatchObject({
      applicant_name: 'Applicant name',
    });
    expect(pkg.i18n.bg?.forms?.formFields).toMatchObject({ applicant_name: 'Име' });
  });

  it('emits the fieldUidMap (uid → current key)', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    expect(pkg.forms[0]!.fieldUidMap).toMatchObject({
      '11112222': 'applicant_name',
      '33334444': 'age',
    });
  });

  it('builds the catalog with one item per (value × lang)', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    const gender = pkg.catalogs.find((c) => c.code === 'gender')!;
    expect(gender).toBeDefined();
    // 2 options × 2 langs.
    expect(gender.items).toHaveLength(4);
    expect(gender.uid).toBe('cafe1234');
  });

  it('routes the service N:N matrix into PackageService.forms', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    const service = pkg.services.find((s) => s.serviceKey === 'general')!;
    expect(service.forms).toEqual(['01-intake']);
  });
});

describe('buildPackage — guards', () => {
  beforeEach(() => vi.clearAllMocks());

  it('throws ConflictError when no active component is set', async () => {
    mockRepos({ project: { ...PROJECT, activeComponentId: null }, forms: [] });
    await expect(buildPackage(ctxStub(), 'proj_1')).rejects.toThrow();
  });

  it('throws NotFoundError when the project does not exist', async () => {
    mockRepos({ project: null });
    await expect(buildPackage(ctxStub(), 'missing')).rejects.toThrow();
  });
});
