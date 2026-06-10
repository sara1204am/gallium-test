/**
 * Sync AI capability registry for the Translation Manager.
 *
 * Single source of truth for every *synchronous* AI capability that returns
 * JSON inline (no BullMQ). The `/api/translations/ai/sync` dispatcher route
 * looks a capability up by name, validates the request payload with its `input`
 * schema, runs it, and returns the result. Async capabilities (batch generate,
 * placeholder/tone/run-all checks) are NOT here — they live behind
 * `/api/translations/ai/jobs`.
 *
 * Each entry wraps an existing per-capability service so behaviour is
 * unchanged; the registry only adds a uniform name → {input, output, run}
 * shape. Server-only.
 */
import 'server-only';
import { z, type ZodSchema } from 'zod';
import type { RequestContext } from '@/server/http/context';
import {
  AiGenerateOneBody,
  AiSuggestBody,
  AiValidateBody,
  AiSuggestDescriptionBody,
  AiSuggestNamespaceBody,
} from '@/server/http/schemas/translations';
import { GenerateService } from './generate.service';
import { SuggestService } from './suggest.service';
import { ValidateService } from './validate.service';
import { SuggestDescriptionService } from './suggest-description.service';
import { SuggestNamespaceService } from './suggest-namespace.service';
import { ExplainKeyService } from './explain-key.service';
import { CheckLengthsService } from './check-lengths.service';

/**
 * A registered sync capability. `input`/`output` are Zod schemas; `run` takes
 * the request context and the already-validated input and returns a value that
 * conforms to `output`.
 */
export interface AiCapability<I = unknown, O = unknown> {
  input: ZodSchema<I>;
  output: ZodSchema<O>;
  run: (ctx: RequestContext, input: I) => Promise<O>;
}

// ── Output schemas (mirror the service DTOs) ─────────────────────────────────

const VariantSchema = z.object({
  translation: z.string(),
  confidence: z.number(),
  notes: z.string(),
});

const GenerateOneOutput = z.object({
  translation: z.string(),
  confidence: z.number(),
  notes: z.string(),
  model: z.string(),
});

const SuggestOutput = z.object({
  formal: VariantSchema,
  neutral: VariantSchema,
  colloquial: VariantSchema,
  model: z.string(),
});

const ValidateOutput = z.object({
  messages: z.array(
    z.object({
      severity: z.enum(['error', 'warn', 'info']),
      message: z.string(),
      lang: z.string().optional(),
      suggestion: z.string().optional(),
    }),
  ),
  model: z.string(),
});

const SuggestDescriptionOutput = z.object({
  description: z.string(),
  model: z.string(),
});

const SuggestNamespaceOutput = z.object({
  suggestions: z.array(
    z.object({
      namespace: z.string(),
      confidence: z.number(),
      reasoning: z.string(),
    }),
  ),
  model: z.string(),
});

const ExplainKeyInput = z.object({ keyId: z.string().min(1).max(50) }).strict();

const ExplainKeyOutput = z.object({
  probableLocation: z.string(),
  toneGuidance: z.string(),
  translationNotes: z.string(),
  siblings: z.array(z.string()),
  model: z.string(),
});

// `check-lengths` takes no body; accept an empty/`{}` payload.
const CheckLengthsInput = z.object({}).strict().or(z.undefined());

const CheckLengthsOutput = z.object({
  issues: z.array(
    z.object({
      keyPath: z.string(),
      keyId: z.string(),
      lang: z.string(),
      ratio: z.number(),
      severity: z.enum(['warn', 'error']),
      inferredUiType: z.enum(['button', 'label', 'tab', 'heading', 'body']),
    }),
  ),
  totalAnalyzed: z.number(),
});

// ── Registry ─────────────────────────────────────────────────────────────────

/**
 * Capabilities that REQUIRE the AI key (a real model call). The dispatcher
 * gates these behind the 503 `ai_not_configured` guard. `check-lengths` is
 * intentionally absent — it is a pure heuristic (length ratios) and runs
 * without a key, matching the old standalone route's comment.
 */
export const AI_KEY_REQUIRED_CAPABILITIES: ReadonlySet<string> = new Set([
  'generate-one',
  'suggest',
  'validate',
  'suggest-description',
  'suggest-namespace',
  'explain-key',
]);

/* eslint-disable @typescript-eslint/no-explicit-any */
// AI: any allowed because the registry stores heterogeneous capability shapes
// behind a common interface; each entry is individually typed via the helper.
export const AI_CAPABILITIES = new Map<string, AiCapability<any, any>>();
/* eslint-enable @typescript-eslint/no-explicit-any */

function register<I, O>(name: string, cap: AiCapability<I, O>): void {
  AI_CAPABILITIES.set(name, cap as AiCapability<unknown, unknown>);
}

register('generate-one', {
  input: AiGenerateOneBody,
  output: GenerateOneOutput,
  run: (ctx, input) =>
    new GenerateService(ctx).generateOneSync({
      keyId: input.keyId,
      targetLang: input.targetLang,
    }),
});

register('suggest', {
  input: AiSuggestBody,
  output: SuggestOutput,
  run: (ctx, input) => new SuggestService(ctx).suggest(input),
});

register('validate', {
  input: AiValidateBody,
  output: ValidateOutput,
  run: (ctx, input) => new ValidateService(ctx).validate(input),
});

register('suggest-description', {
  input: AiSuggestDescriptionBody,
  output: SuggestDescriptionOutput,
  run: (ctx, input) => new SuggestDescriptionService(ctx).suggest(input),
});

register('suggest-namespace', {
  input: AiSuggestNamespaceBody,
  output: SuggestNamespaceOutput,
  run: (ctx, input) => new SuggestNamespaceService(ctx).suggest(input),
});

register('explain-key', {
  input: ExplainKeyInput,
  output: ExplainKeyOutput,
  run: (ctx, input) => new ExplainKeyService(ctx).explain({ keyId: input.keyId }),
});

register('check-lengths', {
  input: CheckLengthsInput,
  output: CheckLengthsOutput,
  run: (ctx) => new CheckLengthsService(ctx).run(),
});

/** All registered sync capability names (for validation + introspection). */
export const AI_CAPABILITY_NAMES = Array.from(AI_CAPABILITIES.keys());
