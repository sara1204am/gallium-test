import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { semanticSearchSchema } from '@/server/http/schemas/search';
import { globalSemanticSearch } from '@/server/services/search.service';
import { enforce } from '@/server/auth/acl';
import { resolveOfficeScope } from '@/server/auth/office-scope';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await checkAiUserRate(claims.sub);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = semanticSearchSchema.parse(raw);

  try {
    const result = await globalSemanticSearch(ctx, claims.roles, input);
    return json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'internal';
    const isUpstream = /openai|anthropic|embedding|api key/i.test(message);
    ctx.logger.error({ err: e }, 'POST /api/search: unexpected error');
    return NextResponse.json(
      { error: { code: isUpstream ? 'ai_upstream' : 'internal' } },
      { status: isUpstream ? 502 : 500 },
    );
  }
});

// ─── Cross-module quick search (command palette) ─────────────────────────────
// Returns up to 5 matches per entity type for `?q=`. Office scope is enforced
// per-entity via `resolveOfficeScope` — admins see everything, scoped users
// only their tenant. Forms are not office-scoped (definitions are global),
// matching the form list endpoint.

const PER_TYPE_LIMIT = 5;
const MIN_QUERY_LEN = 2;

export interface SearchResultItem {
  id: string;
  label: string;
  sublabel?: string;
  href: string;
}

export interface QuickSearchResponse {
  beneficiaries: SearchResultItem[];
  documents: SearchResultItem[];
  forms: SearchResultItem[];
}

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
  if (q.length < MIN_QUERY_LEN) {
    return json<QuickSearchResponse>({ beneficiaries: [], documents: [], forms: [] });
  }

  const [canReadBeneficiary, canReadDms, canReadForm] = await Promise.all([
    enforce(claims.roles, 'beneficiary:*', 'read').catch(() => false),
    enforce(claims.roles, 'dms:*', 'read').catch(() => false),
    enforce(claims.roles, 'form:*', 'read').catch(() => false),
  ]);

  const beneficiaryScope = canReadBeneficiary
    ? await resolveOfficeScope(ctx, 'beneficiary:*')
    : null;
  const dmsScope = canReadDms ? await resolveOfficeScope(ctx, 'dms:*') : null;

  const [beneficiaries, documents, forms] = await Promise.all([
    canReadBeneficiary
      ? ctx.prisma.beneficiary.findMany({
          where: {
            softDelete: false,
            ...(beneficiaryScope ? { officeId: { in: beneficiaryScope } } : {}),
            OR: [
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { username: { contains: q, mode: 'insensitive' } },
            ],
          },
          select: { id: true, firstName: true, lastName: true, email: true },
          orderBy: { createdAt: 'desc' },
          take: PER_TYPE_LIMIT,
        })
      : Promise.resolve(
          [] as Array<{
            id: string;
            firstName: string | null;
            lastName: string | null;
            email: string | null;
          }>,
        ),
    canReadDms
      ? ctx.prisma.dms.findMany({
          where: {
            softDelete: false,
            scanStatus: { not: 'PENDING' },
            ...(dmsScope ? { officeId: { in: dmsScope } } : {}),
            name: { contains: q, mode: 'insensitive' },
          },
          select: { id: true, name: true, fileName: true },
          orderBy: { createdAt: 'desc' },
          take: PER_TYPE_LIMIT,
        })
      : Promise.resolve([] as Array<{ id: string; name: string; fileName: string }>),
    canReadForm
      ? ctx.prisma.form_definition.findMany({
          where: {
            softDelete: false,
            status: 'active',
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { slug: { contains: q, mode: 'insensitive' } },
            ],
          },
          select: { id: true, name: true, slug: true, description: true },
          orderBy: { name: 'asc' },
          take: PER_TYPE_LIMIT,
        })
      : Promise.resolve(
          [] as Array<{ id: string; name: string; slug: string; description: string | null }>,
        ),
  ]);

  const response: QuickSearchResponse = {
    beneficiaries: beneficiaries.map((b) => ({
      id: b.id,
      label: [b.firstName, b.lastName].filter(Boolean).join(' ') || b.email || b.id,
      sublabel: b.email ?? undefined,
      href: `/beneficiaries/${b.id}`,
    })),
    documents: documents.map((d) => ({
      id: d.id,
      label: d.name,
      sublabel: d.fileName,
      href: `/dms/${d.id}`,
    })),
    forms: forms.map((f) => ({
      id: f.id,
      label: f.name,
      sublabel: f.description ?? f.slug,
      // `/forms` is gone — point staff at the Form Engine Workbench (the form's
      // uid maps 1:1 to the published `form_definition.slug`).
      href: `/admin/form-engine/editor/${f.slug}`,
    })),
  };

  return json(response);
});
