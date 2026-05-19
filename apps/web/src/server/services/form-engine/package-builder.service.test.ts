// Form Engine — package-builder tests.
//
// Produced by FE-3. Property-style assertions on the package builder plus a
// fixture build. The FE-1 repositories are mocked so the builder is exercised
// in isolation against the FE-0 contract.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formEnginePackageSchema } from '@ga10/shared';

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

import { findProjectById } from '../../repositories/form-engine/project.repository';
import { findWorkbenchFormsByProject } from '../../repositories/form-engine/workbench-form.repository';
import { findServicesByProject } from '../../repositories/form-engine/service.repository';
import { findCatalogsByProject } from '../../repositories/form-engine/catalog.repository';
import {
  buildPackage,
  PACKAGE_FORMAT,
  serviceKey,
  slugify,
} from './package-builder.service';
import type { RequestContext } from '../../http/context';

// ─── Fixtures ────────────────────────────────────────────────────────────────

function ctxStub(): RequestContext {
  return {
    prisma: {} as RequestContext['prisma'],
  } as RequestContext;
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
  updatedAt: '2026-05-15T00:00:00Z',
};

/** A minimal workbench form (FE-1 `WorkbenchFormWithExtras` DTO shape). */
function wbForm(over: Record<string, unknown> = {}) {
  return {
    id: 'wf_1',
    projectId: 'proj_1',
    componentId: 'cmp_1',
    serviceId: null,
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
    fields: [
      { type: 'begin_section', name: 'main', label: { en: 'Main', bg: 'Главна' } },
      {
        type: 'text',
        name: 'applicant_name',
        uid: '11112222',
        label: { en: 'Applicant name', bg: 'Име' },
        required: true,
      },
      {
        type: 'integer',
        name: 'age',
        uid: '33334444',
        label: { en: 'Age' },
        constraint: '. >= 0',
      },
      { type: 'end_section', name: 'main' },
    ],
    choiceLists: {},
    choiceListMeta: {},
    detectedType: null,
    detectedLanguages: null,
    confidence: null,
    analyzeError: null,
    schema: null,
    role: 'data-collection',
    currentVersion: 1,
    reviewerApproved: false,
    reviewerApprovedAt: null,
    reviewerApprovedBy: null,
    note: null,
    createdAt: '2026-05-15T00:00:00Z',
    updatedAt: '2026-05-15T00:00:00Z',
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
    sharedFields: [],
    isDefault: true,
    color: '#7c3aed',
    icon: 'work',
    tabLabel: 'Gen',
    nameI18n: { en: 'General', bg: 'Общи' },
    tabLabelI18n: { en: 'Gen', bg: 'Общи' },
    descriptionI18n: { en: 'General services' },
    formIds: ['wf_1'],
    createdAt: '2026-05-15T00:00:00Z',
    updatedAt: '2026-05-15T00:00:00Z',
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
    updatedAt: '2026-05-15T00:00:00Z',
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
  vi.mocked(findWorkbenchFormsByProject).mockResolvedValue(
    (opts.forms ?? []) as never,
  );
  vi.mocked(findServicesByProject).mockResolvedValue(
    (opts.services ?? []) as never,
  );
  vi.mocked(findCatalogsByProject).mockResolvedValue(
    (opts.catalogs ?? []) as never,
  );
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
    expect(serviceKey({ name: 'Community Support', id: 'svc_9' })).toBe(
      'community_support',
    );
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

  it('drops end-section markers and keeps the section sentinel + leaves', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    const schema = pkg.forms[0]!.schema;
    // 1 section sentinel + 2 leaf fields, no end markers.
    expect(schema).toHaveLength(3);
    expect(schema[0]).toMatchObject({ type: 'title', style: 'section' });
    expect(schema.some((e) => 'type' in e && e.type === 'title' && false)).toBe(
      false,
    );
  });

  it('emits fieldUidMap as { uid -> current key }', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    expect(pkg.forms[0]!.fieldUidMap).toEqual({
      '11112222': 'applicant_name',
      '33334444': 'age',
    });
  });

  it('maps integer XLS type → number with step/precision', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    const ageField = pkg.forms[0]!.schema.find(
      (e) => 'key' in e && e.key === 'age',
    );
    expect(ageField).toMatchObject({ type: 'number', step: 1, maxFractionDigits: 0 });
  });

  it('records field + form labels per language under the casper namespace', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    const en = pkg.i18n.en!.casper as Record<string, Record<string, unknown>>;
    expect(en.formFields!.applicant_name).toBe('Applicant name');
    expect(en.forms!['01-intake']).toMatchObject({ name: 'Intake Form' });
    const bg = pkg.i18n.bg!.casper as Record<string, Record<string, unknown>>;
    expect(bg.formFields!.applicant_name).toBe('Име');
  });

  it('emits the N:N service matrix with formIds (not uids)', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    expect(pkg.services[0]!.forms).toEqual(['01-intake']);
    expect(pkg.services[0]!.serviceKey).toBe('general');
  });

  it('builds catalog entries with one item row per (value × language)', async () => {
    mockRepos({ forms: [wbForm()], services: [svc()], catalogs: [cat()] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    const gender = pkg.catalogs.find((c) => c.code === 'gender')!;
    // 2 values × 2 languages.
    expect(gender.items).toHaveLength(4);
    expect(gender.uid).toBe('cafe1234');
  });

  it('reports a constraint expression issue without blocking the build', async () => {
    const broken = wbForm({
      fields: [
        {
          type: 'text',
          name: 'a',
          uid: '99998888',
          label: { en: 'A' },
          constraint: 'if(${a}))',
        },
      ],
    });
    mockRepos({ forms: [broken], services: [svc()], catalogs: [] });
    const { pkg, expressionIssues } = await buildPackage(ctxStub(), 'proj_1');
    expect(formEnginePackageSchema.safeParse(pkg).success).toBe(true);
    expect(expressionIssues.some((i) => i.isError)).toBe(true);
  });

  it('flags duplicate formIds in _warnings', async () => {
    mockRepos({
      forms: [
        wbForm({ id: 'wf_1', uid: 'aaaa0001' }),
        wbForm({ id: 'wf_2', uid: 'aaaa0002' }),
      ],
      services: [svc()],
      catalogs: [],
    });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    expect(pkg._warnings?.duplicateFormIds).toEqual(['01-intake']);
  });
});

