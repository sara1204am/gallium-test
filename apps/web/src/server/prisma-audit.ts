// I1: Prisma audit extension — captures every write to audited models.
// `office` writes its entity_audit_log row synchronously within the request;
// all other audited models enqueue a fire-and-forget job (BullMQ) to entity_audit_log.
// Uses AsyncLocalStorage to propagate the per-request userId into the global
// Prisma extension without polluting call sites.
import { AsyncLocalStorage } from 'node:async_hooks';
import { Prisma, type PrismaClient } from '@prisma/client';
import { entityAuditQueue } from './queues/entity-audit.queue';
import { logger } from './logger';

export const auditContext = new AsyncLocalStorage<{ userId: string | null }>();

// Models that warrant an audit trail. Excludes high-volume/internal tables
// (ai_prompt_log, casbin_rule, passkey_challenge, system_log, etc.).
const AUDITED_MODELS = new Set([
  'beneficiary', 'office', 'user', 'address_book',
  'catalog', 'catalog_item', 'alert', 'form_response', 'dms',
  'consent_agreement', 'consent_translation', 'consent_acceptance',
  // LU-2: library file lifecycle — DESIGN §3.4 / §7.2
  'library', 'library_file_version',
  // Beneficiaries redesign — note board (N10) + form assignments (CF6) feed
  // the consolidated detail History timeline.
  'beneficiary_note', 'beneficiary_form_assignment',
  // Reports usage/audit (F2): template lifecycle — create/edit/publish/delete.
  // "Who generated what" is intentionally NOT audited here (it is first-class on
  // GeneratedReport.requestedBy and a broadcast would flood the table); it is
  // surfaced via aggregation in the usage dashboard instead.
  // NOTE: this set is keyed by the PRISMA MODEL name (what $allOperations passes),
  // not the DB table — the model is `ReportTemplate` (@@map report_template_v2),
  // so the table name never matched and template writes silently skipped auditing.
  'ReportTemplate',
]);

// Heavy JSON columns recorded as a "changed" marker rather than stored in full.
// report_template_v2.canvasJson is the entire visual design (can be hundreds of
// KB) and the designer autosaves frequently — persisting old+new on every save
// would bloat entity_audit_log. The audit still captures THAT these changed plus
// every lightweight metadata field (name, slug, lifecycleStatus, isPublished,
// version, ownerId, …), which is what the trail actually needs.
const HEAVY_FIELDS_BY_MODEL: Record<string, Set<string>> = {
  // Keyed by the Prisma model name (see AUDITED_MODELS note), not the DB table.
  ReportTemplate: new Set(['canvasJson', 'datasources', 'parameters', 'publicConfig', 'thumbnail']),
};
const HEAVY_FIELD_MARKER = '[changed]';

const WRITE_OPS = new Set([
  'create', 'createMany', 'update', 'updateMany',
  'delete', 'deleteMany', 'upsert',
]);

// biome-ignore lint/suspicious/noExplicitAny: result shape is model-dependent
function extractEntityId(args: any, result: unknown): string | null {
  if (result && typeof result === 'object' && 'id' in result) {
    return String((result as Record<string, unknown>).id);
  }
  const whereId = args?.where?.id;
  if (typeof whereId === 'string') return whereId;
  return null;
}

// Secrets must never be persisted in the audit diff (security.md). Stripped from
// both `data` (new) and `before` (old) before storage.
const SECRET_KEYS = new Set(['password', 'passwordHash', 'passwordChangedAt']);

function sanitize(obj: unknown, model?: string | null): Record<string, unknown> | null {
  if (!obj || typeof obj !== 'object') return null;
  const heavy = model ? HEAVY_FIELDS_BY_MODEL[model] : undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (SECRET_KEYS.has(k)) continue;
    out[k] = heavy?.has(k) ? HEAVY_FIELD_MARKER : v;
  }
  return out;
}

