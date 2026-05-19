// P-FE-2 — Form Engine Schema Translation Worker Job.
//
// Translates all string fields (labels, section titles, option labels,
// constraint messages) in an already-analyzed workbench form schema into
// one or more target languages. Persists the resulting i18n maps back to
// the workbench form's `titleI18n` metadata and to a per-string DB table
// (used by the package builder's i18n export).
//
// Queue name:   form-engine-translate
// Producer:     apps/web/src/server/queues/form-engine-translate.queue.ts
// Trigger:      POST /api/form-engine/ai/translate (worker enqueue path)
//
// Registered in apps/worker/src/index.ts (import + graceful-shutdown array).
import { Worker } from 'bullmq';
import { z } from 'zod';

// @anthropic-ai/sdk: types declared in src/types/anthropic-sdk.d.ts.
// Runtime: the SDK is in the pnpm workspace store (apps/web dep).
import Anthropic from '@anthropic-ai/sdk';

function buildAnthropicClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY required for form-engine-translate');
  return new Anthropic({ apiKey });
}

import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import type { FormEngineTranslateJobData, FormEngineTranslateJobResult } from '@ga10/shared/types/jobs';
import type { FieldElement } from '@ga10/shared/types/form-engine';

// ─── Prompt (P-FE-2) ─────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `
You are an expert translator for humanitarian aid form schemas. You translate
field labels, section titles, choice option labels, and validation messages
from a source language into target languages.

You return strict JSON only. No prose, no markdown fences.

Translation rules:
- Preserve technical field keys (snake_case identifiers) — do NOT translate keys.
- Keep translation concise and appropriate for a field label (not a sentence).
- For humanitarian aid contexts: use inclusive, neutral language.
- For Bulgarian (bg): use formal register.
- For French (fr): use the "vous" register in instructions.
- Maintain the exact structural meaning of validation messages.
- If a term has no direct equivalent, transliterate and add a brief clarification.
- Never leave a translation empty — always provide a best-effort value.
`.trim();

function buildUserPrompt(params: {
  strings: Record<string, string>;
  sourceLanguage: string;
  targetLanguages: string[];
  formContext?: string;
}): string {
  const contextLine = params.formContext ? `\nForm context: ${params.formContext}` : '';
  return `Source language: ${params.sourceLanguage}${contextLine}
Target languages: ${params.targetLanguages.join(', ')}

Strings to translate (key → source text):
${JSON.stringify(params.strings, null, 2)}

Return JSON with this exact shape:
{
  "<lang>": {
    "<key>": "<translated string>",
    ...
  },
  ...
}

Include all target languages. Include all keys in every language.`.trim();
}

const outputSchema = z.record(
  z.string().min(2).max(10),
  z.record(z.string(), z.string().min(0).max(2000)),
);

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
    const {
      workbenchFormId,
      targetLanguages,
      sourceLanguage,
      formContext,
      userId,
    } = job.data;
    const channel = `user:${userId}`;

    logger.info({ jobId: job.id, workbenchFormId, targetLanguages }, 'fe-translate: starting');
    hub.emit(channel, 'form-engine:translate:progress', { jobId: job.id, progress: 5, stage: 'loading' });
    await job.updateProgress(5);

    // Step 1: load the form's current field list
    const form = await prisma.form_engine_workbench_form.findUnique({
      where: { id: workbenchFormId },
      select: { fields: true, title: true },
    });
    if (!form) throw new Error(`workbench_form_not_found:${workbenchFormId}`);

    const fields = (form.fields as unknown as FieldElement[]) ?? [];
    const strings = extractStrings(fields);
    if (form.title) strings['form_title'] = form.title;
    const stringCount = Object.keys(strings).length;

    if (stringCount === 0) {
      logger.warn({ jobId: job.id, workbenchFormId }, 'fe-translate: no strings to translate');
      return { workbenchFormId, translatedLanguages: targetLanguages, stringCount: 0 };
    }

    await job.updateProgress(20);
    hub.emit(channel, 'form-engine:translate:progress', { jobId: job.id, progress: 20, stage: 'calling_ai', stringCount });

    // Step 2: call Anthropic Sonnet
    const anthropic = buildAnthropicClient();

    const sonnetModel = 'claude-sonnet-4-6';
    let rawJson: string;
    let inputTokens = 0;
    let outputTokens = 0;

    try {
      const response = await anthropic.messages.create({
        model: sonnetModel,
        max_tokens: 8_000,
        system: SYSTEM_PROMPT + '\n\nRespond only with valid JSON. No prose, no fences.',
        messages: [
          {
            role: 'user',
            content: buildUserPrompt({ strings, sourceLanguage, targetLanguages, formContext }),
          },
        ],
      });
      const block = response.content[0];
      rawJson = block?.type === 'text' && block.text ? block.text : '';
      inputTokens = response.usage.input_tokens;
      outputTokens = response.usage.output_tokens;
    } catch (err) {
      hub.emit(channel, 'form-engine:translate:error', {
        jobId: job.id,
        error: err instanceof Error ? err.message : 'ai_call_failed',
      });
      throw err;
    }

    // Record AI spend (surface="form-engine", feature="form-engine:translate-schema").
    await prisma.ai_prompt_log.create({
      data: {
        surface: 'form-engine',
        feature: 'form-engine:translate-schema',
        model: sonnetModel,
        inputTokens,
        outputTokens,
        userId,
        status: 'ok',
      },
    });

    await job.updateProgress(70);
    hub.emit(channel, 'form-engine:translate:progress', { jobId: job.id, progress: 70, stage: 'validating' });

    // Step 3: parse + validate
    let translations: z.infer<typeof outputSchema>;
    try {
      const json: unknown = JSON.parse(stripFence(rawJson));
      translations = outputSchema.parse(json);
    } catch (err) {
      const message = `schema_validation_failed: ${err instanceof Error ? err.message : String(err)}`;
      hub.emit(channel, 'form-engine:translate:error', { jobId: job.id, error: message });
      throw new Error(message);
    }

    await job.updateProgress(85);

    // Step 4: persist — store the title i18n map on the workbench form.
    //
    // There is no separate per-field i18n table in the FE-0 schema (the Casper
    // `fe_*` i18n tables were dropped). The canonical i18n tree is assembled at
    // publish time by `package-builder.service.ts` from the field labels; the
    // job streams the full `translations` map to the client over `ws` (see the
    // `:done` emit below) so the editor can apply per-field labels into the
    // form's `fields` JSONB via the autosave path.
    const titleI18n: Record<string, string> = {};
    for (const [lang, map] of Object.entries(translations)) {
      if (map['form_title']) titleI18n[lang] = map['form_title'];
    }

    await prisma.form_engine_workbench_form.update({
      where: { id: workbenchFormId },
      data: {
        titleI18n: Object.keys(titleI18n).length > 0 ? titleI18n : undefined,
        updatedAt: new Date(),
      },
    });

    await job.updateProgress(100);

    const result: FormEngineTranslateJobResult = {
      workbenchFormId,
      translatedLanguages: Object.keys(translations),
      stringCount,
    };

    hub.emit(channel, 'form-engine:translate:done', { jobId: job.id, ...result, translations });
    logger.info({ jobId: job.id, ...result }, 'fe-translate: done');

    return result;
  },
  { connection: redis, concurrency: 2 },
);

formEngineTranslateWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'form-engine-translate job failed');
});
