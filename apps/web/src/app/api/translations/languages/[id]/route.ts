/**
 * GET    /api/translations/languages/:id
 * PATCH  /api/translations/languages/:id  — activate/deactivate, rename, set flag
 * DELETE /api/translations/languages/:id  — guards via service (cannot delete base / has values)
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { LanguagesService } from '@/server/services/translations/languages.service';
import { PatchLanguageBody } from '@/server/http/schemas/translations';
import { prisma } from '@/server/prisma';
import { NotFoundError } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const GET = withAuth<Params>(
  async ({ params }) => {
    const row = await prisma.translation_language.findUnique({ where: { id: params.id } });
    if (!row) throw new NotFoundError('language_not_found');
    return json(row);
  },
  { roles: ['admin', 'developer'] },
);

export const PATCH = withAuth<Params>(
  async ({ req, ctx, params }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = PatchLanguageBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const svc = new LanguagesService(ctx);
    if (parsed.data.isActive !== undefined) {
      await svc.setActive(params.id, parsed.data.isActive);
    }
    if (parsed.data.name !== undefined || parsed.data.flag !== undefined) {
      await ctx.prisma.translation_language.update({
        where: { id: params.id },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.flag !== undefined ? { flag: parsed.data.flag } : {}),
        },
      });
    }
    const fresh = await ctx.prisma.translation_language.findUnique({ where: { id: params.id } });
    return json(fresh);
  },
  { roles: ['admin', 'developer'] },
);

export const DELETE = withAuth<Params>(
  async ({ ctx, params }) => {
    await new LanguagesService(ctx).remove(params.id);
    return json({ ok: true });
  },
  { roles: ['admin', 'developer'] },
);
