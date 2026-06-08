// P-FE-1 — Form Engine Analyze Worker Job (Phase 8b).
//
// Processes a source document (PDF / DOCX / image) uploaded to MinIO, extracts
// text (pdf-parse / mammoth) or renders it as an image (sharp → vision data-URL),
// calls the unified LLM (OpenAI-compatible client over AI_KEY/AI_BASE_URL/
// AI_MODEL — no hardcoded model), validates the output against the analyze
// prompt's Zod schema, normalizes it to the canonical FieldElement[] shape, and
// persists the result to the `fe_workbench_form` row.
//
// Status lifecycle: uploaded → analyzing → analyzed → ready (on success), or
// back to the prior state with `analyzeError` set on failure. Progress streams
// to the UI on channel `user:<userId>` via the `form-engine:analyze:*` events.
//
// Queue name:   form-engine-analyze
// Producer:     apps/web/src/server/queues/form-engine-analyze.queue.ts
// Triggers:     POST /api/form-engine/files (after upload),
//               POST /api/form-engine/ai/analyze (re-analyze).
//
// Registered in apps/worker/src/index.ts (import + graceful-shutdown array).
import { Worker } from 'bullmq';
import { createRequire } from 'node:module';
import type { Readable } from 'node:stream';
import sharp from 'sharp';

import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';
import { getFile } from '../storage';
import { buildAiClient } from '../ai/openai-client';
import type {
  FormEngineAnalyzeJobData,
  FormEngineAnalyzeJobResult,
} from '@ga10/shared';
import { normalizeFieldElements } from '@ga10/shared/types/form-engine';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type AnalyzeOutput,
} from './fe-analyze.prompt';

// CJS modules — imported via createRequire for ESM compat.
const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
const pdfParse = require('pdf-parse');
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
const mammoth = require('mammoth');

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks);
}

interface DocContent {
  text: string;
  imageBase64?: string;
  mediaType?: 'image/png';
}

async function extractContent(fileKey: string, fileMime: string): Promise<DocContent> {
  const stream = await getFile(fileKey);
  const buf = await streamToBuffer(stream);

  if (fileMime === 'application/pdf' || fileKey.endsWith('.pdf')) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    const data = await pdfParse(buf);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    return { text: (data.text as string).trim() };
  }

  if (
    fileMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    fileMime === 'application/msword' ||
    fileKey.endsWith('.docx') ||
    fileKey.endsWith('.doc')
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    const result = await mammoth.extractRawText({ buffer: buf });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    return { text: (result.value as string).trim() };
  }

  if (fileMime.startsWith('image/') || /\.(png|jpg|jpeg|webp|tiff?|gif)$/i.test(fileKey)) {
    const png = await sharp(buf).png().toBuffer();
    return { text: '', imageBase64: png.toString('base64'), mediaType: 'image/png' };
  }

  throw new Error(`unsupported_mime:${fileMime}`);
}

function stripFence(raw: string): string {
  return raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
}

// ─── Worker ──────────────────────────────────────────────────────────────────

export const formEngineAnalyzeWorker = new Worker<
  FormEngineAnalyzeJobData,
  FormEngineAnalyzeJobResult
