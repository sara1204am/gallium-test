// DataBrowser AI — orchestrates the four LLM surfaces (NL filter, smart
// columns, sort suggestion, post-filter summary). Statistical features
// (anomaly markers, data quality %) live in `databrowser-stats.service.ts`
// — pure SQL aggregations with no LLM involvement.
//
// Cross-cutting rules enforced here:
//   - LLM never sees raw row data. Inputs are either schema metadata
//     (columns + types) or aggregates the caller already computed.
//   - LLM output is validated with the prompt's Zod schema. Anything
//     out-of-whitelist (e.g. a fabricated field name) raises BadRequestError
//     before reaching the caller.
//   - All four surfaces write `ai_prompt_log` rows with `surface: web` and
//     `feature: databrowser-<sub>` so cost dashboards can attribute spend.
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import {
  outputSchema as nlFilterSchema,
  systemPrompt as nlFilterSys,
  userPrompt as nlFilterUser,
  type NlFilterInput,
  type NlFilterOutput,
} from '../ai/prompts/databrowser-nl-filter';
import {
  outputSchema as columnsSchema,
  systemPrompt as columnsSys,
  userPrompt as columnsUser,
  type ColumnsSuggestionInput,
  type ColumnsSuggestionOutput,
} from '../ai/prompts/databrowser-columns';
import {
  outputSchema as sortSchema,
  systemPrompt as sortSys,
  userPrompt as sortUser,
  type SortSuggestionInput,
  type SortSuggestionOutput,
} from '../ai/prompts/databrowser-sort';
import {
  outputSchema as summarySchema,
  systemPrompt as summarySys,
  userPrompt as summaryUser,
  type SummaryInput,
  type SummaryOutput,
} from '../ai/prompts/databrowser-summary';
import {
  outputSchema as presetsSchema,
  systemPrompt as presetsSys,
  userPrompt as presetsUser,
  type PresetsInput,
  type PresetsOutput,
} from '../ai/prompts/databrowser-presets';
import {
  outputSchema as filterSuggestionsSchema,
  systemPrompt as filterSuggestionsSys,
  userPrompt as filterSuggestionsUser,
  type FilterSuggestionsInput,
  type FilterSuggestionsOutput,
} from '../ai/prompts/databrowser-filter-suggestions';
import {
  outputSchema as emptyStateSchema,
  systemPrompt as emptyStateSys,
  userPrompt as emptyStateUser,
} from '../ai/prompts/databrowser-empty-state';
import {
  outputSchema as filterExtendSchema,
  systemPrompt as filterExtendSys,
  userPrompt as filterExtendUser,
  type FilterExtendInput,
  type FilterExtendOutput,
} from '../ai/prompts/databrowser-filter-extend';
import {
  outputSchema as explainRowSchema,
  systemPrompt as explainRowSys,
  userPrompt as explainRowUser,
  type ExplainRowInput,
  type ExplainRowOutput,
} from '../ai/prompts/databrowser-explain-row';

// Fire-and-forget prompt log (mirrors the contextual-help pattern).
function logPrompt(
  ctx: RequestContext,
  entry: { feature: string; surface: string; model: string; inputTokens: number; outputTokens: number; durationMs: number; status: 'ok' | 'error' },
): void {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: entry.feature,
        surface: entry.surface,
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'ai: prompt log write failed'));
}

function tryExtractJson(text: string): unknown | null {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fence?.[1] ?? trimmed).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function aclOrThrow(roles: string[]): Promise<void> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }
}

export async function nlFilter(
  ctx: RequestContext,
  roles: string[],
  input: NlFilterInput,
): Promise<NlFilterOutput> {
  await aclOrThrow(roles);
  const allowedSet = new Set(input.allowedFields.map((f) => f.name));
  const t0 = Date.now();
  const result = await llm().complete({
    system: nlFilterSys,
    user: nlFilterUser(input),
    json: true,
    maxTokens: 600,
  });
  logPrompt(ctx, {
    feature: 'databrowser-nl-filter',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });

  const parsed = tryExtractJson(result.text);
  const validated = nlFilterSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');

  // Defence in depth — the prompt instructs the model not to invent fields,
  // but we strip anything that slips through.
  const safeGroups = validated.data.groups
    .map((g) => ({
      ...g,
      conditions: g.conditions.filter((c) => allowedSet.has(c.field)),
    }))
    .filter((g) => g.conditions.length > 0);
  return { groups: safeGroups };
}

