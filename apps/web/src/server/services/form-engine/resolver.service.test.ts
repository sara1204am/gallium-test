import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../../auth/acl';
import * as formRepo from '../../repositories/form.repository';
import * as profileConfig from './profile-config.service';
import type { RequestContext } from '../../http/context';

vi.mock('../../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../../repositories/form.repository', () => ({ findById: vi.fn() }));
vi.mock('./profile-config.service', () => ({
  loadProfileConfigs: vi.fn(),
  mergeOverrides: vi.fn(),
  applyOverrides: vi.fn(),
}));

import { resolveForm } from './resolver.service';
import { ForbiddenError, NotFoundError } from '../../http/errors';

// A published form whose `fields` JSON is a single text field. The resolver
// parses it through the recursive runtime Zod, so the node must be valid.
const textField = { name: 'fullName', type: 'text', key: 'fullName', label: 'Name' };

function makeForm(over: Record<string, unknown> = {}) {
  return {
    id: 'form-1',
    slug: 'intake',
    name: 'Intake',
    version: 3,
    fields: [textField],
    ...over,
  } as never;
}

// prisma model accessors the resolver touches, all empty by default.
function makeCtx(over: Record<string, unknown> = {}, user?: RequestContext['user']): RequestContext {
  return {
    requestId: 'req',
    ip: '127.0.0.1',
    prisma: {
      catalog: { findMany: vi.fn().mockResolvedValue([]) },
      fe_workbench_form: { findUnique: vi.fn().mockResolvedValue(null) },
      form_engine_translation: { findMany: vi.fn().mockResolvedValue([]) },
      form_response: { findFirst: vi.fn().mockResolvedValue(null) },
      ...over,
    },
    logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
    user,
  } as unknown as RequestContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
  // Default: authenticated callers have no profile-config overrides.
  vi.mocked(profileConfig.loadProfileConfigs).mockResolvedValue([]);
});

describe('resolver.service — resolveForm', () => {
  it('throws NotFoundError when the form does not exist', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(null);
    await expect(resolveForm(makeCtx(), 'missing')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'form_not_found',
    });
  });

  it('throws ForbiddenError when read access is denied', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(resolveForm(makeCtx(), 'form-1')).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'form_access_denied',
    });
  });

  it('enforces the form:<slug> read scope with the caller roles', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    await resolveForm(makeCtx({}, { id: 'u1', roles: ['viewer'] } as never), 'form-1');
    expect(acl.enforce).toHaveBeenCalledWith(['viewer'], 'form:intake', 'read');
  });

  it('returns a payload with parsed schema, version and empty defaults', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    const payload = await resolveForm(makeCtx(), 'form-1');
    expect(payload).toMatchObject({
      formId: 'form-1',
      slug: 'intake',
      version: 3,
      catalogs: {},
      columns: [],
      initialValues: null,
    });
    expect(payload.schema).toHaveLength(1);
  });

  it('treats a non-array fields column as an empty schema (no throw)', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm({ fields: { not: 'array' } }));
    const payload = await resolveForm(makeCtx(), 'form-1');
    expect(payload.schema).toEqual([]);
  });

  it('loads catalogs for referenced catalog codes and maps parentCode by id', async () => {
    const fieldWithCatalog = {
      name: 'city',
      type: 'select',
      key: 'city',
      catalog: { catalog: 'cities' },
    };
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm({ fields: [fieldWithCatalog] }));
    const catalogFindMany = vi.fn().mockResolvedValue([
      {
        code: 'cities',
        items: [
          { id: 'p1', code: 'PARENT', label: 'Parent', objectField: { uid: 'u-parent' }, sortOrder: 0, parentItemId: null },
          { id: 'c1', code: 'CHILD', label: 'Child', objectField: null, sortOrder: 1, parentItemId: 'p1' },
        ],
      },
    ]);
    const payload = await resolveForm(makeCtx({ catalog: { findMany: catalogFindMany } }), 'form-1');
    expect(catalogFindMany).toHaveBeenCalled();
    expect(payload.catalogs.cities).toEqual([
      { code: 'PARENT', uid: 'u-parent', value: 'PARENT', label: 'Parent', parentCode: undefined },
      { code: 'CHILD', uid: undefined, value: 'CHILD', label: 'Child', parentCode: 'PARENT' },
    ]);
  });

  it('reads table columns from the workbench form matched by uid=slug', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    const cols = [{ key: 'fullName', width: 120 }];
    const findUnique = vi.fn().mockResolvedValue({ columns: cols });
    const payload = await resolveForm(makeCtx({ fe_workbench_form: { findUnique } }), 'form-1');
    expect(findUnique).toHaveBeenCalledWith({ where: { uid: 'intake' }, select: { columns: true } });
    expect(payload.columns).toEqual(cols);
  });

  it('folds form-level + field-level translations into one i18n bundle', async () => {
    const localizedField = {
      name: 'fullName',
      type: 'text',
      key: 'fullName',
      translations: { es: { label: 'Nombre', placeholder: 'Tu nombre' } },
    };
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm({ fields: [localizedField] }));
    const translationFindMany = vi
      .fn()
      .mockResolvedValue([{ lang: 'en', key: 'title', value: 'Intake form' }]);
    const payload = await resolveForm(
      makeCtx({ form_engine_translation: { findMany: translationFindMany } }),
      'form-1',
    );
    expect(payload.i18n.en).toMatchObject({ title: 'Intake form' });
    expect(payload.i18n.es).toMatchObject({
      'field.fullName.label': 'Nombre',
      'field.fullName.placeholder': 'Tu nombre',
    });
  });

  it('loads initialValues from the latest form_response when a recordId is supplied', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    const findFirst = vi.fn().mockResolvedValue({ values: { fullName: 'Ana' } });
    const payload = await resolveForm(
      makeCtx({ form_response: { findFirst } }),
      'form-1',
      { recordId: 'b1', recordModel: 'beneficiary' },
    );
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { formDefinitionId: 'form-1', recordId: 'b1', recordModel: 'beneficiary' },
      }),
    );
    expect(payload.initialValues).toEqual({ fullName: 'Ana' });
  });

  it('applies profile-config overrides only for an authenticated user with configs', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    vi.mocked(profileConfig.loadProfileConfigs).mockResolvedValue([{ scopeType: 'user' }] as never);
    vi.mocked(profileConfig.mergeOverrides).mockReturnValue({ merged: true } as never);
    const overridden = [{ name: 'fullName', type: 'text', overridden: true }];
    vi.mocked(profileConfig.applyOverrides).mockReturnValue(overridden as never);

    const payload = await resolveForm(makeCtx({}, { id: 'u1', roles: ['viewer'] } as never), 'form-1');
    expect(profileConfig.applyOverrides).toHaveBeenCalled();
    expect(payload.schema).toEqual(overridden);
  });

  it('skips override application when the user has no profile configs', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    vi.mocked(profileConfig.loadProfileConfigs).mockResolvedValue([]);
    await resolveForm(makeCtx({}, { id: 'u1', roles: ['viewer'] } as never), 'form-1');
    expect(profileConfig.applyOverrides).not.toHaveBeenCalled();
  });

  it('skips profile-config loading entirely for an anonymous caller', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    await resolveForm(makeCtx(), 'form-1'); // no user
    expect(profileConfig.loadProfileConfigs).not.toHaveBeenCalled();
  });
});
