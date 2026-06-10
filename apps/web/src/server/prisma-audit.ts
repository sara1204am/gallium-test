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
]);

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

// biome-ignore lint/suspicious/noExplicitAny: args shape varies by operation
function buildDiff(operation: string, args: any): Record<string, unknown> | null {
  if (operation === 'create' || operation === 'upsert') return { data: args?.data ?? null };
  if (operation === 'update') return { data: args?.data ?? null, where: args?.where ?? null };
  if (operation === 'delete') return { where: args?.where ?? null };
  if (operation === 'updateMany') return { data: args?.data ?? null, where: args?.where ?? null, type: 'batch' };
  return null;
}

export function withAuditExtension(prismaClient: PrismaClient): PrismaClient {
  const extended = prismaClient.$extends({
    query: {
      $allModels: {
        // biome-ignore lint/suspicious/noExplicitAny: $allOperations callback types are generic
        async $allOperations({ model, operation, args, query }: any) {
          const result = await query(args);

          if (!WRITE_OPS.has(operation) || !AUDITED_MODELS.has(model ?? '')) {
            return result;
          }

          const userId = auditContext.getStore()?.userId ?? null;
          const entityId = extractEntityId(args, result) ?? 'batch';
          const auditOp = operation as 'create' | 'update' | 'delete';
          const diffJson = buildDiff(operation, args);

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
