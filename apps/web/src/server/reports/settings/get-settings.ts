import { prisma } from '@/server/prisma';
import {
  mapReportSettingsRow,
  REPORT_SETTINGS_DEFAULTS,
  type ReportRuntimeSettings,
} from '@ga10/shared/reports/settings';

// Cached accessor for the reports-module settings singleton. Reads the single
// `report_settings` row and maps it to typed runtime settings. Cached in-process
// for a short TTL so the hot paths (signing, generation, cache lookups) don't hit
// the DB per call; `invalidateReportSettings()` clears it on update so the UI
// reflects changes immediately. Falls back to env/static defaults when no row
// exists yet (e.g. a DB seeded before this feature).

const TTL_MS = 15_000;
let cache: { value: ReportRuntimeSettings; at: number } | null = null;

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
}

function envFallback(): ReportRuntimeSettings {
  return {
    ...REPORT_SETTINGS_DEFAULTS,
    pkiOrgName: process.env.PKI_ORG_NAME?.trim() || REPORT_SETTINGS_DEFAULTS.pkiOrgName,
    pkiCountry: (process.env.PKI_COUNTRY?.trim() || REPORT_SETTINGS_DEFAULTS.pkiCountry)
      .toUpperCase()
      .slice(0, 2),
    cacheTtlSeconds: envInt('REPORT_CACHE_TTL', REPORT_SETTINGS_DEFAULTS.cacheTtlSeconds),
    jobTimeoutMs: envInt('REPORT_JOB_TIMEOUT_MS', REPORT_SETTINGS_DEFAULTS.jobTimeoutMs),
    maxJobRetries: envInt('MAX_JOB_RETRIES', REPORT_SETTINGS_DEFAULTS.maxJobRetries),
  };
}

/** Resolve the reports-module runtime settings (cached). */
export async function getReportSettings(): Promise<ReportRuntimeSettings> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const row = await prisma.reportSettings.findFirst({ orderBy: { createdAt: 'asc' } });
  const value = row ? mapReportSettingsRow(row) : envFallback();
  cache = { value, at: Date.now() };
  return value;
}

/** Clear the in-process cache so the next read reflects a just-saved change. */
export function invalidateReportSettings(): void {
  cache = null;
}