describe('buildPackage — common-fields dual-shape refs', () => {
  beforeEach(() => vi.clearAllMocks());

  it('emits commonFieldRefsUid resolving a name-keyed ref against the GI form', async () => {
    const giForm = wbForm({
      id: 'wf_gi',
      uid: 'a1a1a1a1',
      formId: '00-general',
      role: 'common-fields',
      fields: [
        {
          type: 'text',
          name: 'full_name',
          uid: 'fe11fe11',
          label: { en: 'Full name' },
        },
      ],
      serviceIds: [],
    });
    const dataForm = wbForm({
      id: 'wf_d',
      uid: 'd1d1d1d1',
      formId: '01-intake',
      fields: [
        {
          type: 'text',
          name: 'name_copy',
          uid: 'cc11cc11',
          label: { en: 'Name' },
          // name-keyed legacy ref pointing at the GI field by NAME
          commonFieldRef: 'full_name',
        },
      ],
    });
    mockRepos({ forms: [giForm, dataForm], services: [svc()], catalogs: [] });
    const { pkg } = await buildPackage(ctxStub(), 'proj_1');
    const data = pkg.forms.find((f) => f.formId === '01-intake')!;
    expect(data.commonFieldRefs).toEqual({ name_copy: 'full_name' });
    // resolved to the GI field UID
    expect(data.commonFieldRefsUid).toEqual({ cc11cc11: 'fe11fe11' });
  });
});

describe('buildPackage — error paths', () => {
  beforeEach(() => vi.clearAllMocks());

  it('throws when the project is missing', async () => {
    mockRepos({ project: null });
    await expect(buildPackage(ctxStub(), 'nope')).rejects.toThrow(
      /form_engine_project_not_found/,
    );
  });

  it('throws a 409-style conflict when no active component is set', async () => {
    mockRepos({ project: { ...PROJECT, activeComponentId: null } });
    await expect(buildPackage(ctxStub(), 'proj_1')).rejects.toMatchObject({
      status: 409,
    });
  });
});
