// Form Engine — form template library. Templates seed new workbench forms;
// edits to the seeded form do NOT propagate back to the template (the seed is a
// copy).
//
// Restored + adapted from master:
//   - `form_engine_workbench_form` → `fe_workbench_form`;
//   - the template's `fields` JSON seeds the workbench `schema` column (master
//     wrote a `fields` column); `fieldCount` + `updatedAt` are stamped.

import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../../http/context';
import { ConflictError, NotFoundError } from '../../http/errors';

export interface TemplateRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: { id: string; name: string; slug: string } | null;
  fieldCount: number;
}

export async function listTemplates(ctx: RequestContext): Promise<TemplateRow[]> {
  const rows = await ctx.prisma.form_template.findMany({
    include: { category: { select: { id: true, name: true, slug: true } } },
    orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    category: r.category,
    fieldCount: Array.isArray(r.fields) ? (r.fields as unknown[]).length : 0,
  }));
}

export interface CreateTemplateInput {
  name: string;
  slug: string;
  description?: string | null;
  categoryId?: string | null;
  fields?: unknown;
  catalogs?: unknown;
  columns?: unknown;
}

export async function createTemplate(
  ctx: RequestContext,
  createdBy: string,
  input: CreateTemplateInput,
) {
  const existing = await ctx.prisma.form_template.findUnique({
    where: { slug: input.slug },
    select: { id: true },
  });
  if (existing) throw new ConflictError('template_slug_exists');

  return ctx.prisma.form_template.create({
    data: {
      name: input.name,
      slug: input.slug,
      description: input.description ?? null,
      categoryId: input.categoryId ?? null,
      createdBy,
      fields: (input.fields ?? []) as Prisma.InputJsonValue,
      catalogs: (input.catalogs ?? {}) as Prisma.InputJsonValue,
      columns: (input.columns ?? []) as Prisma.InputJsonValue,
    },
  });
}

function countLeafFields(schema: unknown): number {
  if (!Array.isArray(schema)) return 0;
  let n = 0;
  for (const el of schema) {
    if (el && typeof el === 'object' && (el as Record<string, unknown>).type !== 'title') {
      n++;
    }
  }
  return n;
}

export async function seedWorkbenchFromTemplate(
  ctx: RequestContext,
  templateId: string,
  target: { projectId: string; componentId?: string | null },
): Promise<{ workbenchFormId: string }> {
  const tpl = await ctx.prisma.form_template.findUnique({
    where: { id: templateId },
  });
  if (!tpl) throw new NotFoundError('template_not_found');

  // The workbench id is derived from the slug + a short suffix so multiple
  // seeded copies of the same template don't collide.
  const id = `${tpl.slug.slice(0, 30)}-${Math.random().toString(36).slice(2, 8)}`;
  const schema = tpl.fields ?? [];
  const created = await ctx.prisma.fe_workbench_form.create({
    data: {
      id,
      projectId: target.projectId,
      componentId: target.componentId ?? null,
      title: tpl.name,
      schema: schema as Prisma.InputJsonValue,
      choiceLists: tpl.catalogs as Prisma.InputJsonValue,
      columns: tpl.columns as Prisma.InputJsonValue,
      fieldCount: countLeafFields(schema),
      status: 'ready',
      updatedAt: Date.now(),
    },
    select: { id: true },
  });
  return { workbenchFormId: created.id };
}
