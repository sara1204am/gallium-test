// Form Engine — synchronous AI service (Phase 8a).
//
// One service per AI surface, all flowing through the unified `llm()` client.
// Routes stay thin: validate → call a service fn → `json()` the DTO. Every
// call logs spend to `ai_prompt_log` (feature = `form-engine.<surface>`,
// surface = 'web') and strips markdown JSON fences the model may emit.
//
// Capability gating (`ai.form-builder-nl`) + Casbin (`form-engine` / author)
// are enforced in the Route Handler before these fns are reached — the same
// split the rest of the form-engine routes use (see `_helpers/fe-auth.ts`).
//
// SYNCHRONOUS surfaces only. The heavy analyze / schema-translate JOBS are
// Phase 8b (BullMQ workers), out of scope here.

import type { RequestContext } from '../../http/context';
import { NotFoundError, ValidationError } from '../../http/errors';
import { llm } from '../../ai/client';
import { normalizeFieldElements, type FieldElement } from '@ga10/shared';
import { findProject } from '../../repositories/form-engine/project.repository';
import { findCatalogById } from '../../repositories/form-engine/catalog.repository';

import {
  systemPrompt as genSystem,
  userPrompt as genUser,
  outputSchema as genOutput,
  type GenerateSchemaInput,
} from '../../ai/prompts/fe-generate-schema';
import {
  systemPrompt as commonSystem,
  userPrompt as commonUser,
  outputSchema as commonOutput,
  type CommonFieldsInput,
  type CommonFieldsOutput,
} from '../../ai/prompts/fe-common-fields';
import {
  systemPrompt as convoSystem,
  userPrompt as convoUser,
  outputSchema as convoOutput,
  type FieldConversationInput,
  type FieldConversationOutput,
} from '../../ai/prompts/fe-field-conversation';
import {
  systemPrompt as exprSystem,
  userPrompt as exprUser,
  outputSchema as exprOutput,
  type GenerateExpressionInput,
  type GenerateExpressionOutput,
} from '../../ai/prompts/fe-generate-expression';
import {
  systemPrompt as msgSystem,
  userPrompt as msgUser,
  outputSchema as msgOutput,
  type GenerateConstraintMessageInput,
  type GenerateConstraintMessageOutput,
} from '../../ai/prompts/fe-constraint-message';
import {
  systemPrompt as trSystem,
  userPrompt as trUser,
  outputSchema as trOutput,
  type TranslateTextInput,
  type TranslateTextOutput,
} from '../../ai/prompts/fe-translate-text';
import {
  reviewSystemPrompt as catReviewSystem,
  catalogReviewPrompt as catReviewUser,
  catalogReviewOutputSchema as catReviewOutput,
  type CatalogReviewInput,
  type CatalogReviewOutput,
} from '../../ai/prompts/fe-catalogs';

// ─── shared helper ─────────────────────────────────────────────────────────────

interface FeAiCallOptions {
  system: string;
  user: string;
  feature: string;
  maxTokens?: number;
}

/** Strip markdown JSON fences the model may emit despite instructions. */
export function stripFence(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
}

/**
 * Call the LLM (JSON mode) and log spend to `ai_prompt_log` under
 * feature `form-engine.<surface>`. Returns the raw text response.
 */
async function feAiComplete(ctx: RequestContext, opts: FeAiCallOptions): Promise<string> {
  const t0 = Date.now();
  let status: 'ok' | 'error' = 'ok';
  let inputTokens = 0;
  let outputTokens = 0;
  let model = 'unknown';

  try {
    const result = await llm().complete({
      system: opts.system,
      user: opts.user,
      json: true,
      maxTokens: opts.maxTokens,
    });
    model = result.model;
    inputTokens = result.usage?.inputTokens ?? 0;
    outputTokens = result.usage?.outputTokens ?? 0;
    return result.text;
  } catch (err) {
    status = 'error';
    throw err;
  } finally {
    const durationMs = Date.now() - t0;
    void ctx.prisma.ai_prompt_log
      .create({
        data: {
          userId: ctx.user?.id ?? null,
          officeId: ctx.user?.officeIds?.[0] ?? null,
          feature: `form-engine.${opts.feature}`,
          surface: 'web',
          model,
          inputTokens,
          outputTokens,
          durationMs,
          status,
        },
      })
      .catch((e: unknown) =>
        ctx.logger.warn({ err: e, feature: opts.feature }, 'fe-ai: prompt log write failed'),
      );
  }
}

/** Parse a JSON response, surfacing empty / malformed output as clean 400s. */
function parseJson(raw: string): unknown {
  const text = stripFence(raw).trim();
  if (!text) throw new ValidationError('ai_empty_response');
  try {
    return JSON.parse(text);
  } catch {
    throw new ValidationError('ai_invalid_response');
  }
}

// ─── P-FE-8: Generate schema from prompt ────────────────────────────────────────

