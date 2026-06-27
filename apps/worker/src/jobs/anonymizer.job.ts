import { Worker } from 'bullmq';
import type { Prisma } from '@prisma/client';
import { faker } from '@faker-js/faker';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import {
  ANONYMIZER_DEFAULT_BY_TYPE,
  ANONYMIZER_FIELDS,
  ANONYMIZER_SYSTEM_PRESETS,
  isAnonymizerEntityType,
  type AnonymizerEntityType,
  type AnonymizerFieldDef,
  type AnonymizerFieldRule,
  isAnonymizerSystemPresetId,
} from '@ga10/shared/types/anonymizer';
import { resolveFakerValue, coerceFakerValue } from '@ga10/shared/anonymizer-faker';

export interface AnonymizerJobData {
  logId: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
  /** Per-field rule assignment (spec §6). Empty/absent → fall back to the
   *  static PII map with the default per-data-type redaction. */
  fieldRules?: AnonymizerFieldRule[];
  /** Display names of customs the user picked, keyed by preset id. Preserved
   *  in the audit log even if the preset was deleted between enqueue and
   *  execution (spec §7). */
  customPresetNames?: Record<string, string>;
}

const QUEUE = 'anonymizer';

async function fetchRecord(
  entityType: AnonymizerEntityType,
  entityId: string,
): Promise<Record<string, unknown> | null> {
  if (entityType === 'beneficiary') {
    return prisma.beneficiary.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
  }
  if (entityType === 'user') {
    return prisma.user.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
  }
  return prisma.office.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
}

interface ResolutionInput {
  entityType: AnonymizerEntityType;
  fieldRules: AnonymizerFieldRule[];
  customPresetNames: Record<string, string>;
}

interface ResolvedField {
  def: AnonymizerFieldDef;
  /** Final value to write. */
  value: string | number | boolean | Date | null;
  /** What actually happened (for audit + logs). */
  source: 'system' | 'custom' | 'default';
  /** Human label of the preset that was applied (or attempted). */
  presetLabel: string | null;
}

/** Pure resolver — no I/O. Loads customs by id and looks up systems; everything
 *  else falls back to the per-data-type default. */
function resolveFields(input: ResolutionInput, customsById: Map<string, { rule: string; name: string }>): ResolvedField[] {
  const defs = new Map(ANONYMIZER_FIELDS[input.entityType].map((f) => [f.name, f]));
  const out: ResolvedField[] = [];
  for (const fr of input.fieldRules) {
    const def = defs.get(fr.field);
    if (!def) continue;

    if (fr.kind === 'none' || !fr.presetId) {
      out.push({ def, value: ANONYMIZER_DEFAULT_BY_TYPE[def.dataType], source: 'default', presetLabel: null });
      continue;
    }

    if (fr.kind === 'system') {
      if (!isAnonymizerSystemPresetId(fr.presetId)) {
        logger.warn({ field: def.name, presetId: fr.presetId }, 'anonymizer: unknown system preset, defaulting');
        out.push({ def, value: ANONYMIZER_DEFAULT_BY_TYPE[def.dataType], source: 'default', presetLabel: null });
        continue;
      }
      const sp = ANONYMIZER_SYSTEM_PRESETS.find((p) => p.id === fr.presetId)!;
      const raw = resolveFakerValue(sp.rule, faker as unknown as { [s: string]: unknown });
      if (raw === undefined) {
        out.push({ def, value: ANONYMIZER_DEFAULT_BY_TYPE[def.dataType], source: 'default', presetLabel: sp.id });
        continue;
      }
      out.push({
        def,
        value: coerceFakerValue(raw, sp.outputType),
        source: 'system',
        presetLabel: sp.id,
      });
      continue;
    }

    // kind === 'custom'
    const custom = customsById.get(fr.presetId);
    if (!custom) {
      const attemptedName = input.customPresetNames[fr.presetId] ?? fr.presetId;
      logger.warn({ field: def.name, presetId: fr.presetId }, 'anonymizer: custom preset missing, defaulting');
      out.push({
        def,
        value: ANONYMIZER_DEFAULT_BY_TYPE[def.dataType],
        source: 'default',
        presetLabel: `[deleted:${attemptedName}]`,
      });
      continue;
    }
    const raw = resolveFakerValue(custom.rule, faker as unknown as { [s: string]: unknown });
    if (raw === undefined) {
      out.push({ def, value: ANONYMIZER_DEFAULT_BY_TYPE[def.dataType], source: 'default', presetLabel: custom.name });
      continue;
    }
    out.push({
      def,
      value: coerceFakerValue(raw, def.dataType),
      source: 'custom',
      presetLabel: custom.name,
    });
  }
  return out;
}

