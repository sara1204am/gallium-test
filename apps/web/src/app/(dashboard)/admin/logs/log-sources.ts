// Static map of log-source metadata, keyed by the same tab keys used in
// `logs-client.tsx`. Used by the "Archive & delete by date range" feature to
// resolve the backend `model` name, the cache `moduleId` to invalidate, and the
// list `endpoint` used for the impact-count preview.

export interface LogSource {
  model: string;
  moduleId: string;
  endpoint: string;
}

export const LOG_SOURCES: Record<string, LogSource> = {
  system: { model: 'system_log', moduleId: 'system-logs', endpoint: 'system' },
  app: { model: 'unified_application_log', moduleId: 'app-logs', endpoint: 'app' },
  audit: { model: 'audit_access_log', moduleId: 'audit-logs', endpoint: 'audit' },
  entity: { model: 'entity_audit_log', moduleId: 'entity-logs', endpoint: 'entity' },
  auth: { model: 'user_login_log', moduleId: 'auth-logs', endpoint: 'auth' },
  sessions: { model: 'session', moduleId: 'active-sessions', endpoint: 'sessions' },
  dms: { model: 'dms_log', moduleId: 'dms-logs', endpoint: 'dms' },
  library: { model: 'library_log', moduleId: 'library-logs', endpoint: 'library' },
  comms: { model: 'comms_log', moduleId: 'comms-logs', endpoint: 'comms' },
  aiUsage: { model: 'ai_prompt_log', moduleId: 'ai-usage-logs', endpoint: 'ai-usage' },
  anonymizer: { model: 'anonymizer_log', moduleId: 'anonymizer-logs', endpoint: 'anonymizer' },
  retention: { model: 'retention_audit_log', moduleId: 'retention-logs', endpoint: 'retention' },
};

// Reverse lookup model → tab key, so the archive list can show the friendly tab
// label (via `adminLogs.tabs.<key>`) for a stored `model` name.
export const MODEL_TO_TAB: Record<string, string> = Object.fromEntries(
  Object.entries(LOG_SOURCES).map(([tab, s]) => [s.model, tab]),
);

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Default archive file name: `${model}_${YYYY-MM-DD}_${HHMM}.json` (UTC).
 * e.g. `system_log_2026-06-16_1430.json`.
 */
export function defaultArchiveName(model: string, now: Date): string {
  const date = `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`;
  const time = `${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}`;
  return `${model}_${date}_${time}.json`;
}
