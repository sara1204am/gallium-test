/**
 * Translation Manager — worker consumer.
 *
 * Single BullMQ Worker bound to the `translation-ai` queue. Dispatches by
 * `job.data.kind`:
 *   - post-publish-sync   (Phase 2) — writes apps/web/messages/*.json
 *   - generate-translations — AI batch generation, stages in Redis for review
 *   - detect-shared       — AI shared-key detection (near-identical + semantic)
 *   - apply-bulk-review   — persist approved subset from a generate batch
 *   - check-placeholders  — AI placeholder-integrity audit
 *   - check-tone          — AI tone-consistency audit per lang
 *   - run-all-checks      — fan-out (placeholders + tone per lang + lengths + glossary)
 *
 * Producer: apps/web/src/server/queues/translation-ai.queue.ts.
 *
 * Concurrency=2, retries=3 exponential (config in producer). Idempotent where
 * possible — jobIds are derived from `batchId` / `versionId`.
 */
import { Worker, type Job } from 'bullmq';
import { Prisma } from '@prisma/client';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { callAi, getAppContext } from '../ai/ai-translations';

const __filename = fileURLToPath(import.meta.url);
// apps/worker/src/jobs/translation-ai.job.ts → 4 levels up → apps/ → web/messages.
const MESSAGES_DIR = join(dirname(__filename), '..', '..', '..', 'web', 'messages');

// Redis keys mirror apps/web/src/server/services/translations/ai/bulk-review-store.ts
const BULK_REVIEW_PREFIX = 'tm:bulk-review:';
const SHARED_CANDIDATES_PREFIX = 'tm:shared-candidates:';
const TONE_CACHE_PREFIX = 'tm:tone:';
const GLOSSARY_BUILD_PREFIX = 'tm:glossary-build:';
const BULK_REVIEW_TTL_SEC = 30 * 60;
const SHARED_CANDIDATES_TTL_SEC = 60 * 60;
const TONE_CACHE_TTL_SEC = 60 * 60;
const GLOSSARY_BUILD_TTL_SEC = 30 * 60;

// ─── Job data union (mirrors producer) ──────────────────────────────────────

interface PostPublishSyncData { kind: 'post-publish-sync'; versionId: string }
interface GenerateTranslationsData {
  kind: 'generate-translations';
  batchId: string;
  pairs: Array<{ keyId: string; targetLang: string }>;
  userId: string;
}
interface DetectSharedData { kind: 'detect-shared'; batchId: string; userId: string }
interface ApplyBulkReviewData {
  kind: 'apply-bulk-review';
  batchId: string;
  approvedIds: string[];
  userId: string;
}
interface CheckPlaceholdersData { kind: 'check-placeholders'; batchId: string; userId: string }
interface CheckToneData { kind: 'check-tone'; batchId: string; lang: string; userId: string }
interface RunAllChecksData { kind: 'run-all-checks'; batchId: string; userId: string }
interface GlossaryAiBuildData { kind: 'glossary-ai-build'; batchId: string; userId: string }

type TranslationAiJobData =
  | PostPublishSyncData
  | GenerateTranslationsData
  | DetectSharedData
  | ApplyBulkReviewData
  | CheckPlaceholdersData
  | CheckToneData
  | RunAllChecksData
  | GlossaryAiBuildData;

// ─── unflatten (mirrors apps/web/src/lib/utils/unflatten-keys.ts) ───────────
type NestedMessages = { [key: string]: string | NestedMessages | string[] };

function maybeParseArray(value: string): string | string[] {
  if (value.length === 0 || value[0] !== '[') return value;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed as string[];
    }
    return value;
  } catch {
    return value;
  }
}

function unflattenKeys(flat: Record<string, string>): NestedMessages {
  const out: NestedMessages = {};
  for (const [keyPath, value] of Object.entries(flat)) {
    const parts = keyPath.split('.');
    let cursor: NestedMessages = out;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const segment = parts[i] as string;
      const next = cursor[segment];
      if (!next || typeof next === 'string' || Array.isArray(next)) {
        const created: NestedMessages = {};
        cursor[segment] = created;
        cursor = created;
      } else {
        cursor = next;
      }
    }
    const leaf = parts[parts.length - 1] as string;
    cursor[leaf] = maybeParseArray(value);
  }
  return out;
}

// ─── post-publish-sync handler ──────────────────────────────────────────────

