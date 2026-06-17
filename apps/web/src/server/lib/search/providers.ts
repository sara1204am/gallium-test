// Concrete search providers (Phase 3). One per searchable entity; each owns its
// Prisma query (prefix-first + substring fallback) and result mapping. Office
// scope is applied by the provider when `scopeResource` is set; the handler
// resolves the allowlist and passes it in.

import {
  type SearchProvider,
  type SearchResultItem,
  matchFilter,
  prefixThenContains,
} from './types';

const beneficiaryProvider: SearchProvider = {
  type: 'beneficiaries',
  permission: 'beneficiary:*',
  scopeResource: 'beneficiary:*',
  async search({ prisma, term, limit, scope }) {
    const run = (mode: 'prefix' | 'substring') =>
      prisma.beneficiary.findMany({
        where: {
          softDelete: false,
          ...(scope ? { officeId: { in: scope } } : {}),
          OR: [
            { firstName: matchFilter(mode, term) },
            { lastName: matchFilter(mode, term) },
            { email: matchFilter(mode, term) },
            { username: matchFilter(mode, term) },
          ],
        },
        select: { id: true, firstName: true, lastName: true, email: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
    const rows = await prefixThenContains({ limit, run, keyOf: (r) => r.id });
    return rows.map(
      (b): SearchResultItem => ({
        id: b.id,
        label: [b.firstName, b.lastName].filter(Boolean).join(' ') || b.email || b.id,
        sublabel: b.email ?? undefined,
        href: `/beneficiaries/${b.id}`,
      }),
    );
  },
};

const documentProvider: SearchProvider = {
  type: 'documents',
  permission: 'dms:*',
  scopeResource: 'dms:*',
  async search({ prisma, term, limit, scope }) {
    const run = (mode: 'prefix' | 'substring') =>
      prisma.dms.findMany({
        where: {
          softDelete: false,
          scanStatus: { not: 'PENDING' },
          ...(scope ? { officeId: { in: scope } } : {}),
          name: matchFilter(mode, term),
        },
        select: { id: true, name: true, fileName: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
    const rows = await prefixThenContains({ limit, run, keyOf: (r) => r.id });
    return rows.map(
      (d): SearchResultItem => ({
        id: d.id,
        label: d.name,
        sublabel: d.fileName,
        href: `/dms/${d.id}`,
      }),
    );
  },
};

const formProvider: SearchProvider = {
  type: 'forms',
  permission: 'form:*',
  scopeResource: null, // form definitions are global, not office-scoped
  async search({ prisma, term, limit }) {
    const run = (mode: 'prefix' | 'substring') =>
      prisma.form_definition.findMany({
        where: {
          softDelete: false,
          status: 'active',
          OR: [{ name: matchFilter(mode, term) }, { slug: matchFilter(mode, term) }],
        },
        select: { id: true, name: true, slug: true, description: true },
        orderBy: { name: 'asc' },
        take: limit,
      });
    const rows = await prefixThenContains({ limit, run, keyOf: (r) => r.id });
    return rows.map(
      (f): SearchResultItem => ({
        id: f.id,
        label: f.name,
        sublabel: f.description ?? f.slug,
        // `/forms` is gone — point staff at the Form Engine Workbench (the form's
        // uid maps 1:1 to the published `form_definition.slug`).
        href: `/admin/form-engine/editor/${f.slug}`,
      }),
    );
  },
};

const reportProvider: SearchProvider = {
  type: 'reports',
  permission: 'report:*',
  scopeResource: null, // report templates are owner-scoped, not office-scoped
  async search({ prisma, term, limit, userId }) {
    const run = (mode: 'prefix' | 'substring') =>
      prisma.reportTemplate.findMany({
        where: {
          softDelete: false,
          ownerId: userId, // you search the templates you own (Brief §15.2)
          OR: [{ name: matchFilter(mode, term) }, { slug: matchFilter(mode, term) }],
        },
        select: { id: true, name: true, category: true },
        orderBy: { name: 'asc' },
        take: limit,
      });
    const rows = await prefixThenContains({ limit, run, keyOf: (r) => r.id });
    return rows.map(
      (r): SearchResultItem => ({
        id: r.id,
        label: r.name,
        sublabel: r.category ?? undefined,
        href: `/reports/designer/${r.id}`,
      }),
    );
  },
};

export const SEARCH_PROVIDERS: SearchProvider[] = [
  beneficiaryProvider,
  documentProvider,
  formProvider,
  reportProvider,
];
