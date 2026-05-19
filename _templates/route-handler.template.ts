// Template: REST Route Handler (Next.js App Router)
// Replace {{Name}}, {{name}}, {{plural}}, {{model}}.
// Save to: apps/web/src/app/api/{{plural}}/route.ts

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { {{Name}}Service } from '@/server/services/{{name}}.service';

const ListQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  take: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(120).optional(),
});

const CreateBody = z.object({
  // TODO: fields
}).strict();

export const GET = withAuth(async (req: NextRequest, ctx) => {
  const parsed = ListQuery.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return error(400, 'invalid_query', parsed.error.flatten());
  const result = await new {{Name}}Service(ctx).getPaginated(parsed.data);
  return json(result);
});

export const POST = withAuth(async (req: NextRequest, ctx) => {
  const body = await req.json().catch(() => null);
  const parsed = CreateBody.safeParse(body);
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
  const created = await new {{Name}}Service(ctx).create(parsed.data);
  return json(created, 201);
}, { roles: ['admin', 'editor'] });