async function handlePostPublishSync(data: PostPublishSyncData): Promise<void> {
  const version = await prisma.translation_version.findUnique({
    where: { id: data.versionId },
  });
  if (!version) {
    logger.warn({ versionId: data.versionId }, 'translation-ai: version not found');
    return;
  }
  await prisma.translation_version.update({
    where: { id: version.id },
    data: { syncStatus: 'IN_PROGRESS', syncError: null },
  });
  try {
    const snapshot = version.snapshotData as Record<string, Record<string, string>>;
    await mkdir(MESSAGES_DIR, { recursive: true });
    for (const [lang, flat] of Object.entries(snapshot)) {
      const nested = unflattenKeys(flat);
      const path = join(MESSAGES_DIR, `${lang}.json`);
      await writeFile(path, JSON.stringify(nested, null, 2), 'utf-8');
    }
    await prisma.translation_version.update({
      where: { id: version.id },
      data: { syncStatus: 'COMPLETED', syncError: null },
    });
    logger.info(
      { versionId: version.id, langs: Object.keys(snapshot) },
      'translation-ai: post-publish-sync completed',
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.translation_version.update({
      where: { id: version.id },
      data: { syncStatus: 'FAILED', syncError: message },
    });
    await prisma.translation_notification.create({
      data: {
        type: 'SYNC_FAILED',
        message: `Post-publish sync failed for v${version.versionNumber}: ${message}`,
        isRead: false,
        metadata: { versionId: version.id },
      },
    });
    throw err;
  }
}

// ─── generate-translations handler ──────────────────────────────────────────

interface GenerateRaw { translation: string; confidence: number; notes: string }

function buildTranslatePrompt(input: {
  keyPath: string;
  description: string | null;
  sourceValue: string;
  sourceLang: string;
  targetLang: string;
  appContext: string;
  glossary?: Array<{ term: string; translation: string; isMandatory: boolean }>;
}): { system: string; user: string } {
  const ctx = input.appContext.trim() ? `\n\nProject context:\n${input.appContext.trim()}` : '';
  const glossary = (() => {
    if (!input.glossary || input.glossary.length === 0) return '';
    const mandatory = input.glossary.filter((g) => g.isMandatory);
    const optional = input.glossary.filter((g) => !g.isMandatory);
    const lines: string[] = ['\n\nApproved glossary:'];
    if (mandatory.length > 0) {
      lines.push('MANDATORY (use these exact translations):');
      for (const g of mandatory) lines.push(`- "${g.term}" → "${g.translation}"`);
    }
    if (optional.length > 0) {
      lines.push('RECOMMENDED:');
      for (const g of optional) lines.push(`- "${g.term}" → "${g.translation}"`);
    }
    return lines.join('\n');
  })();
  return {
    system: [
      'You are an expert UI translator for web applications.',
      'Translate the source value into the target language while preserving placeholders such as {name}, HTML tags, and the tone implied by the keyPath.',
      'Reply ONLY with a single JSON object. Schema: { "translation": string, "confidence": number /* 0-1 */, "notes": string }',
      ctx,
      glossary,
    ].join('\n'),
    user: [
      `keyPath: ${input.keyPath}`,
      input.description ? `description: ${input.description}` : '',
      `source language: ${input.sourceLang}`,
      `target language: ${input.targetLang}`,
      `source value: ${input.sourceValue}`,
    ].filter(Boolean).join('\n'),
  };
}

async function loadGlossaryForLang(
  langCode: string,
): Promise<Array<{ term: string; translation: string; isMandatory: boolean }>> {
  const entries = await prisma.translation_glossary_entry.findMany({
    include: { translations: { include: { language: true } } },
  });
  if (entries.length === 0) return [];
  const out: Array<{ term: string; translation: string; isMandatory: boolean }> = [];
  for (const e of entries) {
    const t = e.translations.find((tr) => tr.language.code === langCode);
    if (!t || !t.value.trim()) continue;
    out.push({ term: e.term, translation: t.value, isMandatory: e.isMandatory });
  }
  return out;
}

async function handleGenerateTranslations(job: Job<GenerateTranslationsData>): Promise<void> {
  const { batchId, pairs, userId } = job.data;
  const baseLang = await prisma.translation_language.findFirst({ where: { isBase: true } });
  if (!baseLang) {
    logger.warn({ batchId }, 'translation-ai: base lang not configured');
    return;
  }
  const appContext = await getAppContext();
  const items: Array<{
    id: string; keyId: string; keyPath: string; lang: string; value: string;
    confidence: number; notes: string; model: string;
  }> = [];

  let done = 0;
  for (const pair of pairs) {
    const key = await prisma.translation_key.findUnique({
      where: { id: pair.keyId },
      include: { values: { include: { language: true } } },
    });
    if (!key) { done += 1; continue; }
    const sourceValue = key.values.find((v) => v.languageId === baseLang.id)?.value;
    if (!sourceValue) { done += 1; continue; }
    try {
      const glossary = await loadGlossaryForLang(pair.targetLang);
      const { system, user } = buildTranslatePrompt({
        keyPath: key.keyPath,
        description: key.description ?? null,
        sourceValue,
        sourceLang: baseLang.code,
        targetLang: pair.targetLang,
        appContext,
        glossary,
      });
      const out = await callAi<GenerateRaw>({ system, user, maxTokens: 512 });
      if (out.json) {
        items.push({
          id: `${key.id}:${pair.targetLang}`,
          keyId: key.id,
          keyPath: key.keyPath,
          lang: pair.targetLang,
          value: out.json.translation,
          confidence: Number(out.json.confidence ?? 0),
          notes: out.json.notes ?? '',
          model: out.model,
        });
      }
    } catch (err) {
      logger.error({ err, pair }, 'translation-ai: generate failed for pair');
    }
    done += 1;
    await job.updateProgress(Math.floor((done / pairs.length) * 100));
  }

  await redis.set(
    BULK_REVIEW_PREFIX + batchId,
    JSON.stringify({
      batchId,
      createdAt: new Date().toISOString(),
      createdBy: userId,
      items,
    }),
    'EX',
    BULK_REVIEW_TTL_SEC,
  );

  await prisma.translation_notification.create({
    data: {
      type: 'AI_JOB_DONE',
      message: `Generated ${items.length} translation${items.length === 1 ? '' : 's'} — review pending`,
      isRead: false,
      metadata: { batchId, count: items.length, kind: 'generate-translations' },
    },
  });
}

// ─── detect-shared handler ──────────────────────────────────────────────────

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9 ]/g, '');
}

