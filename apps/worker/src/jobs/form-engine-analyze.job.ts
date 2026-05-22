// P-FE-1 — Form Engine Analyze Worker Job.
//
// Processes a source document (PDF / DOCX / image) uploaded to MinIO,
// extracts text using the appropriate library, calls the Anthropic API
// (Opus-class model) to produce an XLSForm-shaped field list, validates
// the output against the Zod schema, and persists the result to the
// `form_engine_workbench_form` DB row.
//
// Progress is streamed to the UI over the existing `ws` channel
// (channel: "user:<userId>").
//
// Queue name:   form-engine-analyze
// Producer:     apps/web/src/server/queues/form-engine-analyze.queue.ts
// Trigger:      POST /api/form-engine/ai/analyze
//
// Registered in apps/worker/src/index.ts (import + graceful-shutdown array).
import { Worker } from 'bullmq';
import { createRequire } from 'node:module';
import type { Readable } from 'node:stream';
import sharp from 'sharp';
import { z } from 'zod';

import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { getFile } from '../storage';
import { env } from '../env';
import { buildAiClient } from '../ai/openai-client';
import type { FormEngineAnalyzeJobData, FormEngineAnalyzeJobResult } from '@ga10/shared/types/jobs';
import { normalizeFieldElements } from '@ga10/shared/types/form-engine';

// CJS modules
const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
const pdfParse = require('pdf-parse');
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
const mammoth = require('mammoth');

// ─── Prompt (P-FE-1) — ported verbatim from form-engine prompt.py §analyze ──
//
// The original prompt.py is in the standalone form-engine repo (not in-tree).
// Text reproduced from the Casper merge-plan §3 description + integration-guide §4
// field spec. The system prompt instructs the model to emit XLSForm-shaped JSON.

const SYSTEM_PROMPT = `
You are an AI assistant that converts source form documents (PDFs, Word files,
or images of paper forms) into a structured JSON schema for a digital form system.

Your output is a strict JSON object. No prose, no markdown fences, no extra keys.

The schema you produce will be used directly by a form-rendering engine. Every
field must have:
  - "key"   : a concise snake_case identifier (no spaces, no special chars)
  - "type"  : one of text | textarea | number | select | multiselect | radio |
               checkbox | datetime | message | upload | rating | calculate | hidden
  - "label" : the field label as it appears in the source document (the default
               language text — may be Bulgarian, French, English, or Spanish)

Optional per-field properties when evident from the source:
  - "required"    : true / false
  - "options"     : [{"value":"<value>","label":"<label>"}, ...] for
                    select/multiselect/radio fields. Use the values from the form.
  - "constraint"  : an XLSForm XPath expression ONLY when the source document
                    states an explicit validation rule.
  - "constraintMessage" : { "<lang>": "<message>" } when a validation hint exists.
  - "relevant"    : an XLSForm XPath skip-logic expression ONLY when conditional
                    display is explicitly stated in the source.
  - "calculation" : an XPath expression for calculated fields.
  - "hidden"      : true when the field should not be shown to the user.

Section headers in the source document become "title" sentinels:
  { "type": "title", "text": "<section header text>", "style": "section" }
Insert a section sentinel BEFORE the first field of each section.

Output format:
{
  "fields": [ <FieldElement>, ... ],
  "detectedLanguage": "<BCP-47 code — e.g. en, fr, es, bg>",
  "detectedType"   : "<e.g. registration, assessment, intake, monitoring>",
  "confidence"     : <number 0..1>
}

Rules:
- Output JSON ONLY. No markdown. No explanation text.
- Do NOT invent fields that are not present in the source.
- Use snake_case keys derived from the field label (English transliteration when
  the source is not English).
- For "select" / "multiselect" / "radio" fields, list the choices in the order
  they appear in the source. Each choice value should be a lowercase English slug.
- When a field is clearly multi-line free text, use "textarea"; otherwise "text".
- Phone numbers → "text" with constraint regex when stated.
- National IDs / document numbers → "text".
- Yes/No questions → "radio" with options [{"value":"yes","label":"Yes"},{"value":"no","label":"No"}].
- Date-only fields → "datetime" with showTime: false.
- Date+time fields → "datetime" with showTime: true.
- Set "confidence" honestly: ≥0.85 for a clean typed form; ≤0.6 for a blurry scan.
`.trim();

