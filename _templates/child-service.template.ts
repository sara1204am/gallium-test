// Template: Service for a 1-N CHILD entity of a composite module.
// Save to: apps/web/src/server/services/{{parent}}-{{child}}.service.ts
// Modeled on apps/web/src/server/services/beneficiary-note.service.ts.
//
// Access is gated by resolving the PARENT inside the caller's office scope —
// a cross-tenant id returns 404 (IDOR prevention), never 403. The child reuses
// the parent's `{{parent}}:*` Casbin resource (read→list, write→mutate).
//
// Placeholders:
//   {{Parent}}/{{parent}}   parent entity casing
//   {{Child}}/{{child}}     child entity casing
//   {{CHILD_DTO_FIELDS}}        `field: T;` DTO type lines
//   {{CHILD_DTO_MAP}}           `field: row.field,` map lines
//   {{CHILD_CREATE_ASSIGN}}     `field: input.field,` create lines
//   {{CHILD_UPDATE_ASSIGN}}     `field: input.field,` update lines
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { find{{Parent}}ById } from '../repositories/{{parent}}.repository';
import * as repo from '../repositories/{{parent}}-{{child}}.repository';
import type { {{Child}}Row } from '../repositories/{{parent}}-{{child}}.repository';
import type { {{Child}}CreateInput, {{Child}}UpdateInput } from '../http/schemas/{{parent}}-{{child}}';

export interface {{Child}}Dto {
  id: string;
  {{parent}}Id: string;
  {{CHILD_DTO_FIELDS}}
  author: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

function map{{Child}}(row: {{Child}}Row): {{Child}}Dto {
  const author = row.author
    ? [row.author.firstName, row.author.lastName].filter(Boolean).join(' ') || 'Unknown'
    : 'System';
  return {
    id: row.id,
    {{parent}}Id: row.{{parent}}Id,
    {{CHILD_DTO_MAP}}
    author,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// Resolve the parent inside the caller's office scope.
async function assert{{Parent}}Access(ctx: RequestContext, {{parent}}Id: string, action: 'read' | 'write') {
  if (!(await enforce(ctx.user?.roles ?? [], '{{parent}}:*', action))) {
    throw new ForbiddenError(`{{parent}}_${action}_denied`);
  }
  const officeIds = await resolveOfficeScope(ctx, '{{parent}}:*');
  const parent = await find{{Parent}}ById(ctx.prisma, {{parent}}Id, { officeIds });
  if (!parent) throw new NotFoundError(`{{Parent}} ${{{parent}}Id} not found`);
}

async function assert{{Child}}InParent(ctx: RequestContext, {{parent}}Id: string, {{child}}Id: string): Promise<{{Child}}Row> {
  const row = await repo.find{{Child}}ById(ctx.prisma, {{child}}Id);
  if (!row || row.{{parent}}Id !== {{parent}}Id) throw new NotFoundError(`{{Child}} ${{{child}}Id} not found`);
  return row;
}

export async function list{{Child}}sService(ctx: RequestContext, {{parent}}Id: string): Promise<{{Child}}Dto[]> {
  await assert{{Parent}}Access(ctx, {{parent}}Id, 'read');
  const rows = await repo.list{{Child}}s(ctx.prisma, {{parent}}Id);
  return rows.map(map{{Child}});
}

export async function create{{Child}}Service(
  ctx: RequestContext,
  {{parent}}Id: string,
  input: {{Child}}CreateInput,
): Promise<{{Child}}Dto> {
  await assert{{Parent}}Access(ctx, {{parent}}Id, 'write');
  const row = await repo.create{{Child}}(ctx.prisma, {
    {{parent}}Id,
    {{CHILD_CREATE_ASSIGN}}
    createdBy: ctx.user?.id ?? null,
  });
  ctx.logger.info({ {{parent}}Id, {{child}}Id: row.id }, '{{parent}}.{{child}}.create');
  return map{{Child}}(row);
}

export async function update{{Child}}Service(
  ctx: RequestContext,
  {{parent}}Id: string,
  {{child}}Id: string,
  input: {{Child}}UpdateInput,
): Promise<{{Child}}Dto> {
  await assert{{Parent}}Access(ctx, {{parent}}Id, 'write');
  await assert{{Child}}InParent(ctx, {{parent}}Id, {{child}}Id);
  const row = await repo.update{{Child}}(ctx.prisma, {{child}}Id, {
    {{CHILD_UPDATE_ASSIGN}}
  });
  return map{{Child}}(row);
}

export async function delete{{Child}}Service(
  ctx: RequestContext,
  {{parent}}Id: string,
  {{child}}Id: string,
): Promise<void> {
  await assert{{Parent}}Access(ctx, {{parent}}Id, 'write');
  await assert{{Child}}InParent(ctx, {{parent}}Id, {{child}}Id);
  await repo.softDelete{{Child}}(ctx.prisma, {{child}}Id);
  ctx.logger.info({ {{parent}}Id, {{child}}Id }, '{{parent}}.{{child}}.softDelete');
}