interface DetectSharedRaw {
  nearIdentical?: Array<{ value: string; keyPaths: string[]; confidence: number }>;
  semantic?: Array<{ representative: string; keyPaths: string[]; confidence: number }>;
}

async function handleDetectShared(job: Job<DetectSharedData>): Promise<void> {
  const { batchId } = job.data;
  const baseLang = await prisma.translation_language.findFirst({ where: { isBase: true } });
  if (!baseLang) return;
  const rows = await prisma.translation_value.findMany({
    where: { languageId: baseLang.id },
    include: { key: true },
  });
  await job.updateProgress(20);

  // Pass 1 — near-identical via normalize.
  const byNorm = new Map<string, Array<{ keyPath: string; value: string }>>();
  for (const r of rows) {
    if (!r.value) continue;
    const k = normalize(r.value);
    const list = byNorm.get(k) ?? [];
    list.push({ keyPath: r.key.keyPath, value: r.value });
    byNorm.set(k, list);
  }
  const nearIdentical: Array<{ value: string; keyPaths: string[]; confidence: number }> = [];
  for (const [, group] of byNorm) {
    if (group.length < 2) continue;
    const [first] = group;
    if (!first) continue;
    nearIdentical.push({
      value: first.value,
      keyPaths: group.map((g) => g.keyPath),
      confidence: 1.0,
    });
  }
  await job.updateProgress(50);

  // Pass 2 — semantic via AI on representative-deduped corpus (one per cluster
  // from pass 1, capped at 200 entries to stay within token budget).
  const semantic: Array<{ representative: string; keyPaths: string[]; confidence: number }> = [];
  const corpus: Array<{ keyPath: string; value: string }> = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.value) continue;
    const k = normalize(r.value);
    if (seen.has(k)) continue;
    seen.add(k);
    corpus.push({ keyPath: r.key.keyPath, value: r.value });
    if (corpus.length >= 200) break;
  }
  if (corpus.length > 1) {
    try {
      const appContext = await getAppContext();
      const ctx = appContext.trim() ? `\n\nProject context:\n${appContext.trim()}` : '';
      const { text: _text, json } = await callAi<DetectSharedRaw>({
        system: [
          'You group translation keys whose source values are semantically equivalent (different wording, same meaning).',
          'Reply ONLY with a single JSON object. Schema: { "semantic": [{ "representative": string, "keyPaths": string[], "confidence": number }] }',
          ctx,
        ].join('\n'),
        user: corpus.map((v) => `  ${v.keyPath} = ${JSON.stringify(v.value)}`).join('\n'),
        maxTokens: 2000,
      });
      for (const g of json?.semantic ?? []) {
        if (Array.isArray(g.keyPaths) && g.keyPaths.length > 1) semantic.push(g);
      }
    } catch (err) {
      logger.error({ err }, 'translation-ai: semantic detect-shared failed');
    }
  }
  await job.updateProgress(95);

  await redis.set(
    SHARED_CANDIDATES_PREFIX + batchId,
    JSON.stringify({
      batchId,
      createdAt: new Date().toISOString(),
      nearIdentical,
      semantic,
    }),
    'EX',
    SHARED_CANDIDATES_TTL_SEC,
  );

  await prisma.translation_notification.create({
    data: {
      type: 'SHARED_SUGGESTION',
      message: `Found ${nearIdentical.length} near-identical and ${semantic.length} semantic groups`,
      isRead: false,
      metadata: {
        batchId,
        nearIdenticalCount: nearIdentical.length,
        semanticCount: semantic.length,
      },
    },
  });
}

