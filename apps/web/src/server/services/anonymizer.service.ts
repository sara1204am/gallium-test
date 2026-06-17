import type { RequestContext } from '../http/context';
import { BadRequestError, ConflictError, ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { llm } from '../ai/client';
import { checkAiBudget } from './ai-budget.service';
import { checkAiUserRate } from '../auth/rate-limit';
import { anonymizerQueue } from '../queues/anonymizer.queue';
import {
  ANONYMIZER_FIELDS,
  fieldNamesFor,
  staticPiiFieldsFor,
  type AnonymizerEntityType,
  type AnonymizerFieldRule,
} from '@ga10/shared/types/anonymizer';
import { listPresets } from '../repositories/anonymizer-preset.repository';
import {
  listLogs,
  findActiveLog,
  createLog,
  setLogJobId,
  computeStats,
  searchEntities,
  getEntityRecord,
  listBulkCandidates,
  type AnonymizerLogRow,
  type EntitySearchRow,
  type BulkCandidateRow,
} from '../repositories/anonymizer.repository';

export interface AnonymizerFieldPreview {
  name: string;
  value: string;
  pii: boolean;
  aiPii: boolean;
}

export interface AnonymizerStatsDto {
  total: number;
  last30: number;
  topFields: { name: string; count: number }[];
  successRate: number;
}

function requireRead(ctx: RequestContext): void {
  const roles = ctx.user?.roles ?? [];
  if (!roles.includes('admin') && !roles.includes('super_admin')) throw new ForbiddenError();
}

function requireExecute(ctx: RequestContext): string {
  const roles = ctx.user?.roles ?? [];
  if (!roles.includes('super_admin') || !ctx.user) throw new ForbiddenError();
  return ctx.user.id;
}

const TRUNC = 30;
function intersectFields(entityType: AnonymizerEntityType, names: string[]): string[] {
  const valid = new Set(fieldNamesFor(entityType));
  return names.filter((n) => valid.has(n));
}

/** Drop field names that don't exist on the entity and normalise `kind: 'none'`. */
function sanitizeFieldRules(entityType: AnonymizerEntityType, rules: AnonymizerFieldRule[]): AnonymizerFieldRule[] {
  const valid = new Set(fieldNamesFor(entityType));
  const out: AnonymizerFieldRule[] = [];
  const seen = new Set<string>();
  for (const r of rules) {
    if (!valid.has(r.field)) continue;
    if (seen.has(r.field)) continue;
    seen.add(r.field);
    if (r.kind === 'none' || !r.presetId) {
      out.push({ field: r.field, kind: 'none' });
    } else {
      out.push({ field: r.field, kind: r.kind, presetId: r.presetId });
    }
  }
  return out;
}

async function collectCustomPresetNames(
  prisma: import('@prisma/client').PrismaClient,
  rules: AnonymizerFieldRule[],
): Promise<Record<string, string>> {
  const ids = Array.from(new Set(rules.filter((r) => r.kind === 'custom').map((r) => r.presetId!)));
  if (ids.length === 0) return {};
  const customs = await listPresets(prisma);
  const out: Record<string, string> = {};
  for (const c of customs) if (ids.includes(c.id)) out[c.id] = c.name;
  return out;
}

function previewValue(name: string, raw: unknown): string {
  if (name === 'password') return raw == null ? '' : '••••••••';
  if (raw == null) return '';
  let s: string;
  if (raw instanceof Date) s = raw.toISOString().slice(0, 10);
  else if (typeof raw === 'object') s = JSON.stringify(raw);
  else s = String(raw);
  return s.length > TRUNC ? `${s.slice(0, TRUNC)}…` : s;
}

// ─── Reads ──────────────────────────────────────────────────────────────────

export async function listLogsService(
  ctx: RequestContext,
  query: { status: 'all' | 'FAILED'; cursor?: string; limit: number; entityId?: string },
): Promise<{ items: AnonymizerLogRow[]; nextCursor: string | null }> {
  requireRead(ctx);
  const rows = await listLogs(ctx.prisma, {
    status: query.status,
    cursor: query.cursor,
    take: query.limit,
    entityId: query.entityId,
  });
  const hasMore = rows.length > query.limit;
  const items = hasMore ? rows.slice(0, query.limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1]!.id : null };
}

export async function statsService(ctx: RequestContext): Promise<AnonymizerStatsDto> {
  requireRead(ctx);
  const s = await computeStats(ctx.prisma);
  const denom = s.done + s.failed;
  const successRate = denom === 0 ? 100 : Math.round((s.done / denom) * 100);
  return { total: s.total, last30: s.last30, topFields: s.topFields, successRate };
}

export async function searchService(
  ctx: RequestContext,
  entityType: AnonymizerEntityType,
  q: string,
): Promise<EntitySearchRow[]> {
  requireRead(ctx);
  return searchEntities(ctx.prisma, entityType, q);
}

export async function listBulkCandidatesService(
  ctx: RequestContext,
  entityType: AnonymizerEntityType,
): Promise<BulkCandidateRow[]> {
  requireRead(ctx);
  return listBulkCandidates(ctx.prisma, entityType);
}

