/**
 * Rail + Panel navigation model.
 *
 * Replaces the old flat `NAV` array. Every top-level route is grouped under a
 * rail *category*; the rail shows one icon per category and the panel shows
 * that category's items. Preserves the original `href` / PrimeIcon / i18n key
 * / `superadminOnly` wiring verbatim — only the grouping is new.
 *
 * `labelKey` values are resolved against the `navigation` i18n namespace
 * (`t(labelKey)`), so they carry the full sub-path (`items.*`, `sections.*`,
 * `categories.*`).
 *
 * Items use their `href` as a stable `id` — that id is what the favorites
 * store (localStorage `ga10-rail-favorites`) persists.
 */

/** A submenu child of a NavLink. Structural only today (no category populates
 *  `children` yet); the panel renders the expand chevron + children when present. */
export type NavSubLink = {
  id: string;
  href: string;
  labelKey: string;
  icon?: string;
};

export type NavLink = {
  id: string;
  href: string;
  /** PrimeIcon class, e.g. `pi pi-home`. */
  icon: string;
  /** i18n key under the `navigation` namespace, e.g. `items.dashboard`. */
  labelKey: string;
  superadminOnly?: boolean;
  children?: NavSubLink[];
};

export type NavCategory = {
  id: string;
  /** i18n key under the `navigation` namespace, e.g. `sections.operations`. */
  labelKey: string;
  /** Rail icon (PrimeIcon class). */
  icon: string;
  items: NavLink[];
  /** Marks the synthetic Pinned category (renders the pin glyph in the header). */
  pinned?: boolean;
};

const link = (
  href: string,
  icon: string,
  labelKey: string,
  extra?: Partial<NavLink>,
): NavLink => ({ id: href, href, icon, labelKey, ...extra });

export const NAV_CATEGORIES: NavCategory[] = [
  {
    id: 'home',
    labelKey: 'categories.home',
    icon: 'pi pi-home',
    items: [link('/', 'pi pi-home', 'items.dashboard')],
  },
  {
    id: 'operations',
    labelKey: 'sections.operations',
    icon: 'pi pi-users',
    items: [
      link('/beneficiaries', 'pi pi-users', 'items.beneficiaries'),
      link('/log-hours', 'pi pi-clock', 'items.logHours'),
      link('/validations', 'pi pi-check-square', 'items.validations'),
    ],
  },
  {
    id: 'tools',
    labelKey: 'sections.tools',
    icon: 'pi pi-th-large',
    items: [
      link('/dms', 'pi pi-folder-open', 'items.documents'),
      link('/reports', 'pi pi-chart-bar', 'items.reports'),
      link('/reports-builder', 'pi pi-palette', 'items.reportDesigner'),
      link('/insights', 'pi pi-compass', 'items.insights'),
      link('/library', 'pi pi-book', 'items.library'),
      link('/address-book', 'pi pi-id-card', 'items.directory'),
      link('/inbox', 'pi pi-inbox', 'items.inbox'),
    ],
  },
  {
    id: 'administration',
    labelKey: 'sections.administration',
    icon: 'pi pi-shield',
    items: [
      // Content
      link('/admin/form-engine', 'pi pi-pencil', 'items.formEngine'),
      link('/admin/catalogs', 'pi pi-tag', 'items.catalogs'),
      link('/admin/offices', 'pi pi-building', 'items.offices'),
      link('/admin/centers', 'pi pi-building-columns', 'items.centers'),
      link('/admin/services', 'pi pi-sitemap', 'items.services'),
      link('/admin/activities', 'pi pi-bolt', 'items.activities'),
      link('/admin/pathways', 'pi pi-directions', 'items.pathways'),
      link('/admin/indicators', 'pi pi-chart-line', 'items.indicators'),
      link('/admin/measurement-scales', 'pi pi-sliders-v', 'items.measurementScales'),
      link('/admin/doc-types', 'pi pi-file-check', 'items.docTypes'),
      link('/admin/donation-items', 'pi pi-gift', 'items.donationItems'),
      // Users & compliance
      link('/admin/users', 'pi pi-user', 'items.users'),
      link('/admin/alerts', 'pi pi-bell', 'items.alerts'),
      link('/admin/consent', 'pi pi-check-circle', 'items.consents'),
      // Data operations
      link('/admin/import', 'pi pi-upload', 'items.import'),
      link('/admin/anonymizer', 'pi pi-lock', 'items.anonymizer'),
      link('/admin/retention', 'pi pi-clock', 'items.retention'),
      // System
      link('/admin/queues', 'pi pi-server', 'items.queues'),
      link('/admin/logs', 'pi pi-list', 'items.logs'),
      link('/admin/ai-usage', 'pi pi-chart-line', 'items.aiUsage'),
      link('/admin/bug-reports', 'pi pi-megaphone', 'items.bugReports'),
      link('/admin/translations', 'pi pi-language', 'items.translations'),
      link('/admin/system-settings', 'pi pi-sliders-h', 'items.systemSettings', { superadminOnly: true }),
    ],
  },
];

/** True when `href` matches the active `pathname` (exact for `/`, prefix otherwise). */
export function isActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Every link across every category, plus any submenu children — used to resolve
 *  favorites (which store ids) back to full NavLinks. */
export function allNavLinks(): NavLink[] {
  const out: NavLink[] = [];
  for (const cat of NAV_CATEGORIES) {
    for (const item of cat.items) {
      out.push(item);
      if (item.children) {
        for (const c of item.children) out.push({ id: c.id, href: c.href, icon: c.icon ?? '', labelKey: c.labelKey });
      }
    }
  }
  return out;
}

/** The category whose items (or item children) contain the active route, else null. */
export function categoryForPath(pathname: string): NavCategory | null {
  for (const cat of NAV_CATEGORIES) {
    for (const item of cat.items) {
      if (isActive(item.href, pathname)) return cat;
      if (item.children?.some((c) => isActive(c.href, pathname))) return cat;
    }
  }
  return null;
}