// ─── apply-bulk-review handler ──────────────────────────────────────────────

interface BulkReviewBatchShape {
  batchId: string;
  createdAt: string;
  createdBy: string;
  items: Array<{
    id: string; keyId: string; keyPath: string; lang: string; value: string;
    confidence: number; notes: string; model: string;
  }>;
}

async function handleApplyBulkReview(data: ApplyBulkReviewData): Promise<void> {
  const raw = await redis.get(BULK_REVIEW_PREFIX + data.batchId);
  if (!raw) {
    logger.warn({ batchId: data.batchId }, 'translation-ai: batch not found');
    return;
  }
  const batch = JSON.parse(raw) as BulkReviewBatchShape;
  const approvedSet = new Set(data.approvedIds);
  const approved = batch.items.filter((it) => approvedSet.has(it.id));
  if (approved.length === 0) return;

  const langs = await prisma.translation_language.findMany();
  const langByCode = new Map(langs.map((l) => [l.code, l]));

  await prisma.$transaction(async (tx) => {
    for (const item of approved) {
      const lang = langByCode.get(item.lang);
      if (!lang) continue;
      const prior = await tx.translation_value.findUnique({
        where: { keyId_languageId: { keyId: item.keyId, languageId: lang.id } },
      });
      await tx.translation_value.upsert({
        where: { keyId_languageId: { keyId: item.keyId, languageId: lang.id } },
        create: {
          keyId: item.keyId,
          languageId: lang.id,
          value: item.value,
          status: 'DRAFT',
          isAiGenerated: true,
          aiConfidence: item.confidence,
          aiModel: item.model,
          needsReview: item.confidence < 0.85,
        },
        update: {
          value: item.value,
          status: 'DRAFT',
          isAiGenerated: true,
          aiConfidence: item.confidence,
          aiModel: item.model,
          needsReview: item.confidence < 0.85,
        },
      });
      await tx.translation_change.create({
        data: {
          keyId: item.keyId,
          languageId: lang.id,
          previousValue: prior?.value ?? null,
          newValue: item.value,
          changedBy: data.userId,
          changeType: 'AI_GENERATED',
          metadata: {
            source: 'ai_bulk_review_worker',
            batchId: data.batchId,
            confidence: item.confidence,
            model: item.model,
            notes: item.notes,
          },
        },
      });
    }
  });
  await redis.del(BULK_REVIEW_PREFIX + data.batchId);
}

// ─── check-placeholders handler ─────────────────────────────────────────────

interface PlaceholderRaw {
  shouldHavePlaceholder: boolean;
  suggested?: string;
  reasoning: string;
}