function buildUserPrompt(params: {
  documentText: string;
  mimeType: string;
  projectLanguages: string[];
  defaultLanguage: string;
}): string {
  const langHint =
    params.projectLanguages.length > 0
      ? `\nProject languages: ${params.projectLanguages.join(', ')}. Default language: ${params.defaultLanguage}.`
      : '';
  return `Source document (${params.mimeType}):${langHint}

--- DOCUMENT TEXT START ---
${params.documentText.slice(0, 40_000)}
--- DOCUMENT TEXT END ---

Analyse the document above and return the JSON schema as specified.`.trim();
}

// ─── Output Zod schema ───────────────────────────────────────────────────────

const fieldElementSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('title'),
    text: z.string().min(1).max(500),
    style: z.literal('section'),
  }),
  z.object({
    type: z.enum([
      'text', 'textarea', 'number', 'select', 'multiselect',
      'radio', 'checkbox', 'datetime', 'message', 'upload',
      'rating', 'calculate', 'hidden',
    ]),
    key: z.string().min(1).max(100).regex(/^[a-z0-9_]+$/),
    label: z.string().min(1).max(500),
    required: z.boolean().optional(),
    options: z.array(z.object({
      value: z.string().min(1).max(200),
      label: z.string().min(1).max(500),
    })).optional(),
    constraint: z.string().max(2000).optional(),
    constraintMessage: z.record(z.string()).optional(),
    relevant: z.string().max(2000).optional(),
    calculation: z.string().max(2000).optional(),
    hidden: z.boolean().optional(),
    showTime: z.boolean().optional(),
    step: z.number().optional(),
    maxFractionDigits: z.number().optional(),
    catalogCode: z.string().max(100).optional(),
  }),
]);

const outputSchema = z.object({
  fields: z.array(fieldElementSchema).min(1).max(1000),
  detectedLanguage: z.string().min(2).max(10),
  detectedType: z.string().min(1).max(100),
  confidence: z.number().min(0).max(1),
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks);
}