async function applyResolution(
  entityType: AnonymizerEntityType,
  entityId: string,
  resolved: ResolvedField[],
): Promise<{ update: Record<string, unknown>; redacted: string[] }> {
  const update: Record<string, unknown> = {};
  const redacted: string[] = [];
  for (const r of resolved) {
    // Respect the column's nullability: for `redact: 'null'` columns, never
    // write a literal — fall back to null even if a preset produced a value.
    if (r.def.redact === 'null') {
      update[r.def.name] = null;
    } else {
      update[r.def.name] = r.value;
    }
    redacted.push(r.def.name);
  }
  update.updatedAt = Date.now();
  if (entityType === 'beneficiary') {
    await prisma.beneficiary.update({ where: { id: entityId }, data: update as Prisma.beneficiaryUncheckedUpdateInput });
  } else if (entityType === 'user') {
    await prisma.user.update({ where: { id: entityId }, data: update as Prisma.userUncheckedUpdateInput });
  } else {
    await prisma.office.update({ where: { id: entityId }, data: update as Prisma.officeUncheckedUpdateInput });
  }
  return { update, redacted };
}

export const anonymizerWorker = new Worker<AnonymizerJobData>(
  QUEUE,
  async (job) => {
    const { logId, entityType, entityId, requestedBy } = job.data;
    const channel = `user:${requestedBy}`;

    const emitProgress = async (progress: number): Promise<void> => {
      await job.updateProgress(progress);
      hub.emit(channel, 'job:progress', { jobId: job.id, queue: QUEUE, progress });
    };
    const setStatus = (status: string): Promise<unknown> =>
      prisma.anonymizer_log.update({ where: { id: logId }, data: { status } });

    const fail = async (error: string): Promise<never> => {
      await prisma.anonymizer_log.update({
        where: { id: logId },
        data: { status: 'FAILED', error, completedAt: new Date() },
      });
      hub.emit(channel, 'job:failed', { jobId: job.id, queue: QUEUE, error });
      throw new Error(`${error}: ${entityType}:${entityId}`);
    };

    await emitProgress(10);

    if (!isAnonymizerEntityType(entityType)) return fail('unsupported_entity_type');
    const record = await fetchRecord(entityType, entityId);
    if (!record) return fail('entity_not_found');

    await setStatus('DETECTING');
    await emitProgress(35);

    // Build the rule list. Caller-supplied fieldRules always win; otherwise
    // fall back to "default redaction on every static-PII field".
    const fieldRules: AnonymizerFieldRule[] =
      job.data.fieldRules && job.data.fieldRules.length > 0
        ? job.data.fieldRules
        : ANONYMIZER_FIELDS[entityType]
            .filter((f) => f.pii)
            .map((f) => ({ field: f.name, kind: 'none' as const }));

    if (fieldRules.length === 0) return fail('no_fields_selected');

    // Resolve customs in a single query (no N+1).
    const customIds = Array.from(new Set(fieldRules.filter((r) => r.kind === 'custom').map((r) => r.presetId!)));
    const customsById = new Map<string, { rule: string; name: string }>();
    if (customIds.length > 0) {
      const rows = await prisma.anonymizer_preset.findMany({ where: { id: { in: customIds } } });
      for (const r of rows) customsById.set(r.id, { rule: r.rule, name: r.name });
    }

    const resolved = resolveFields(
      { entityType, fieldRules, customPresetNames: job.data.customPresetNames ?? {} },
      customsById,
    );

    await setStatus('REDACTING');
    await emitProgress(70);

    const { redacted } = await applyResolution(entityType, entityId, resolved);

    await prisma.anonymizer_log.update({
      where: { id: logId },
      data: { status: 'DONE', fieldsRedacted: redacted, completedAt: new Date() },
    });
    await emitProgress(100);

    hub.emit(channel, 'job:done', {
      jobId: job.id,
      queue: QUEUE,
      result: { logId, entityId, fieldsRedacted: redacted },
    });

    logger.info(
      {
        jobId: job.id,
        entityType,
        entityId,
        redactedFields: redacted,
        sources: resolved.map((r) => ({ field: r.def.name, source: r.source, preset: r.presetLabel })),
      },
      'anonymizer: done',
    );
  },
  { connection: redis, concurrency: 1 },
);

anonymizerWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'anonymizer job failed');
});