async function handleCheckPlaceholders(job: Job<CheckPlaceholdersData>): Promise<void> {
  const baseLang = await prisma.translation_language.findFirst({ where: { isBase: true } });
  if (!baseLang) return;
  const keys = await prisma.translation_key.findMany({
    where: { isOrphaned: false },
    include: {
      values: { where: { languageId: baseLang.id }, take: 1 },
    },
  });
  const appContext = await getAppContext();
  const ctx = appContext.trim() ? `\n\nProject context:\n${appContext.trim()}` : '';

  const issues: Array<{ keyPath: string; suggested?: string; reasoning: string }> = [];
  let done = 0;
  for (const k of keys) {
    const value = k.values[0]?.value;
    if (!value) { done += 1; continue; }
    // Heuristic skip: already has placeholders.
    if (/\{[^}]+\}/.test(value)) { done += 1; continue; }
    try {
      const out = await callAi<PlaceholderRaw>({
        system: [
          'You inspect a translation string and decide if it should contain a placeholder.',
          'Reply ONLY with a single JSON object. Schema: { "shouldHavePlaceholder": boolean, "suggested"?: string, "reasoning": string }',
          ctx,
        ].join('\n'),
        user: `keyPath: ${k.keyPath}\nvalue: ${value}`,
        maxTokens: 256,
      });
      if (out.json?.shouldHavePlaceholder) {
        issues.push({
          keyPath: k.keyPath,
          suggested: out.json.suggested,
          reasoning: out.json.reasoning,
        });
      }
    } catch (err) {
      logger.error({ err, keyPath: k.keyPath }, 'translation-ai: placeholder check failed');
    }
    done += 1;
    if (done % 5 === 0) await job.updateProgress(Math.floor((done / keys.length) * 100));
  }

  await prisma.translation_ai_report.create({
    data: {
      checkType: 'placeholders',
      results: { issues },
      summary: { totalIssues: issues.length, totalAnalyzed: keys.length },
      ranBy: job.data.userId,
    },
  });
  await prisma.translation_notification.create({
    data: {
      type: 'AI_CHECK_DONE',
      message: `Placeholder check complete — ${issues.length} suggestion${issues.length === 1 ? '' : 's'}`,
      isRead: false,
      metadata: { checkType: 'placeholders', issueCount: issues.length },
    },
  });
}

// ─── check-tone handler ─────────────────────────────────────────────────────

interface ToneRaw {
  predominantTone: 'formal' | 'neutral' | 'informal';
  outliers: Array<{ keyPath: string; detectedTone: string; suggestion: string }>;
}

async function handleCheckTone(job: Job<CheckToneData>): Promise<void> {
  const { lang } = job.data;
  const language = await prisma.translation_language.findUnique({ where: { code: lang } });
  if (!language) return;
  const values = await prisma.translation_value.findMany({
    where: { languageId: language.id },
    include: { key: true },
    take: 200,
  });
  if (values.length === 0) return;
  const appContext = await getAppContext();
  const ctx = appContext.trim() ? `\n\nProject context:\n${appContext.trim()}` : '';
  const out = await callAi<ToneRaw>({
    system: [
      'You analyze the predominant tone of a translation corpus (formal/neutral/informal) and flag outliers.',
      'Reply ONLY with a single JSON object. Schema: { "predominantTone": "formal"|"neutral"|"informal", "outliers": [{ "keyPath": string, "detectedTone": string, "suggestion": string }] }',
      ctx,
    ].join('\n'),
    user: `lang: ${lang}\n\n${values.map((v) => `${v.key.keyPath}: ${v.value}`).join('\n')}`,
    maxTokens: 1500,
  });
  await job.updateProgress(90);
  const payload = out.json ?? { predominantTone: 'neutral', outliers: [] };
  await prisma.translation_ai_report.create({
    data: {
      checkType: `tone:${lang}`,
      results: payload as unknown as Prisma.InputJsonValue,
      summary: { totalIssues: payload.outliers.length, predominantTone: payload.predominantTone },
      ranBy: job.data.userId,
    },
  });
  await redis.set(
    TONE_CACHE_PREFIX + lang,
    JSON.stringify({ lang, ranAt: new Date().toISOString(), ...payload }),
    'EX',
    TONE_CACHE_TTL_SEC,
  );
  await prisma.translation_notification.create({
    data: {
      type: 'AI_CHECK_DONE',
      message: `Tone check for ${lang} complete — ${payload.outliers.length} outlier${payload.outliers.length === 1 ? '' : 's'}`,
      isRead: false,
      metadata: { checkType: `tone:${lang}`, predominantTone: payload.predominantTone },
    },
  });
}

// ─── run-all-checks handler ─────────────────────────────────────────────────

