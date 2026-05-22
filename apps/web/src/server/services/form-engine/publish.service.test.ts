// Form Engine — publish (in-process apply) tests.
//
// Produced by FE-3. A full build → apply round-trip against an in-memory
// transaction stub: assert that a built package lands in `form_definition`,
// `catalog`/`catalog_item` and `translation`, and that a field-key rename
// triggers the JSONB instance-data migration (incoming-wins).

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

import { findProjectById } from '../../repositories/form-engine/project.repository';
import { findWorkbenchFormsByProject } from '../../repositories/form-engine/workbench-form.repository';
import { findServicesByProject } from '../../repositories/form-engine/service.repository';
import { findCatalogsByProject } from '../../repositories/form-engine/catalog.repository';
import { publish } from './publish.service';
import type { RequestContext } from '../../http/context';

// ─── In-memory transaction stub ──────────────────────────────────────────────
//
// Models the slices of the runtime schema `publish` touches. Each table is a
// Map keyed by its identity column. Only the methods the service calls are
// implemented.

interface FormDefRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  version: number;
  fields: unknown;
  status: string;
  softDelete: boolean;
  updatedAt: number;
}
interface CatalogRow {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  updatedAt: number;
}
interface CatalogItemRow {
  id: string;
  catalogId: string;
  code: string;
  label: string;
  labelTranslations: unknown;
  sortOrder: number;
  active: boolean;
  softDelete: boolean;
  objectField: unknown;
  updatedAt: number;
}
interface TranslationRow {
  module: string;
  key: string;
  lang: string;
  value: string;
  updatedAt: number;
}
interface FormResponseRow {
  id: string;
  formDefinitionId: string;
  values: Record<string, unknown>;
}

function makeDb() {
  const formDefs = new Map<string, FormDefRow>();
  const catalogs = new Map<string, CatalogRow>();
  const catalogItems = new Map<string, CatalogItemRow>();
  const translations = new Map<string, TranslationRow>();
  const formResponses = new Map<string, FormResponseRow>();
  let seq = 0;
  const nextId = (p: string) => `${p}_${++seq}`;

  const tx = {
    // REQ-23: runtime publish snapshot table. The publish service writes one
    // row per published version; the test only needs the create to succeed.
    form_definition_version: {
      create: ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: nextId('fdv'), ...data }),
    },
    form_definition: {
      findUnique: ({ where }: { where: { slug: string } }) =>
        Promise.resolve(
          [...formDefs.values()].find((r) => r.slug === where.slug) ?? null,
        ),
      create: ({ data }: { data: Omit<FormDefRow, 'id'> }) => {
        const row = { id: nextId('fd'), ...data } as FormDefRow;
        formDefs.set(row.id, row);
        return Promise.resolve(row);
      },
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<FormDefRow>;
      }) => {
        const row = formDefs.get(where.id)!;
        Object.assign(row, data);
        return Promise.resolve(row);
      },
    },
    catalog: {
      findUnique: ({ where }: { where: { code: string } }) =>
        Promise.resolve(
          [...catalogs.values()].find((r) => r.code === where.code) ?? null,
        ),
      create: ({ data }: { data: Omit<CatalogRow, 'id'> }) => {
        const row = { id: nextId('cat'), ...data } as CatalogRow;
        catalogs.set(row.id, row);
        return Promise.resolve(row);
      },
      update: ({
        where,
        data,
      }: {
        where: { id?: string; code?: string };
        data: Partial<CatalogRow>;
      }) => {
        const row = where.id
          ? catalogs.get(where.id)!
          : [...catalogs.values()].find((r) => r.code === where.code)!;
        Object.assign(row, data);
        return Promise.resolve(row);
      },
    },
    catalog_item: {
      findFirst: ({
        where,
      }: {
        where: { catalogId: string; code: string };
      }) =>
        Promise.resolve(
          [...catalogItems.values()].find(
            (r) => r.catalogId === where.catalogId && r.code === where.code,
          ) ?? null,
        ),
      create: ({ data }: { data: Omit<CatalogItemRow, 'id'> }) => {
        const row = { id: nextId('ci'), ...data } as CatalogItemRow;
        catalogItems.set(row.id, row);
        return Promise.resolve(row);
      },
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<CatalogItemRow>;
      }) => {
        const row = catalogItems.get(where.id)!;
        Object.assign(row, data);
        return Promise.resolve(row);
      },
      updateMany: ({ data }: { data: Partial<CatalogItemRow> }) => {
        for (const r of catalogItems.values()) Object.assign(r, data);
        return Promise.resolve({ count: catalogItems.size });
      },
    },
    translation: {
      upsert: ({
        where,
        create,
        update,
      }: {
        where: { module_key_lang: { module: string; key: string; lang: string } };
        create: TranslationRow;
        update: Partial<TranslationRow>;
      }) => {
        const k = `${where.module_key_lang.module}|${where.module_key_lang.key}|${where.module_key_lang.lang}`;
        const existing = translations.get(k);
        if (existing) Object.assign(existing, update);
        else translations.set(k, { ...create });
        return Promise.resolve(translations.get(k));
      },
    },
    // `$executeRaw` receives a Prisma.Sql object. Two statement shapes:
    //   (a) move oldKey → newKey   — 6 values: oldKey,newKey,oldKey,
    //       formDefinitionId,oldKey,newKey;
    //   (b) drop stale oldKey      — 4 values: oldKey,formDefinitionId,
    //       oldKey,newKey.
    $executeRaw: (sql: { values: unknown[] }) => {
      const vals = sql.values as string[];
      let count = 0;
      if (vals.length === 6) {
        const oldKey = vals[0]!;
        const newKey = vals[1]!;
        const formDefinitionId = vals[3]!;
        for (const r of formResponses.values()) {
          if (r.formDefinitionId !== formDefinitionId) continue;
          const hasOld = Object.hasOwn(r.values, oldKey);
          const hasNew = Object.hasOwn(r.values, newKey);
          if (hasOld && !hasNew) {
            r.values[newKey] = r.values[oldKey];
            delete r.values[oldKey];
            count++;
          }
        }
      } else {
        // (b): oldKey, formDefinitionId, oldKey, newKey
        const oldKey = vals[0]!;
        const formDefinitionId = vals[1]!;
        const newKey = vals[3]!;
        for (const r of formResponses.values()) {
          if (r.formDefinitionId !== formDefinitionId) continue;
          const hasOld = Object.hasOwn(r.values, oldKey);
          const hasNew = Object.hasOwn(r.values, newKey);
          if (hasOld && hasNew) {
            delete r.values[oldKey];
            count++;
          }
        }
      }
      return Promise.resolve(count);
    },
  };

  return { tx, formDefs, catalogs, catalogItems, translations, formResponses };
}

