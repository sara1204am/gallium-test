// Form Engine template-library service tests. No DB/network — the Prisma client
// is a fake whose model methods are vi.fn()s. Covers list mapping, slug-conflict
// + create, and the workbench-seed (success + not-found) paths.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listTemplates,
  createTemplate,
  seedWorkbenchFromTemplate,
} from './templates.service';
import { ConflictError, NotFoundError } from '../../http/errors';

function makeCtx() {
  return {
    prisma: {
      form_template: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      fe_workbench_form: { create: vi.fn() },
    },
  };
}

let ctx: ReturnType<typeof makeCtx>;
beforeEach(() => {
  ctx = makeCtx();
});

describe('listTemplates', () => {
  it('maps rows and derives fieldCount from the fields array', async () => {
    ctx.prisma.form_template.findMany.mockResolvedValue([
      {
        id: 't1',
        name: 'Intake',
        slug: 'intake',
        description: 'd',
        category: { id: 'c1', name: 'Cat', slug: 'cat' },
        fields: [{ type: 'text' }, { type: 'title' }],
      },
      { id: 't2', name: 'Empty', slug: 'empty', description: null, category: null, fields: null },
    ]);
    const rows = await listTemplates(ctx as never);
    expect(rows).toEqual([
      { id: 't1', name: 'Intake', slug: 'intake', description: 'd', category: { id: 'c1', name: 'Cat', slug: 'cat' }, fieldCount: 2 },
      { id: 't2', name: 'Empty', slug: 'empty', description: null, category: null, fieldCount: 0 },
    ]);
  });
});

describe('createTemplate', () => {
  const input = { name: 'Intake', slug: 'intake' };

  it('throws ConflictError when the slug already exists', async () => {
    ctx.prisma.form_template.findUnique.mockResolvedValue({ id: 'existing' });
    await expect(createTemplate(ctx as never, 'user-1', input)).rejects.toBeInstanceOf(ConflictError);
    expect(ctx.prisma.form_template.create).not.toHaveBeenCalled();
  });

  it('creates with JSON defaults when optional fields are omitted', async () => {
    ctx.prisma.form_template.findUnique.mockResolvedValue(null);
    ctx.prisma.form_template.create.mockResolvedValue({ id: 'new-1' });
    await createTemplate(ctx as never, 'user-1', input);
    expect(ctx.prisma.form_template.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Intake',
        slug: 'intake',
        description: null,
        categoryId: null,
        createdBy: 'user-1',
        fields: [],
        catalogs: {},
        columns: [],
      }),
    });
  });
});

describe('seedWorkbenchFromTemplate', () => {
  it('throws NotFoundError when the template is missing', async () => {
    ctx.prisma.form_template.findUnique.mockResolvedValue(null);
    await expect(
      seedWorkbenchFromTemplate(ctx as never, 'missing', { projectId: 'p1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('seeds a workbench form, counting non-title leaves and stamping the title', async () => {
    ctx.prisma.form_template.findUnique.mockResolvedValue({
      slug: 'intake',
      name: 'Intake Form',
      fields: [{ type: 'title' }, { type: 'text' }, { type: 'number' }],
      catalogs: { c: 1 },
      columns: ['a'],
    });
    ctx.prisma.fe_workbench_form.create.mockResolvedValue({ id: 'wb-1' });
    const res = await seedWorkbenchFromTemplate(ctx as never, 't1', { projectId: 'p1', componentId: 'comp-1' });
    expect(res).toEqual({ workbenchFormId: 'wb-1' });
    const data = ctx.prisma.fe_workbench_form.create.mock.calls[0]?.[0].data;
    expect(data).toMatchObject({
      projectId: 'p1',
      componentId: 'comp-1',
      title: 'Intake Form',
      fieldCount: 2, // title excluded
      status: 'ready',
    });
    expect(data.id).toMatch(/^intake-/);
  });
});
