// P-FE-2 — Form Engine Schema Translation Worker Job (Phase 8b).
//
// Translates all translatable strings (field labels, section titles, option
// labels, message text) in an already-analyzed workbench form's `schema` into
// one or more target languages, via the unified LLM (OpenAI-compatible client
// over AI_KEY/AI_BASE_URL/AI_MODEL — no hardcoded model). The form's
// `titleI18n` map is updated; the full translation map streams to the client on
// the `:done` event so the editor can apply per-field labels through autosave.
//
// Queue name:   form-engine-translate
// Producer:     apps/web/src/server/queues/form-engine-translate.queue.ts
//
// Registered in apps/worker/src/index.ts (import + graceful-shutdown array).
import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';
import { buildAiClient } from '../ai/openai-client';
import type {
  FormEngineTranslateJobData,
  FormEngineTranslateJobResult,
} from '@ga10/shared';
import type { FieldElement } from '@ga10/shared/types/form-engine';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type TranslateSchemaOutput,
} from './fe-translate-schema.prompt';

// ─── String extraction ───────────────────────────────────────────────────────

/** Extract all translatable strings from a field list, keyed by a stable ID. */
function extractStrings(fields: FieldElement[]): Record<string, string> {
  const out: Record<string, string> = {};
  let idx = 0;
  for (const f of fields) {
    if (f.type === 'title') {
      if (f.text) out[`section_${idx}`] = f.text;
    } else {
      if (f.label) out[`field_label_${f.key}`] = f.label;
      if (f.text) out[`field_text_${f.key}`] = f.text;
      if (f.options) {
        for (const opt of f.options) {
          if (opt.label) out[`opt_${f.key}_${opt.value}`] = opt.label;
        }
      }
    }
    idx++;
  }
  return out;
}

function stripFence(raw: string): string {
  return raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
}

// ─── Worker ──────────────────────────────────────────────────────────────────

export const formEngineTranslateWorker = new Worker<
  FormEngineTranslateJobData,
  FormEngineTranslateJobResult
>(
  'form-engine-translate',
  async (job) => {
    const { workbenchFormId, targetLanguages, sourceLanguage, formContext, userId } =
      job.data;
    const channel = `user:${userId}`;
    const jobId = job.id ?? 'unknown';

    logger.info({ jobId, workbenchFormId, targetLanguages }, 'fe-translate: starting');
    hub.emit(channel, 'form-engine:translate:progress', {
      jobId,
      workbenchFormId,
      progress: 5,
      stage: 'loading',
    });
    await job.updateProgress(5);

    // Step 1: load the form's current field list (the `schema` column).
    const form = await prisma.fe_workbench_form.findUnique({
      where: { id: workbenchFormId },
      select: { schema: true, title: true },
    });
    if (!form) throw new Error(`workbench_form_not_found:${workbenchFormId}`);

    const fields = (form.schema as unknown as FieldElement[]) ?? [];
    const strings = extractStrings(fields);
    if (form.title) strings['form_title'] = form.title;
    const stringCount = Object.keys(strings).length;

    if (stringCount === 0) {
      logger.warn({ jobId, workbenchFormId }, 'fe-translate: no strings to translate');
      const empty: FormEngineTranslateJobResult = {
        workbenchFormId,
        translatedLanguages: targetLanguages,
        stringCount: 0,
      };
      hub.emit(channel, 'form-engine:translate:done', {
        jobId,
        workbenchFormId,
        translatedLanguages: targetLanguages,
        stringCount: 0,
        translations: {},
      });
      return empty;
    }

    await job.updateProgress(20);
    hub.emit(channel, 'form-engine:translate:progress', {
      jobId,
      workbenchFormId,
      progress: 20,
      stage: 'calling_ai',
      stringCount,
    });

    // Step 2: call the unified LLM (JSON mode).
    const model = env.AI_MODEL;
    let rawJson: string;
    let inputTokens = 0;
    let outputTokens = 0;
    const t0 = Date.now();

    try {
      const openai = buildAiClient();
      const response = await openai.chat.completions.create({
        model,
        max_completion_tokens: 8_000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: `${systemPrompt}\n\nRespond only with valid JSON. No prose, no fences.` },
          {
            role: 'user',
            content: userPrompt({ strings, sourceLanguage, targetLanguages, formContext }),
          },
        ],
      });
      rawJson = response.choices[0]?.message?.content ?? '';
      inputTokens = response.usage?.prompt_tokens ?? 0;
      outputTokens = response.usage?.completion_tokens ?? 0;
    } catch (err) {
      hub.emit(channel, 'form-engine:translate:error', {
        jobId,
        workbenchFormId,
        error: err instanceof Error ? err.message : 'ai_call_failed',
      });
      throw err;
    }

    // Record AI spend (surface="form-engine", feature="form-engine:translate-schema").
    await prisma.ai_prompt_log
      .create({
        data: {
          surface: 'form-engine',
          feature: 'form-engine:translate-schema',
          model,
          inputTokens,
          outputTokens,
          durationMs: Date.now() - t0,
          userId,
          status: 'ok',
        },
      })
      .catch((err: unknown) => logger.warn({ err, jobId }, 'fe-translate: ai_prompt_log insert failed'));

    await job.updateProgress(70);
    hub.emit(channel, 'form-engine:translate:progress', {
      jobId,
      workbenchFormId,
      progress: 70,
      stage: 'validating',
      stringCount,
    });

    // Step 3: parse + validate.
    let translations: TranslateSchemaOutput;
    try {
      const data: unknown = JSON.parse(stripFence(rawJson));
      translations = outputSchema.parse(data);
    } catch (err) {
      const message = `schema_validation_failed: ${err instanceof Error ? err.message : String(err)}`;
      hub.emit(channel, 'form-engine:translate:error', { jobId, workbenchFormId, error: message });
      throw new Error(message);
    }

    await job.updateProgress(85);

    // Step 4: persist the title i18n map. The canonical per-field i18n tree is
    // assembled at publish time from the field labels; the full `translations`
    // map streams to the client over the `:done` event so the editor can apply
    // per-field labels into the form's `schema` JSONB via the autosave path.
    const titleI18n: Record<string, string> = {};
    for (const [lang, map] of Object.entries(translations)) {
      if (map['form_title']) titleI18n[lang] = map['form_title'];
    }

    await prisma.fe_workbench_form.update({
      where: { id: workbenchFormId },
      data: {
        titleI18n: Object.keys(titleI18n).length > 0 ? titleI18n : undefined,
        updatedAt: Date.now(),
      },
    });

    await job.updateProgress(100);

    const result: FormEngineTranslateJobResult = {
      workbenchFormId,
      translatedLanguages: Object.keys(translations),
      stringCount,
    };

    hub.emit(channel, 'form-engine:translate:done', {
      jobId,
      workbenchFormId,
      translatedLanguages: Object.keys(translations),
      stringCount,
      translations,
    });
    logger.info({ jobId, ...result }, 'fe-translate: done');

    return result;
  },
  { connection: redis, concurrency: 2 },
);

formEngineTranslateWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'form-engine-translate job failed');
});
