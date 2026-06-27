// Curated, display-only metadata for the About page.
//
// Tech-stack names/versions are proper nouns (not translated). Capability
// titles/descriptions ARE translated — this file only carries the stable `key`
// (resolved to `about.capabilities.<key>.title|desc`) and its icon.

export interface TechItem {
  /** Proper-noun name, shown as-is. */
  name: string;
  /** Optional version label (omit when not meaningful, e.g. PostgreSQL/Redis). */
  version?: string;
  /** PrimeReact icon class, e.g. `pi pi-database`. */
  icon: string;
}

/** The stack we proudly run on. Versions track apps/web/package.json. */
export const TECH_STACK: readonly TechItem[] = [
  { name: 'Next.js', version: '16', icon: 'pi pi-server' },
  { name: 'React', version: '19', icon: 'pi pi-sparkles' },
  { name: 'TypeScript', version: '5.7', icon: 'pi pi-code' },
  { name: 'Prisma', version: '6', icon: 'pi pi-database' },
  { name: 'PostgreSQL', icon: 'pi pi-database' },
  { name: 'Redis', icon: 'pi pi-bolt' },
  { name: 'BullMQ', version: '5', icon: 'pi pi-inbox' },
  { name: 'Tailwind CSS', version: '4', icon: 'pi pi-palette' },
  { name: 'PrimeReact', version: '10', icon: 'pi pi-th-large' },
  { name: 'next-intl', version: '4', icon: 'pi pi-globe' },
  { name: 'Zod', version: '3', icon: 'pi pi-check-circle' },
  { name: 'Zustand', version: '5', icon: 'pi pi-box' },
] as const;

export type CapabilityKey =
  | 'caseManagement'
  | 'forms'
  | 'reports'
  | 'ai'
  | 'offline'
  | 'documents'
  | 'i18n'
  | 'security';

export interface CapabilityItem {
  key: CapabilityKey;
  icon: string;
}

/** Platform feature highlights. Title/desc come from i18n per `key`. */
export const CAPABILITIES: readonly CapabilityItem[] = [
  { key: 'caseManagement', icon: 'pi pi-users' },
  { key: 'forms', icon: 'pi pi-pencil' },
  { key: 'reports', icon: 'pi pi-chart-bar' },
  { key: 'ai', icon: 'pi pi-sparkles' },
  { key: 'offline', icon: 'pi pi-cloud' },
  { key: 'documents', icon: 'pi pi-file' },
  { key: 'i18n', icon: 'pi pi-globe' },
  { key: 'security', icon: 'pi pi-shield' },
] as const;

/** Number of UI locales the platform ships (en, es, fr, pt, ar, de, it). */
export const SUPPORTED_LOCALE_COUNT = 7;

/** Public repository links surfaced in the About footer. */
export const REPO_URL = 'https://github.com/TutatorDev/gallium-10';
export const CHANGELOG_URL = `${REPO_URL}/blob/master/CHANGELOG.md`;
export const releasesUrl = (version: string) => `${REPO_URL}/releases/tag/v${version}`;