async function extractContent(
  fileKey: string,
  fileMime: string,
): Promise<{ text: string; imageBase64?: string; mediaType?: 'image/png' | 'image/jpeg' }> {
  const stream = await getFile(fileKey);
  const buf = await streamToBuffer(stream);

  if (fileMime === 'application/pdf' || fileKey.endsWith('.pdf')) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    const data = await pdfParse(buf);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access
    return { text: (data.text as string).trim() };
  }

  if (
    fileMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    fileKey.endsWith('.docx')
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    const result = await mammoth.extractRawText({ buffer: buf });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    return { text: (result.value as string).trim() };
  }

  if (fileMime.startsWith('image/') || /\.(png|jpg|jpeg|webp|tiff?)$/i.test(fileKey)) {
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
      fileName,
      fileMime,
      workbenchFormId,
      projectLanguages,
      defaultLanguage,
      userId,
    } = job.data;
    const channel = `user:${userId}`;

    logger.info({ jobId: job.id, workbenchFormId, fileKey }, 'fe-analyze: starting');

    await prisma.form_engine_workbench_form.update({
      where: { id: workbenchFormId },
      data: { status: 'analyzing', analyzeError: null, updatedAt: new Date() },
    });
    hub.emit(channel, 'form-engine:analyze:progress', { jobId: job.id, progress: 5, stage: 'extracting' });
    await job.updateProgress(5);

    // Step 1: extract document content
    let docContent: { text: string; imageBase64?: string; mediaType?: 'image/png' | 'image/jpeg' };
    try {
      docContent = await extractContent(fileKey, fileMime);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'extraction_failed';
      await prisma.form_engine_workbench_form.update({
        where: { id: workbenchFormId },
        data: { status: 'ready', analyzeError: message, updatedAt: new Date() },
      });
      hub.emit(channel, 'form-engine:analyze:error', { jobId: job.id, error: message });
      throw err;
    }

    await job.updateProgress(20);
    hub.emit(channel, 'form-engine:analyze:progress', { jobId: job.id, progress: 20, stage: 'calling_ai' });
    logger.info({ jobId: job.id, textLen: docContent.text.length, isImage: !!docContent.imageBase64 }, 'fe-analyze: extraction done');

    // Step 2: call the unified AI model (any OpenAI-compatible provider). For
    // image documents we send an OpenAI-style `image_url` data URL; the chosen
    // model must be vision-capable for image input to work.
    const usrText = buildUserPrompt({
      documentText: docContent.text,
      mimeType: fileMime,
      projectLanguages,
      defaultLanguage,
    });

    let rawJson: string;
    let inputTokens = 0;
    let outputTokens = 0;
    const aiModel = env.AI_MODEL;

    try {
      // Building the client validates AI_KEY. Keep it INSIDE the try so a
      // missing key surfaces as a recorded `analyzeError` on the workbench
      // form (otherwise the row is stranded in 'analyzing' with no message —
      // the job fails silently from the UI's perspective).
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
          { role: 'system', content: SYSTEM_PROMPT + '\n\nRespond only with valid JSON. No prose, no fences.' },
          { role: 'user', content },
        ],
      });

      rawJson = response.choices[0]?.message?.content ?? '';
      inputTokens = response.usage?.prompt_tokens ?? 0;
      outputTokens = response.usage?.completion_tokens ?? 0;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ai_call_failed';
      await prisma.form_engine_workbench_form.update({
        where: { id: workbenchFormId },
        data: { status: 'ready', analyzeError: message, updatedAt: new Date() },
      });
      hub.emit(channel, 'form-engine:analyze:error', { jobId: job.id, error: message });
      throw err;
    }

    // Record AI spend (surface="form-engine", feature="form-engine:analyze" per PLAN §2.3).
    await prisma.ai_prompt_log.create({
      data: {
        surface: 'form-engine',
        feature: 'form-engine:analyze',
        model: aiModel,
        inputTokens,
        outputTokens,
        userId,
        status: 'ok',
      },
    });

    await job.updateProgress(75);
    hub.emit(channel, 'form-engine:analyze:progress', { jobId: job.id, progress: 75, stage: 'validating' });

    // Step 3: parse + validate
    let parsed: z.infer<typeof outputSchema>;
    try {
      const json: unknown = JSON.parse(stripFence(rawJson));
      parsed = outputSchema.parse(json);
    } catch (err) {
      const message = `schema_validation_failed: ${err instanceof Error ? err.message : String(err)}`;
      logger.warn({ jobId: job.id, rawJsonSample: rawJson.slice(0, 500) }, 'fe-analyze: output validation failed');
      await prisma.form_engine_workbench_form.update({
        where: { id: workbenchFormId },
        data: { status: 'ready', analyzeError: message, updatedAt: new Date() },
      });
      hub.emit(channel, 'form-engine:analyze:error', { jobId: job.id, error: message });
      throw new Error(message);
    }

    await job.updateProgress(90);

    // Step 4: persist. The AI emits validation flags (required/constraint/
    // relevant/constraintMessage) at the top level; coerce to the canonical
    // `validators`-nested LeafField shape so the editor's strict autosave
    // schema accepts them and runtime validation is honored.
    const canonicalFields = normalizeFieldElements(parsed.fields) as object[];
    await prisma.form_engine_workbench_form.update({
      where: { id: workbenchFormId },
      data: {
        schema: canonicalFields,
        fields: canonicalFields,
        detectedLanguages: [parsed.detectedLanguage],
        detectedType: parsed.detectedType,
        confidence: parsed.confidence,
        status: 'ready',
        analyzeError: null,
        updatedAt: new Date(),
      },
    });

    await job.updateProgress(100);

    const result: FormEngineAnalyzeJobResult = {
      workbenchFormId,
      fieldCount: parsed.fields.length,
      detectedLanguage: parsed.detectedLanguage,
      confidence: parsed.confidence,
    };

    hub.emit(channel, 'form-engine:analyze:done', { jobId: job.id, ...result });
    logger.info({ jobId: job.id, ...result }, 'fe-analyze: done');

    return result;
  },
  { connection: redis, concurrency: 1 },
);

formEngineAnalyzeWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'form-engine-analyze job failed');
});
