// Concrete search providers (Phase 3 + offices). One per searchable entity; each
// owns its Prisma query (prefix-first + substring fallback, token-aware) and
// result mapping. Office scope is applied by the provider when `scopeResource`
// is set; the handler resolves the allowlist and passes it in.

import {
  type SearchProvider,
  type SearchResultItem,
  matchFilter,
  prefixThenContains,
  tokenize,
} from './types';

type Mode = 'prefix' | 'substring';

const beneficiaryProvider: SearchProvider = {
  type: 'beneficiaries',
  permission: 'beneficiary:*',
  scopeResource: 'beneficiary:*',
  async search({ prisma, term, limit, scope }) {
    const tokens = tokenize(term);
    const run = (mode: Mode) =>
      prisma.beneficiary.findMany({
        where: {
          softDelete: false,
          ...(scope ? { officeId: { in: scope } } : {}),
          // Each token must match at least one field (so "Miguel Sanchez"
          // matches firstName=Miguel AND lastName=Sanchez).
          AND: tokens.map((tok) => ({
            OR: [
              { firstName: matchFilter(mode, tok) },
              { lastName: matchFilter(mode, tok) },
              { email: matchFilter(mode, tok) },
              { username: matchFilter(mode, tok) },
            ],
          })),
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
    const tokens = tokenize(term);
    const run = (mode: Mode) =>
      prisma.dms.findMany({
        where: {
          softDelete: false,
          scanStatus: { not: 'PENDING' },
          ...(scope ? { officeId: { in: scope } } : {}),
          AND: tokens.map((tok) => ({ OR: [{ name: matchFilter(mode, tok) }] })),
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
    const tokens = tokenize(term);
    const run = (mode: Mode) =>
      prisma.form_definition.findMany({
        where: {
          softDelete: false,
          status: 'active',
          AND: tokens.map((tok) => ({
            OR: [{ name: matchFilter(mode, tok) }, { slug: matchFilter(mode, tok) }],
          })),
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
    const tokens = tokenize(term);
    const run = (mode: Mode) =>
      prisma.reportTemplate.findMany({
        where: {
          softDelete: false,
          ownerId: userId, // you search the templates you own (Brief §15.2)
          AND: tokens.map((tok) => ({
            OR: [{ name: matchFilter(mode, tok) }, { slug: matchFilter(mode, tok) }],
          })),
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

const officeProvider: SearchProvider = {
  type: 'offices',
  permission: 'office:*',
  // Offices are scoped by their OWN id (not officeId). `resolveOfficeScope`
  // returns undefined for office:* admins (see all) or the allowlist otherwise.
  scopeResource: 'office:*',
  async search({ prisma, term, limit, scope }) {
    const tokens = tokenize(term);
    const run = (mode: Mode) =>
      prisma.office.findMany({
        where: {
          softDelete: false,
          ...(scope ? { id: { in: scope } } : {}),
          AND: tokens.map((tok) => ({
            OR: [{ name: matchFilter(mode, tok) }, { code: matchFilter(mode, tok) }],
          })),
        },
        select: { id: true, name: true, code: true, addressCity: true },
        orderBy: { name: 'asc' },
        take: limit,
      });
    const rows = await prefixThenContains({ limit, run, keyOf: (r) => r.id });
    return rows.map(
      (o): SearchResultItem => ({
        id: o.id,
        label: o.name ?? o.code,
        sublabel: o.addressCity ?? o.code,
        href: `/admin/offices/${o.id}`,
      }),
    );
  },
};

const userProvider: SearchProvider = {
  type: 'users',
  permission: 'user:*',
  scopeResource: null, // staff users are an admin-only module, not office-scoped
  async search({ prisma, term, limit }) {
    const tokens = tokenize(term);
    const run = (mode: Mode) =>
      prisma.user.findMany({
        where: {
          softDelete: false,
          AND: tokens.map((tok) => ({
            OR: [
              { firstName: matchFilter(mode, tok) },
              { lastName: matchFilter(mode, tok) },
              { email: matchFilter(mode, tok) },
              { username: matchFilter(mode, tok) },
            ],
          })),
        },
        select: { id: true, firstName: true, lastName: true, email: true, username: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
    const rows = await prefixThenContains({ limit, run, keyOf: (r) => r.id });
    return rows.map(
      (u): SearchResultItem => ({
        id: u.id,
        label:
          [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.email || u.id,
        sublabel: u.email ?? u.username ?? undefined,
        href: `/admin/users/${u.id}`,
      }),
    );
  },
};

export const SEARCH_PROVIDERS: SearchProvider[] = [
  beneficiaryProvider,
  documentProvider,
  formProvider,
  reportProvider,
  officeProvider,
  userProvider,
];