export async function smartColumns(
  ctx: RequestContext,
  roles: string[],
  input: ColumnsSuggestionInput,
): Promise<ColumnsSuggestionOutput> {
  await aclOrThrow(roles);
  const allowedSet = new Set(input.allowedColumns.map((c) => c.key));
  const t0 = Date.now();
  const result = await llm().complete({
    system: columnsSys,
    user: columnsUser(input),
    json: true,
    maxTokens: 400,
  });
  logPrompt(ctx, {
    feature: 'databrowser-columns',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });

  const parsed = tryExtractJson(result.text);
  const validated = columnsSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');

  return {
    show: validated.data.show.filter((k) => allowedSet.has(k)),
    hide: validated.data.hide.filter((k) => allowedSet.has(k)),
    reason: validated.data.reason,
  };
}

export async function smartSort(
  ctx: RequestContext,
  roles: string[],
  input: SortSuggestionInput,
): Promise<SortSuggestionOutput> {
  await aclOrThrow(roles);
  const allowedSet = new Set(input.sortableColumns.map((c) => c.key));
  const t0 = Date.now();
  const result = await llm().complete({
    system: sortSys,
    user: sortUser(input),
    json: true,
    maxTokens: 200,
  });
  logPrompt(ctx, {
    feature: 'databrowser-sort',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });

  const parsed = tryExtractJson(result.text);
  const validated = sortSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');

  if (validated.data.field && !allowedSet.has(validated.data.field)) {
    return { field: null, dir: null, reason: 'invalid_field' };
  }
  return validated.data;
}

export async function summarize(
  ctx: RequestContext,
  roles: string[],
  input: SummaryInput,
): Promise<SummaryOutput> {
  await aclOrThrow(roles);
  const t0 = Date.now();
  const result = await llm().complete({
    system: summarySys,
    user: summaryUser(input),
    json: true,
    maxTokens: 250,
  });
  logPrompt(ctx, {
    feature: 'databrowser-summary',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });

  const parsed = tryExtractJson(result.text);
  const validated = summarySchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');
  return validated.data;
}

export async function suggestPresets(
  ctx: RequestContext,
  roles: string[],
  input: PresetsInput,
): Promise<PresetsOutput> {
  await aclOrThrow(roles);
  const t0 = Date.now();
  const result = await llm().complete({
    system: presetsSys,
    user: presetsUser(input),
    json: true,
    maxTokens: 500,
  });
  logPrompt(ctx, {
    feature: 'databrowser-presets',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });
  const parsed = tryExtractJson(result.text);
  const validated = presetsSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');
  return validated.data;
}

export async function suggestFilters(
  ctx: RequestContext,
  roles: string[],
  input: FilterSuggestionsInput & { module?: string },
): Promise<FilterSuggestionsOutput> {
  await aclOrThrow(roles);
  const t0 = Date.now();
  const result = await llm().complete({
    system: filterSuggestionsSys,
    user: filterSuggestionsUser(input),
    json: true,
    maxTokens: 400,
  });
  logPrompt(ctx, {
    feature: 'databrowser-filter-suggestions',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });
  const parsed = tryExtractJson(result.text);
  const validated = filterSuggestionsSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');
  return validated.data;
}

export async function suggestForEmpty(
  ctx: RequestContext,
  roles: string[],
  input: FilterSuggestionsInput & { module?: string },
): Promise<FilterSuggestionsOutput> {
  await aclOrThrow(roles);
  const t0 = Date.now();
  const result = await llm().complete({
    system: emptyStateSys,
    user: emptyStateUser(input),
    json: true,
    maxTokens: 400,
  });
  logPrompt(ctx, {
    feature: 'databrowser-empty-state',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });
  const parsed = tryExtractJson(result.text);
  const validated = emptyStateSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');
  return validated.data;
}

export async function extendFilter(
  ctx: RequestContext,
  roles: string[],
  input: FilterExtendInput & { module?: string },
): Promise<FilterExtendOutput> {
  await aclOrThrow(roles);
  const t0 = Date.now();
  const result = await llm().complete({
    system: filterExtendSys,
    user: filterExtendUser(input),
    json: true,
    maxTokens: 400,
  });
  logPrompt(ctx, {
    feature: 'databrowser-filter-extend',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });
  const parsed = tryExtractJson(result.text);
  const validated = filterExtendSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');
  return validated.data;
}

export async function explainRow(
  ctx: RequestContext,
  roles: string[],
  input: ExplainRowInput & { module?: string },
): Promise<ExplainRowOutput> {
  await aclOrThrow(roles);
  const t0 = Date.now();
  const result = await llm().complete({
    system: explainRowSys,
    user: explainRowUser(input),
    json: true,
    maxTokens: 500,
  });
  logPrompt(ctx, {
    feature: 'databrowser-explain-row',
    surface: 'web',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });
  const parsed = tryExtractJson(result.text);
  const validated = explainRowSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_response');
  return validated.data;
}