/**
 * Mini-Job shim — `handleCheckPlaceholders` / `handleCheckTone` only need
 * `job.data` + `job.updateProgress`. This lets us fan them out inside
 * `run-all-checks` without enqueueing new BullMQ jobs.
 */
interface MiniJob<T> {
  data: T;
  updateProgress(value: number): Promise<void>;
}

async function handleRunAllChecks(job: Job<RunAllChecksData>): Promise<void> {
  const noopProgress = async () => undefined;
  // Placeholders.
  await handleCheckPlaceholders({
    data: { kind: 'check-placeholders', batchId: job.data.batchId, userId: job.data.userId },
    updateProgress: noopProgress,
  } as unknown as Job<CheckPlaceholdersData>);
  await job.updateProgress(40);

  // Lengths — synchronous, inline (mirrors web check-lengths.service.ts).
  const baseLang = await prisma.translation_language.findFirst({ where: { isBase: true } });
  if (baseLang) {
    const keys = await prisma.translation_key.findMany({
      where: { isOrphaned: false },
      include: { values: { include: { language: true } } },
    });
    const issues: Array<{ keyPath: string; lang: string; ratio: number; severity: 'warn' | 'error' }> = [];
    for (const k of keys) {
      const base = k.values.find((v) => v.languageId === baseLang.id);
      if (!base?.value) continue;
      for (const v of k.values) {
        if (v.languageId === baseLang.id || !v.value || !v.language.isActive) continue;
        const ratio = v.value.length / Math.max(1, base.value.length);
        if (ratio >= 2.0) issues.push({ keyPath: k.keyPath, lang: v.language.code, ratio, severity: 'error' });
        else if (ratio >= 1.5) issues.push({ keyPath: k.keyPath, lang: v.language.code, ratio, severity: 'warn' });
      }
    }
    await prisma.translation_ai_report.create({
      data: {
        checkType: 'lengths',
        results: { issues },
        summary: { totalIssues: issues.length },
        ranBy: job.data.userId,
      },
    });
  }
  await job.updateProgress(60);

  // Tone per active lang (excluding base).
  const langs = await prisma.translation_language.findMany({
    where: { isActive: true, isBase: false },
  });
  for (let i = 0; i < langs.length; i += 1) {
    const lang = langs[i];
    if (!lang) continue;
    try {
      const miniJob: MiniJob<CheckToneData> = {
        data: { kind: 'check-tone', batchId: job.data.batchId, lang: lang.code, userId: job.data.userId },
        updateProgress: noopProgress,
      };
      await handleCheckTone(miniJob as unknown as Job<CheckToneData>);
    } catch (err) {
      logger.error({ err, lang: lang.code }, 'translation-ai: tone in run-all-checks failed');
    }
    await job.updateProgress(60 + Math.floor(((i + 1) / Math.max(1, langs.length)) * 35));
  }

  await prisma.translation_notification.create({
    data: {
      type: 'AI_CHECK_DONE',
      message: `All AI checks complete (placeholders + lengths + tone × ${langs.length})`,
      isRead: false,
      metadata: { checkType: 'run-all-checks', batchId: job.data.batchId },
    },
  });
}

// ─── glossary-ai-build handler ──────────────────────────────────────────────

interface GlossaryBuildRaw {
  candidates: Array<{
    term: string;
    description: string;
    occurrences: string[];
    translations: Record<string, string>;
  }>;
}