export async function fieldsService(
  ctx: RequestContext,
  entityType: AnonymizerEntityType,
  entityId: string,
): Promise<AnonymizerFieldPreview[]> {
  requireRead(ctx);
  const record = await getEntityRecord(ctx.prisma, entityType, entityId);
  const piiSet = new Set(staticPiiFieldsFor(entityType));
  return ANONYMIZER_FIELDS[entityType].map((f) => ({
    name: f.name,
    value: record ? previewValue(f.name, record[f.name]) : '',
    pii: piiSet.has(f.name),
    aiPii: false,
  }));
}

// ─── AI detection (field names only) ──────────────────────────────────────────

export async function detectAiService(
  ctx: RequestContext,
  entityType: AnonymizerEntityType,
  fieldNames: string[],
): Promise<{ aiFields: string[] }> {
  requireExecute(ctx);
  if (!(await enforce(ctx.user!.roles, 'ai:*', 'read'))) throw new ForbiddenError();
  await checkAiUserRate(ctx.user!.id);
  await checkAiBudget(ctx);

  const valid = intersectFields(entityType, fieldNames);
  const fallback = staticPiiFieldsFor(entityType).filter((f) => valid.includes(f));

  const startMs = Date.now();
  let status: 'ok' | 'error' = 'ok';
  let model = '';
  let usage: { inputTokens: number; outputTokens: number } | undefined;
  let aiFields = fallback;
  try {
    const result = await llm().complete({
      system:
        'You are a PII detection assistant. Given a JSON array of database field NAMES (no values), return JSON {"fields": string[]} listing only the names that typically hold personally identifiable information. Only return names from the input.',
      user: JSON.stringify({ entityType, fields: valid }),
      json: true,
    });
    model = result.model;
    usage = result.usage;
    const parsed = JSON.parse(result.text) as { fields?: unknown };
    if (Array.isArray(parsed.fields)) {
      const names = parsed.fields.filter((f): f is string => typeof f === 'string');
      aiFields = intersectFields(entityType, names);
    }
  } catch (err) {
    status = 'error';
    ctx.logger.warn({ err }, 'anonymizer: AI detection failed, using static map');
    aiFields = fallback;
  }

  // Fire-and-forget cost/usage log (only field names were sent — never values).
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: 'anonymizer.detect_pii',
        model: model || 'unknown',
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        durationMs: Date.now() - startMs,
        status,
      },
    })
    .catch((e: unknown) => ctx.logger.warn({ err: e }, 'anonymizer: ai_prompt_log write failed'));

  return { aiFields };
}

// ─── Enqueue (individual + bulk) ──────────────────────────────────────────────

export async function enqueueJobService(
  ctx: RequestContext,
  input: { entityType: AnonymizerEntityType; entityId: string; fieldRules: AnonymizerFieldRule[] },
): Promise<{ logId: string; jobId: string }> {
  const requestedBy = requireExecute(ctx);
  const fieldRules = sanitizeFieldRules(input.entityType, input.fieldRules);
  if (fieldRules.length === 0) throw new BadRequestError('no_valid_fields');

  const active = await findActiveLog(ctx.prisma, input.entityType, input.entityId);
  if (active) throw new ConflictError('duplicate_pending_job');

  const customNames = await collectCustomPresetNames(ctx.prisma, fieldRules);

  const log = await createLog(ctx.prisma, {
    entityType: input.entityType,
    entityId: input.entityId,
    requestedBy,
  });
  const job = await anonymizerQueue.add('anonymize', {
    logId: log.id,
    entityType: input.entityType,
    entityId: input.entityId,
    requestedBy,
    fieldRules,
    customPresetNames: customNames,
  });
  if (job.id) await setLogJobId(ctx.prisma, log.id, job.id);
  return { logId: log.id, jobId: job.id ?? '' };
}

export interface BulkResult {
  created: { entityId: string; logId: string; jobId: string }[];
  skipped: string[];
}

export async function enqueueBulkService(
  ctx: RequestContext,
  input: { entityType: AnonymizerEntityType; entityIds: string[]; fieldRules: AnonymizerFieldRule[] },
): Promise<BulkResult> {
  const requestedBy = requireExecute(ctx);
  const fieldRules = sanitizeFieldRules(input.entityType, input.fieldRules);
  if (fieldRules.length === 0) throw new BadRequestError('no_valid_fields');

  const customNames = await collectCustomPresetNames(ctx.prisma, fieldRules);

  const created: BulkResult['created'] = [];
  const skipped: string[] = [];
  // Process serially: one job per entity, each its own audit row (spec §2.5/§5.5).
  for (const entityId of input.entityIds) {
    const active = await findActiveLog(ctx.prisma, input.entityType, entityId);
    if (active) {
      skipped.push(entityId);
      continue;
    }
    const log = await createLog(ctx.prisma, { entityType: input.entityType, entityId, requestedBy });
    const job = await anonymizerQueue.add('anonymize', {
      logId: log.id,
      entityType: input.entityType,
      entityId,
      requestedBy,
      fieldRules,
      customPresetNames: customNames,
    });
    if (job.id) await setLogJobId(ctx.prisma, log.id, job.id);
    created.push({ entityId, logId: log.id, jobId: job.id ?? '' });
  }
  return { created, skipped };
}
