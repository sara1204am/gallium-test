// Report-template recognizer (AI Vision).
//
// Brief §19 compliance: this feature MUST NOT talk to a vendor SDK directly,
// MUST NOT hardcode a model, MUST log spend to `ai_prompt_log`, and MUST
// validate the model's JSON output before returning it. We therefore route
// every call through the provider-policy vision entrypoint (`runVision`),
// which resolves the provider + multimodal model from `VISION_POLICY`, and we
// validate the parsed JSON with Zod.
import { z } from 'zod';
import { runVision } from '@/server/ai/providers/policy';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError } from '@/server/http/errors';
import {
  TEMPLATE_RECOGNITION_SYSTEM,
  TEMPLATE_RECOGNITION_USER,
} from '@/server/ai/prompts/report-recognizer';

// Zod schema for the model's response. The canvas JSON is large/recursive, so
// we accept it as an opaque object (the canvas store validates it downstream)
// but we strictly check the metadata we read here so a malformed/hallucinated
// response is rejected rather than silently returned.
const recognitionSchema = z.object({
  canvasJson: z.unknown(),
  confidence: z.array(
    z.object({ section: z.string(), score: z.number() }),
  ),
  detectedVariables: z.array(z.string()),
  palette: z.object({
    primary: z.string(),
    secondary: z.string(),
    background: z.string(),
  }),
  fontFamily: z.string(),
});

export type RecognitionResult = z.infer<typeof recognitionSchema>;

const FEATURE = 'reports:recognize-template';

function logPrompt(
  ctx: RequestContext,
  entry: { model: string; inputTokens: number; outputTokens: number; durationMs: number; status: 'ok' | 'error' },
): void {
  // Fire-and-forget: a logging failure must never fail the recognition.
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: FEATURE,
        surface: 'web',
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'reports: recognize-template prompt log write failed'));
}

/**
 * Recognize a document image and produce a report-template draft.
 *
 * @param imageBase64 Raw base64 (no `data:` prefix) of a real image.
 * @param mimeType    A real image MIME type (png/jpeg/webp/gif). The route is
 *                    responsible for rejecting non-image uploads — PDF/DOCX
 *                    rasterization is not wired yet.
 */
export async function recognizeTemplate(
  ctx: RequestContext,
  imageBase64: string,
  mimeType: string,
): Promise<RecognitionResult> {
  const startedAt = Date.now();

  // No hardcoded model and no direct OpenAI client here — the provider policy
  // owns provider + multimodal-model selection for the `recognize-template`
  // vision task.
  const res = await runVision({
    task: 'recognize-template',
    system: TEMPLATE_RECOGNITION_SYSTEM,
    user: TEMPLATE_RECOGNITION_USER,
    imageBase64,
    imageMimeType: mimeType,
    maxTokens: 4096,
  });

  logPrompt(ctx, {
    model: res.model,
    inputTokens: res.usage?.inputTokens ?? 0,
    outputTokens: res.usage?.outputTokens ?? 0,
    durationMs: Date.now() - startedAt,
    status: 'ok',
  });

  const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch {
    throw new BadRequestError('recognition_invalid_json');
  }

  const result = recognitionSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new BadRequestError('recognition_invalid_shape', result.error.flatten());
  }

  return result.data;
}