function ctxWith(tx: unknown): RequestContext {
  return {
    prisma: {
      $transaction: (fn: (t: unknown) => Promise<unknown>) => fn(tx),
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  } as unknown as RequestContext;
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

const PROJECT = {
  id: 'proj_1',
  name: 'Test Project',
  code: 'tp',
  description: '',
  languages: ['en'],
  defaultLanguage: 'en',
  activeComponentId: 'cmp_1',
  createdAt: '2026-05-15T00:00:00Z',
  updatedAt: '2026-05-15T00:00:00Z',
};

function wbForm(over: Record<string, unknown> = {}) {
  return {
    id: 'wf_1',
    projectId: 'proj_1',
    componentId: 'cmp_1',
    serviceId: null,
    formId: '01-intake',
    title: 'Intake',
    titleI18n: { en: 'Intake' },
    uid: 'aabbccdd',
    fileName: '',
    fileSize: 0,
    fileType: '',
    fileKey: null,
    status: 'ready',
    serviceGroup: null,
    fields: [
      {
        type: 'text',
        name: 'applicant_name',
        uid: '11112222',
        label: { en: 'Applicant name' },
      },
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
    serviceIds: [],
    health: null,
    ...over,
  };
}

function cat() {
  return {
    id: 'cat_1',
    projectId: 'proj_1',
    componentId: 'cmp_1',
    name: 'Gender',
    description: '',
    uid: 'cafe1234',
    options: [
      { uid: 'aa00aa00', value: 'male', label: { en: 'Male' } },
      { uid: 'bb00bb00', value: 'female', label: { en: 'Female' } },
    ],
    aliases: [],
    editable: true,
    title: null,
    note: null,
    createdAt: '2026-05-15T00:00:00Z',
    updatedAt: '2026-05-15T00:00:00Z',
  };
}

function mockRepos(forms: unknown[], catalogs: unknown[]) {
  vi.mocked(findProjectById).mockResolvedValue(PROJECT as never);
  vi.mocked(findWorkbenchFormsByProject).mockResolvedValue(forms as never);
  vi.mocked(findServicesByProject).mockResolvedValue([] as never);
  vi.mocked(findCatalogsByProject).mockResolvedValue(catalogs as never);
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('publish — build → apply round-trip', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a runtime form_definition keyed by the form uid', async () => {
    const db = makeDb();
    mockRepos([wbForm()], [cat()]);
    const res = await publish(ctxWith(db.tx), 'proj_1');

    expect(res.formsApplied).toBe(1);
    const fd = [...db.formDefs.values()][0]!;
    expect(fd.slug).toBe('aabbccdd'); // uid is the runtime identity
    expect(fd.name).toBe('Intake');
    expect(fd.version).toBe(1);
    expect(Array.isArray(fd.fields)).toBe(true);
  });

  it('applies catalogs into catalog + catalog_item', async () => {
    const db = makeDb();
    mockRepos([wbForm()], [cat()]);
    const res = await publish(ctxWith(db.tx), 'proj_1');

    expect(res.catalogsApplied).toBe(1);
    const gender = [...db.catalogs.values()][0]!;
    expect(gender.code).toBe('gender');
    // one item per option uid (lang rows merged).
    expect(db.catalogItems.size).toBe(2);
    const male = [...db.catalogItems.values()].find((i) => i.code === 'male')!;
    expect(male.objectField).toMatchObject({ formEngineUid: 'aa00aa00' });
  });

  it('writes the i18n tree into the translation table', async () => {
    const db = makeDb();
    mockRepos([wbForm()], [cat()]);
    const res = await publish(ctxWith(db.tx), 'proj_1');

    expect(res.translationsWritten).toBeGreaterThan(0);
    const fieldLabel = [...db.translations.values()].find(
      (t) => t.module === 'casper.formFields' && t.key === 'applicant_name',
    );
    expect(fieldLabel?.value).toBe('Applicant name');
  });

  it('is idempotent — re-publishing bumps version, does not duplicate rows', async () => {
    const db = makeDb();
    mockRepos([wbForm()], [cat()]);
    await publish(ctxWith(db.tx), 'proj_1');
    await publish(ctxWith(db.tx), 'proj_1');

    expect(db.formDefs.size).toBe(1);
    expect(db.catalogs.size).toBe(1);
    expect(db.catalogItems.size).toBe(2);
    expect([...db.formDefs.values()][0]!.version).toBe(2);
  });

  it('migrates runtime instance data on a field-key rename (incoming-wins)', async () => {
    const db = makeDb();

    // First publish — establishes the runtime form.
    mockRepos([wbForm()], []);
    await publish(ctxWith(db.tx), 'proj_1');
    const fd = [...db.formDefs.values()][0]!;

    // A submitted instance keyed by the OLD field name.
    db.formResponses.set('r1', {
      id: 'r1',
      formDefinitionId: fd.id,
      values: { applicant_name: 'Jane Doe', age: 30 },
    });

    // Second publish — same field uid 11112222, key renamed.
    mockRepos(
      [
        wbForm({
          fields: [
            {
              type: 'text',
              name: 'full_name', // renamed from applicant_name
              uid: '11112222',
              label: { en: 'Full name' },
            },
          ],
        }),
      ],
      [],
    );
    const res = await publish(ctxWith(db.tx), 'proj_1');

    expect(res.renames).toHaveLength(1);
    expect(res.renames[0]).toMatchObject({
      fieldUid: '11112222',
      oldKey: 'applicant_name',
      newKey: 'full_name',
      rowsMigrated: 1,
    });
    // The instance row's JSONB was rewritten.
    const row = db.formResponses.get('r1')!;
    expect(row.values).toEqual({ full_name: 'Jane Doe', age: 30 });
  });

  it('does not clobber an existing new-key value (incoming-wins keeps new)', async () => {
    const db = makeDb();
    mockRepos([wbForm()], []);
    await publish(ctxWith(db.tx), 'proj_1');
    const fd = [...db.formDefs.values()][0]!;

    // A row that already carries BOTH keys.
    db.formResponses.set('r1', {
      id: 'r1',
      formDefinitionId: fd.id,
      values: { applicant_name: 'OLD', full_name: 'NEW' },
    });

    mockRepos(
      [
        wbForm({
          fields: [
            {
              type: 'text',
              name: 'full_name',
              uid: '11112222',
              label: { en: 'Full name' },
            },
          ],
        }),
      ],
      [],
    );
    await publish(ctxWith(db.tx), 'proj_1');

    const row = db.formResponses.get('r1')!;
    // new key preserved, stale old key dropped.
    expect(row.values).toEqual({ full_name: 'NEW' });
  });
});
