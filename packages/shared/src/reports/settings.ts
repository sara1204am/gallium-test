// Reports-module runtime settings — the typed shape shared by the web app, the
// worker, and the settings UI. The values live in the `report_settings` table
// (a global singleton); this module is dependency-free (no prisma, no env) so it
// can be imported from any layer including the client bundle. Each app provides
// its own accessor that reads the row and falls back to env/static defaults.

export type SignerNameMode = 'locked' | 'open';

export interface ReportRuntimeSettings {
  /** Organization name embedded in the signing cert subject (O=) + signature appearance. */
  pkiOrgName: string;
  /** ISO-3166 alpha-2 country code embedded in the signing cert subject (C=). */
  pkiCountry: string;
  /** 'locked' = signer name is the logged-in user (read-only); 'open' = editable. */
  signerNameMode: SignerNameMode;
  /** Default PAdES signing reason; null = use the built-in fallback. */
  defaultSignReason: string | null;
  /** Report-output cache TTL in seconds. 0 disables caching. */
  cacheTtlSeconds: number;
  /** Per-job generation timeout in milliseconds. */
  jobTimeoutMs: number;
  /** BullMQ attempts before a generation job is marked failed. */
  maxJobRetries: number;
  /** Days to keep a GeneratedReport before automatic cleanup. 0 = keep forever. */
  retentionDays: number;
}

/** Static defaults — mirror the Prisma column defaults and the seed. */
export const REPORT_SETTINGS_DEFAULTS: ReportRuntimeSettings = {
  pkiOrgName: 'Gallium-10',
  pkiCountry: 'BO',
  signerNameMode: 'locked',
  defaultSignReason: null,
  cacheTtlSeconds: 300,
  jobTimeoutMs: 120000,
  maxJobRetries: 3,
  retentionDays: 0,
};

export function normalizeSignerNameMode(value: unknown): SignerNameMode {
  return value === 'open' ? 'open' : 'locked';
}

/** Shape of the raw `report_settings` row (as Prisma returns it). */
export interface ReportSettingsRow {
  pkiOrgName: string;
  pkiCountry: string;
  signerNameMode: string;
  defaultSignReason: string | null;
  cacheTtlSeconds: number;
  jobTimeoutMs: number;
  maxJobRetries: number;
  retentionDays: number;
}

/** Map a DB row to the typed runtime settings (normalizing the string enum). */
export function mapReportSettingsRow(row: ReportSettingsRow): ReportRuntimeSettings {
  return {
    pkiOrgName: row.pkiOrgName,
    pkiCountry: row.pkiCountry,
    signerNameMode: normalizeSignerNameMode(row.signerNameMode),
    defaultSignReason: row.defaultSignReason,
    cacheTtlSeconds: row.cacheTtlSeconds,
    jobTimeoutMs: row.jobTimeoutMs,
    maxJobRetries: row.maxJobRetries,
    retentionDays: row.retentionDays,
  };
}