/**
 * NL description → a list of `FieldElement`-compatible additions for the editor.
 * The output is normalized to the canonical validators-nested element shape the
 * editor expects (top-level `required` → `validators.required`, etc.).
 */
export async function generateSchema(
  ctx: RequestContext,
  input: GenerateSchemaInput,
): Promise<{ fields: FieldElement[] }> {
  const raw = await feAiComplete(ctx, {
    system: genSystem,
    user: genUser(input),
    feature: 'generate-schema',
    maxTokens: 4_000,
  });
  const result = genOutput.parse(parseJson(raw));
  return { fields: normalizeFieldElements(result.fields) };
}

// ─── P-FE-4: Suggest common fields ──────────────────────────────────────────────

/** Analyse a set of form schemas → suggested common fields (with confidence). */
export async function suggestCommonFields(
  ctx: RequestContext,
  input: CommonFieldsInput,
): Promise<CommonFieldsOutput> {
  const raw = await feAiComplete(ctx, {
    system: commonSystem,
    user: commonUser(input),
    feature: 'common-fields',
    maxTokens: 3_000,
  });
  return commonOutput.parse(parseJson(raw));
}

// ─── P-FE-7: Field conversation (Improve with AI) ───────────────────────────────

/** Multi-turn refine for a single field; returns a message + optional patch. */
export async function fieldConversation(
  ctx: RequestContext,
  input: FieldConversationInput,
): Promise<FieldConversationOutput> {
  const raw = await feAiComplete(ctx, {
    system: convoSystem,
    user: convoUser(input),
    feature: 'field-conversation',
    maxTokens: 3_000,
  });
  return convoOutput.parse(parseJson(raw));
}

// ─── P-FE-5: Generate expression ────────────────────────────────────────────────

/** NL rule → XLSForm `${ref}` expression (constraint / relevant / calculation). */
export async function generateExpression(
  ctx: RequestContext,
  input: GenerateExpressionInput,
): Promise<GenerateExpressionOutput> {
  const raw = await feAiComplete(ctx, {
    system: exprSystem,
    user: exprUser(input),
    feature: 'generate-expression',
    maxTokens: 3_000,
  });
  return exprOutput.parse(parseJson(raw));
}

// ─── P-FE-6: Generate constraint message ────────────────────────────────────────

/** Constraint expression → multilingual user-friendly error message. */
export async function generateConstraintMessage(
  ctx: RequestContext,
  input: GenerateConstraintMessageInput,
): Promise<GenerateConstraintMessageOutput> {
  const raw = await feAiComplete(ctx, {
    system: msgSystem,
    user: msgUser(input),
    feature: 'constraint-message',
    maxTokens: 3_000,
  });
  return msgOutput.parse(parseJson(raw));
}

// ─── P-FE-3: Translate text (catalogs "Translate all", quick-translate) ─────────

/** Translate a single string into one or more target languages. */
export async function translateText(
  ctx: RequestContext,
  input: TranslateTextInput,
): Promise<TranslateTextOutput> {
  const raw = await feAiComplete(ctx, {
    system: trSystem,
    user: trUser(input),
    feature: 'translate-text',
    maxTokens: 500,
  });
  return trOutput.parse(parseJson(raw));
}

// ─── P-FE-8 (sub-surface B): Catalog AI review ──────────────────────────────────

/** Review a catalog → editable recommendation + duplicate/missing suggestions. */
export async function catalogReview(
  ctx: RequestContext,
  input: CatalogReviewInput,
): Promise<CatalogReviewOutput> {
  const raw = await feAiComplete(ctx, {
    system: catReviewSystem,
    user: catReviewUser(input),
    feature: 'catalog-review',
    maxTokens: 2_000,
  });
  return catReviewOutput.parse(parseJson(raw));
}

/**
 * Load a project-scoped catalog by id and run the AI review. Resolves the
 * project languages and projects each option's label to the primary language
 * before prompting (the prompt expects a plain string label).
 */
export async function catalogReviewForId(
  ctx: RequestContext,
  catalogId: string,
): Promise<CatalogReviewOutput> {
  const project = await findProject(ctx.prisma);
  if (!project) throw new NotFoundError('project_not_found');
  const languages =
    Array.isArray(project.languages) && project.languages.length > 0
      ? project.languages
      : ['en'];
  const primary = languages[0] ?? 'en';

  const catalog = await findCatalogById(ctx.prisma, project.id, catalogId);
  if (!catalog) throw new NotFoundError('catalog_not_found');

  const options = catalog.options.map((o) => {
    const label =
      typeof o.label === 'string'
        ? o.label
        : o.label[primary] ?? Object.values(o.label)[0] ?? '';
    return { value: String(o.value ?? ''), label: String(label), uid: o.uid ?? '' };
  });

  return catalogReview(ctx, {
    catalog: {
      code: catalog.uid ?? catalog.name,
      name: catalog.name,
      editable: catalog.editable,
      options,
    },
    languages,
  });
}