>(
  'form-engine-analyze',
  async (job) => {
    const {
      fileKey,
      fileMime,
      workbenchFormId,
      projectLanguages,
      defaultLanguage,
      userId,
    } = job.data;
    const channel = `user:${userId}`;
    const jobId = job.id ?? 'unknown';

    logger.info({ jobId, workbenchFormId, fileKey }, 'fe-analyze: starting');

    await prisma.fe_workbench_form.update({
      where: { id: workbenchFormId },
      data: { status: 'analyzing', analyzeError: null, updatedAt: Date.now() },
    });
    hub.emit(channel, 'form-engine:analyze:progress', {
      jobId,
      workbenchFormId,
      progress: 5,
      stage: 'extracting',
      status: 'analyzing',
    });
    await job.updateProgress(5);

    // Step 1: extract document content.
    let docContent: DocContent;
    try {
      docContent = await extractContent(fileKey, fileMime);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'extraction_failed';
      await prisma.fe_workbench_form.update({
        where: { id: workbenchFormId },
        data: { status: 'uploaded', analyzeError: message, updatedAt: Date.now() },
      });
      hub.emit(channel, 'form-engine:analyze:error', { jobId, workbenchFormId, error: message });
      throw err;
    }

    await job.updateProgress(20);
    hub.emit(channel, 'form-engine:analyze:progress', {
      jobId,
      workbenchFormId,
      progress: 20,
      stage: 'calling_ai',
      status: 'analyzing',
    });
    logger.info(
      { jobId, textLen: docContent.text.length, isImage: !!docContent.imageBase64 },
      'fe-analyze: extraction done',
    );

    // Step 2: call the unified LLM. For image documents we send an OpenAI-style
    // `image_url` data URL — the configured AI_MODEL must be vision-capable.
    const usrText = userPrompt({
      documentText: docContent.text,
      mimeType: fileMime,
      projectLanguages,
      defaultLanguage,
    });

    let rawJson: string;
    let inputTokens = 0;
    let outputTokens = 0;
    const aiModel = env.AI_MODEL;
    const t0 = Date.now();

    try {
      // Building the client validates AI_KEY. Keep it INSIDE the try so a
      // missing key surfaces as a recorded `analyzeError` on the row rather
      // than stranding it in 'analyzing'.
      const openai = buildAiClient();

      type UserContent =
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } };

      const content: UserContent[] = docContent.imageBase64
        ? [
            {
              type: 'image_url',
              image_url: {
                url: `data:${docContent.mediaType ?? 'image/png'};base64,${docContent.imageBase64}`,
              },
            },
            { type: 'text', text: usrText },
          ]
        : [{ type: 'text', text: usrText }];

      const response = await openai.chat.completions.create({
        model: aiModel,
        max_completion_tokens: 8_000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: `${systemPrompt}\n\nRespond only with valid JSON. No prose, no fences.` },
          { role: 'user', content },
        ],
      });

      rawJson = response.choices[0]?.message?.content ?? '';
      inputTokens = response.usage?.prompt_tokens ?? 0;
      outputTokens = response.usage?.completion_tokens ?? 0;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ai_call_failed';
      await prisma.fe_workbench_form.update({
        where: { id: workbenchFormId },
        data: { status: 'uploaded', analyzeError: message, updatedAt: Date.now() },
      });
      hub.emit(channel, 'form-engine:analyze:error', { jobId, workbenchFormId, error: message });
      throw err;
    }

    // Record AI spend (surface="form-engine", feature="form-engine:analyze").
    await prisma.ai_prompt_log
      .create({
        data: {
          surface: 'form-engine',
          feature: 'form-engine:analyze',
          model: aiModel,
          inputTokens,
          outputTokens,
          durationMs: Date.now() - t0,
          userId,
          status: 'ok',
        },
      })
      .catch((err: unknown) => logger.warn({ err, jobId }, 'fe-analyze: ai_prompt_log insert failed'));

    await job.updateProgress(75);
    hub.emit(channel, 'form-engine:analyze:progress', {
      jobId,
      workbenchFormId,
      progress: 75,
      stage: 'validating',
      status: 'analyzing',
    });

    // Step 3: parse + validate the model output.
    let parsed: AnalyzeOutput;
    try {
      const data: unknown = JSON.parse(stripFence(rawJson));
      parsed = outputSchema.parse(data);
    } catch (err) {
      const message = `schema_validation_failed: ${err instanceof Error ? err.message : String(err)}`;
      logger.warn({ jobId, rawJsonSample: rawJson.slice(0, 500) }, 'fe-analyze: output validation failed');
      await prisma.fe_workbench_form.update({
        where: { id: workbenchFormId },
        data: { status: 'uploaded', analyzeError: message, updatedAt: Date.now() },
      });
      hub.emit(channel, 'form-engine:analyze:error', { jobId, workbenchFormId, error: message });
      throw new Error(message);
    }

    // Output validated — mark `analyzed` (intermediate) before persisting.
    hub.emit(channel, 'form-engine:analyze:progress', {
      jobId,
      workbenchFormId,
      progress: 90,
      stage: 'persisting',
      status: 'analyzed',
    });
    await job.updateProgress(90);

    // Step 4: persist. The model emits validation flags (required/constraint/
    // relevant/constraintMessage) at the top level; coerce to the canonical
    // `validators`-nested LeafField shape so the editor's strict autosave
    // schema accepts them and runtime validation is honored.
    const canonicalFields = normalizeFieldElements(parsed.fields);
    const leafCount = canonicalFields.filter((f) => f.type !== 'title').length;

    await prisma.fe_workbench_form.update({
      where: { id: workbenchFormId },
      data: {
        schema: canonicalFields as unknown as object[],
        detectedLanguages: [parsed.detectedLanguage],
        detectedType: parsed.detectedType,
        confidence: parsed.confidence,
        fieldCount: leafCount,
        status: 'ready',
        analyzeError: null,
        updatedAt: Date.now(),
      },
    });

    await job.updateProgress(100);

    const result: FormEngineAnalyzeJobResult = {
      workbenchFormId,
      fieldCount: leafCount,
      detectedLanguage: parsed.detectedLanguage,
      confidence: parsed.confidence,
    };

    hub.emit(channel, 'form-engine:analyze:done', {
      jobId,
      workbenchFormId,
      fieldCount: leafCount,
      detectedType: parsed.detectedType,
      detectedLanguage: parsed.detectedLanguage,
      confidence: parsed.confidence,
      status: 'ready',
    });
    logger.info({ jobId, ...result }, 'fe-analyze: done');

    return result;
  },
  { connection: redis, concurrency: 1 },
);

formEngineAnalyzeWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'form-engine-analyze job failed');
});
