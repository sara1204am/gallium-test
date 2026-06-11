// Template: nested REST Route Handlers for a 1-N CHILD entity.
// Modeled on apps/web/src/app/api/beneficiaries/[id]/notes/**.
//
// This file holds BOTH route handlers, separated by the `@@@FILE` delimiter the
// codegen splits on. The `[id]` segment is the PARENT id; `[{{child}}Id]` the child.
//
// Placeholders:
//   {{Parent}}/{{parent}}   parent casing
//   {{Child}}/{{child}}     child casing
//   {{children}}            plural camelCase used in service fn names (e.g. familyMembers)
//   {{childKebab}}          url segment, kebab-case  (e.g. family-members)
//   {{childIdParam}}        route param name         (e.g. familyMemberId)

// @@@FILE: apps/web/src/app/api/{{parents}}/[id]/{{childKebab}}/route.ts
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { {{child}}CreateSchema } from '@/server/http/schemas/{{parent}}-{{child}}';
import { create{{Child}}Service, list{{Child}}sService } from '@/server/services/{{parent}}-{{child}}.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const rows = await list{{Child}}sService(ctx, params.id);
  return json({ rows });
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = {{child}}CreateSchema.parse(raw);
  const row = await create{{Child}}Service(ctx, params.id, input);
  return json(row, 201);
});

// @@@FILE: apps/web/src/app/api/{{parents}}/[id]/{{childKebab}}/[{{childIdParam}}]/route.ts
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { {{child}}UpdateSchema } from '@/server/http/schemas/{{parent}}-{{child}}';
import { delete{{Child}}Service, update{{Child}}Service } from '@/server/services/{{parent}}-{{child}}.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; {{childIdParam}}: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = {{child}}UpdateSchema.parse(raw);
  const row = await update{{Child}}Service(ctx, params.id, params.{{childIdParam}}, input);
  return json(row);
});

export const DELETE = withAuth<{ id: string; {{childIdParam}}: string }>(async ({ ctx, params }) => {
  await delete{{Child}}Service(ctx, params.id, params.{{childIdParam}});
  return json({ ok: true });
});