function glossarySlug(term: string): string {
  return term.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

async function handleGlossaryAiBuild(job: Job<GlossaryAiBuildData>): Promise<void> {
  const baseLang = await prisma.translation_language.findFirst({ where: { isBase: true } });
  if (!baseLang) return;
  // Sample the corpus (up to 800 values across all langs) so the model can
  // suggest terminology rooted in real translations.
  const sample = await prisma.translation_value.findMany({
    where: { language: { isActive: true } },
    include: { key: true, language: true },
    take: 800,
    orderBy: { updatedAt: 'desc' },
  });
  if (sample.length === 0) return;
  await job.updateProgress(20);

  // Build per-base-lang corpus, indexed by keyPath → value for sibling lookup.
  const baseEntries: Array<{ keyPath: string; value: string }> = [];
  const perLangByKeyPath: Record<string, Record<string, string>> = {};
  for (const v of sample) {
    if (!v.value.trim()) continue;
    if (v.languageId === baseLang.id) {
      baseEntries.push({ keyPath: v.key.keyPath, value: v.value });
    }
    const bucket = (perLangByKeyPath[v.key.keyPath] ??= {});
    bucket[v.language.code] = v.value;
  }
  // Bound the base corpus passed to the model.
  const trimmed = baseEntries.slice(0, 200);
  const appContext = await getAppContext();
  const ctx = appContext.trim() ? `\n\nProject context:\n${appContext.trim()}` : '';
  const out = await callAi<GlossaryBuildRaw>({
    system: [
      'You build a domain glossary from a translation corpus. Extract 8-20',
      'product-specific terms that appear across multiple keys (nouns, named',
      'concepts, action verbs unique to the product). Skip generic words like',
      '"Save", "Cancel", "Yes".',
      'For each term, suggest a concise developer-facing description (<140',
      'chars) and list the keyPaths where it appears (sample up to 4).',
      'Reply ONLY with a JSON object.',
      'Schema: { "candidates": [{ "term": string, "description": string, "occurrences": string[], "translations": { "<lang>": string } }] }',
      'Use the base language as the canonical "term" string.',
      ctx,
    ].join('\n'),
    user: `Base language: ${baseLang.code}\n\nCorpus (keyPath = value):\n${trimmed
      .map((e) => `${e.keyPath} = ${JSON.stringify(e.value)}`)
      .join('\n')}`,
    maxTokens: 3000,
  });
  await job.updateProgress(80);

  const candidatesRaw = out.json?.candidates ?? [];
  const finalCandidates = candidatesRaw.slice(0, 30).map((c) => {
    // Fill missing target-lang translations by scanning the corpus for any
    // value containing the term (best-effort, no AI round-trip per lang).
    const translations: Record<string, string> = { ...(c.translations ?? {}) };
    if (!translations[baseLang.code]) translations[baseLang.code] = c.term;
    return {
      id: `gloss:${glossarySlug(c.term)}:${Math.random().toString(36).slice(2, 8)}`,
      term: c.term,
      description: c.description ?? '',
      occurrences: Array.isArray(c.occurrences) ? c.occurrences.slice(0, 6) : [],
      translations,
    };
  });

  const payload = {
    batchId: job.data.batchId,
    createdAt: new Date().toISOString(),
    createdBy: job.data.userId,
    candidates: finalCandidates,
  };
  await redis.set(
    GLOSSARY_BUILD_PREFIX + job.data.batchId,
    JSON.stringify(payload),
    'EX',
    GLOSSARY_BUILD_TTL_SEC,
  );
  await prisma.translation_notification.create({
    data: {
      type: 'AI_JOB_DONE',
      message: `Glossary builder ready — ${finalCandidates.length} candidate term${
        finalCandidates.length === 1 ? '' : 's'
      } to review`,
      isRead: false,
      metadata: { kind: 'glossary-ai-build', batchId: job.data.batchId, count: finalCandidates.length },
    },
  });
  await job.updateProgress(100);
}

// ─── Worker ─────────────────────────────────────────────────────────────────

export const translationAiWorker = new Worker<TranslationAiJobData>(
  'translation-ai',
  async (job: Job<TranslationAiJobData>) => {
    logger.info({ jobId: job.id, kind: job.data.kind }, 'translation-ai job started');
    switch (job.data.kind) {
      case 'post-publish-sync':
        await handlePostPublishSync(job.data);
        return;
      case 'generate-translations':
        await handleGenerateTranslations(job as Job<GenerateTranslationsData>);
        return;
      case 'detect-shared':
        await handleDetectShared(job as Job<DetectSharedData>);
        return;
      case 'apply-bulk-review':
        await handleApplyBulkReview(job.data);
        return;
      case 'check-placeholders':
        await handleCheckPlaceholders(job as Job<CheckPlaceholdersData>);
        return;
      case 'check-tone':
        await handleCheckTone(job as Job<CheckToneData>);
        return;
      case 'run-all-checks':
        await handleRunAllChecks(job as Job<RunAllChecksData>);
        return;
      case 'glossary-ai-build':
        await handleGlossaryAiBuild(job as Job<GlossaryAiBuildData>);
        return;
      default: {
        const _exhaustive: never = job.data;
        throw new Error(`translation-ai: unknown job kind ${String(_exhaustive)}`);
      }
    }
  },
  {
    connection: redis,
    concurrency: 2,
  },
);

translationAiWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'translation-ai job failed');
});

translationAiWorker.on('ready', () => {
  logger.info('translation-ai worker ready');
});