// Read the row's prior values BEFORE an update/delete so the audit can store an
// old→new diff. Best-effort: returns null (no `before`) on any error or when the
// model delegate / `where` is unavailable. Reads the full row (no dynamic
// `select`, which could throw on a non-column key) and then picks the fields the
// write touches — for an update, the keys in `args.data`; for a delete, the
// whole row. Secrets are excluded.
async function readBeforeState(
  operation: string,
  // biome-ignore lint/suspicious/noExplicitAny: dynamic model delegate
  delegate: any,
  // biome-ignore lint/suspicious/noExplicitAny: args shape varies by operation
  args: any,
  model?: string | null,
): Promise<Record<string, unknown> | null> {
  try {
    if (!delegate?.findUnique || !args?.where) return null;
    const oldRow = await delegate.findUnique({ where: args.where });
    if (!oldRow || typeof oldRow !== 'object') return null;
    const row = oldRow as Record<string, unknown>;
    const heavy = model ? HEAVY_FIELDS_BY_MODEL[model] : undefined;
    const keys =
      operation === 'update' && args.data && typeof args.data === 'object'
        ? Object.keys(args.data as Record<string, unknown>)
        : Object.keys(row);
    const before: Record<string, unknown> = {};
    for (const k of keys) {
      if (SECRET_KEYS.has(k)) continue;
      // Heavy blobs are recorded as a marker in `data`; skip the old value too.
      if (heavy?.has(k)) continue;
      if (k in row) before[k] = row[k];
    }
    return Object.keys(before).length > 0 ? before : null;
  } catch {
    return null;
  }
}

// biome-ignore lint/suspicious/noExplicitAny: args shape varies by operation
function buildDiff(operation: string, args: any, before: Record<string, unknown> | null, model?: string | null): Record<string, unknown> | null {
  if (operation === 'create' || operation === 'upsert') return { data: sanitize(args?.data, model) };
  // `before` (prior values) lets the timeline render old→new and drop fields
  // that didn't actually change. Historical rows written before this change
  // simply have no `before` key (old = empty).
  if (operation === 'update') return { data: sanitize(args?.data, model), where: args?.where ?? null, ...(before ? { before } : {}) };
  if (operation === 'delete') return { where: args?.where ?? null, ...(before ? { before } : {}) };
  if (operation === 'updateMany') return { data: sanitize(args?.data, model), where: args?.where ?? null, type: 'batch' };
  return null;
}

export function withAuditExtension(prismaClient: PrismaClient): PrismaClient {
  const extended = prismaClient.$extends({
    query: {
      $allModels: {
        // biome-ignore lint/suspicious/noExplicitAny: $allOperations callback types are generic
        async $allOperations({ model, operation, args, query }: any) {
          const audited = WRITE_OPS.has(operation) && AUDITED_MODELS.has(model ?? '');

          // Capture the prior row BEFORE the write runs (update/delete only) so
          // the audit can record an old→new diff. Best-effort, never throws.
          // Reads via the BASE client delegate so it never re-enters this hook.
          const before =
            audited && (operation === 'update' || operation === 'delete')
              ? await readBeforeState(operation, (prismaClient as unknown as Record<string, unknown>)[model ?? ''], args, model)
              : null;

          const result = await query(args);

          if (!audited) {
            return result;
          }

          const userId = auditContext.getStore()?.userId ?? null;
          const entityId = extractEntityId(args, result) ?? 'batch';
          const auditOp = operation as 'create' | 'update' | 'delete';
          const diffJson = buildDiff(operation, args, before, model);

          // office: write the audit log synchronously within the request
          // (DESIGN §6). entity_audit_log is not audited, so no recursion.
          if (model === 'office') {
            try {
              await prismaClient.entity_audit_log.create({
                data: {
                  model,
                  entityId,
                  operation: auditOp,
                  userId,
                  diffJson: diffJson !== null ? (diffJson as Prisma.InputJsonValue) : Prisma.JsonNull,
                },
              });
            } catch (err: unknown) {
              logger.warn({ err }, 'audit-extension: sync office audit write failed');
            }
            return result;
          }

          // all other models: fire-and-forget via BullMQ
          entityAuditQueue
            .add('audit', { model, entityId, operation: auditOp, userId, diffJson })
            .catch((err: unknown) => logger.warn({ err }, 'audit-extension: enqueue failed'));

          return result;
        },
      },
    },
  });
  // $extends returns a new typed object that is a strict superset of PrismaClient.
  // Cast back so the rest of the app keeps its existing PrismaClient type contract.
  return extended as unknown as PrismaClient;
}
