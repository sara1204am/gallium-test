import type { RequestContext } from '../http/context';
import { llm } from '../ai/client';
import { getLangfuse } from '../ai/langfuse';

const LOCALE_NAMES: Record<string, string> = {
  es: 'Spanish', en: 'English', fr: 'French',
  pt: 'Portuguese', de: 'German', it: 'Italian', ar: 'Arabic (Modern Standard)',
};

function logPrompt(
  ctx: RequestContext,
  entry: {
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    durationMs: number;
    status: 'ok' | 'error';
    input?: string;
    output?: string;
  },
): void {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: entry.feature,
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'ai: prompt log write failed'));

  const lf = getLangfuse();
  if (lf) {
    const trace = lf.trace({
      name: entry.feature,
      userId: ctx.user?.id,
      metadata: { officeId: ctx.user?.officeIds?.[0], status: entry.status },
    });
    trace.generation({
      name: entry.feature,
      model: entry.model,
      input: entry.input,
      output: entry.output,
      usage: { promptTokens: entry.inputTokens, completionTokens: entry.outputTokens },
      endTime: new Date(),
      statusMessage: entry.status,
    });
    void lf.flushAsync().catch((err: unknown) => ctx.logger.warn({ err }, 'langfuse: flush failed'));
  }
}

export interface CatalogTranslateParams {
  text: string;
  sourceLang: string;
  targetLocales: string[];
  field: 'name' | 'description' | 'label';
  context?: string;
}

export async function catalogTranslateField(
  ctx: RequestContext,
  params: CatalogTranslateParams,
): Promise<Record<string, string>> {
  const targetDescriptions = params.targetLocales
    .map((l) => `"${l}" (${LOCALE_NAMES[l] ?? l})`)
    .join(', ');

  const fieldLabel = params.field === 'name' ? 'Name' : params.field === 'description' ? 'Description' : 'Label';
  const contextHint = params.context ? ` Context: ${params.context}.` : '';

  const system = `You are a professional multilingual translator for a business application.
Return ONLY a JSON object. Keys are locale codes, values are the translated string.
Preserve any placeholders like {count} or {name} verbatim.
Do not translate proper nouns like "Gallium".
Ensure translations sound natural in each target language.${contextHint}`;

  const user = `Translate the following ${fieldLabel} text from ${LOCALE_NAMES[params.sourceLang] ?? params.sourceLang} to these locales: ${targetDescriptions}.
Source text: ${params.text}
Return format: { "es": "...", "en": "...", ... }`;

  const t1 = Date.now();
  const result = await llm().complete({ system, user, json: true, maxTokens: 512 });
  logPrompt(ctx, {
    feature: 'catalog-translate',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t1,
    status: 'ok',
    input: user,
    output: result.text,
  });

  const parsed = tryExtractJson(result.text);
  if (!parsed || typeof parsed !== 'object') {
    ctx.logger.warn({ preview: result.text.slice(0, 200) }, 'catalog-ai.translate: non-JSON response');
    return {};
  }

  const translations: Record<string, string> = {};
  for (const locale of params.targetLocales) {
    const val = (parsed as Record<string, unknown>)[locale];
    if (typeof val === 'string') translations[locale] = val;
  }

  return translations;
}

export interface CatalogSuggestParams {
  field: 'name' | 'description' | 'label';
  lang: string;
  currentText?: string;
  context?: string;
  count: number;
}

export async function catalogSuggestText(
  ctx: RequestContext,
  params: CatalogSuggestParams,
): Promise<string[]> {
  const fieldLabel = params.field === 'name' ? 'Name' : params.field === 'description' ? 'Description' : 'Label';
  const langName = LOCALE_NAMES[params.lang] ?? params.lang;
  const contextHint = params.context ? ` Context: ${params.context}.` : '';

  const system = `You are a creative copywriting assistant for a business application.
Return ONLY a JSON array of strings with ${params.count} alternative suggestions.
Each suggestion should be distinct in tone or style but convey the same meaning.
Keep suggestions concise and professional.${contextHint}`;

  const user = `Generate ${params.count} alternative ${fieldLabel} suggestions in ${langName}.
${params.currentText ? `Original text: ${params.currentText}` : `Suggest a good ${fieldLabel.toLowerCase()} for a catalog entry.`}
Return format: ["suggestion 1", "suggestion 2", ...]`;

  const t1 = Date.now();
  const result = await llm().complete({ system, user, json: true, maxTokens: 512 });
  logPrompt(ctx, {
    feature: 'catalog-suggest',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t1,
    status: 'ok',
    input: user,
    output: result.text,
  });

  const parsed = tryExtractJson(result.text);
  if (!Array.isArray(parsed)) {
    ctx.logger.warn({ preview: result.text.slice(0, 200) }, 'catalog-ai.suggest: non-array response');
    return [];
  }

  return parsed.filter((s): s is string => typeof s === 'string').slice(0, params.count);
}

function tryExtractJson(text: string): unknown {
  const trimmed = text.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    try { return JSON.parse(trimmed.slice(start, end + 1)); } catch { /* fall through */ }
  }
  const arrStart = trimmed.indexOf('[');
  const arrEnd = trimmed.lastIndexOf(']');
  if (arrStart !== -1 && arrEnd !== -1 && arrEnd > arrStart) {
    try { return JSON.parse(trimmed.slice(arrStart, arrEnd + 1)); } catch { /* fall through */ }
  }
  try { return JSON.parse(trimmed); } catch { return null; }
}

// ─── Suggest catalog items ────────────────────────────────────────────────────

export interface CatalogSuggestItemsParams {
  catalogName: string;
  catalogDescription?: string | null;
  parentContext?: string | null;
  existingCodes: string[];
  targetLocales: string[];
  count: number;
}

export async function catalogSuggestItems(
  ctx: RequestContext,
  p: CatalogSuggestItemsParams,
): Promise<Array<{ code: string; labels: Record<string, string> }>> {
  const localeList = p.targetLocales
    .map((l) => `${l} (${LOCALE_NAMES[l] ?? l})`)
    .join(', ');

  const parentHint = p.parentContext ? `\n${p.parentContext}` : '\nThese are root-level entries.';

  const existingHint =
    p.existingCodes.length > 0
      ? `\nAvoid duplicating these existing codes: ${p.existingCodes.slice(0, 40).join(', ')}.`
      : '';

  const descriptionHint = p.catalogDescription
    ? ` (${p.catalogDescription})`
    : '';

  const system = `You are a business catalog content assistant.
Return ONLY a JSON array. Each element must be an object with:
  - "code": a kebab-case ASCII machine key (lowercase letters, digits, and hyphens only)
  - "labels": an object with one translated label per requested locale
No prose, no markdown, no code fences.`;

  const user = `Suggest ${p.count} new entries for the catalog "${p.catalogName}"${descriptionHint}.${parentHint}${existingHint}

For each suggestion provide:
- a kebab-case "code" (lowercase ASCII, hyphens only)
- a "labels" object with one label per language: ${localeList}

Example format: [{"code":"foo-bar","labels":{"en":"Foo Bar","es":"Foo Bar"}}]`;

  const t1 = Date.now();
  const result = await llm().complete({ system, user, json: true, maxTokens: 1500 });
  logPrompt(ctx, {
    feature: 'catalog-suggest-items',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t1,
    status: 'ok',
    input: user,
    output: result.text,
  });

  const parsed = tryExtractJson(result.text);
  if (!Array.isArray(parsed)) {
    ctx.logger.warn({ preview: result.text.slice(0, 200) }, 'catalog-ai.suggest-items: non-array response');
    return [];
  }

  return parsed
    .filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object')
    .map((entry) => {
      const rawCode = typeof entry['code'] === 'string' ? entry['code'] : String(entry['code'] ?? '');
      const code = rawCode.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
      const rawLabels = entry['labels'];
      const labels: Record<string, string> =
        rawLabels !== null && typeof rawLabels === 'object' && !Array.isArray(rawLabels)
          ? Object.fromEntries(
              Object.entries(rawLabels as Record<string, unknown>)
                .filter(([, v]) => typeof v === 'string')
                .map(([k, v]) => [k, v as string]),
            )
          : {};
      return { code, labels };
    })
    .filter((entry) => entry.code.length > 0)
    .slice(0, p.count);
}

// ─── Sort catalog items ───────────────────────────────────────────────────────

export interface CatalogSortItemsParams {
  catalogName: string;
  catalogDescription?: string | null;
  items: Array<{ id: string; code: string; label: string }>;
  hint?: string | null;
}

export async function catalogSortItems(
  ctx: RequestContext,
  p: CatalogSortItemsParams,
): Promise<string[]> {
  if (p.items.length === 0) return [];

  const descriptionHint = p.catalogDescription ? ` (${p.catalogDescription})` : '';

  const hintLine = p.hint
    ? `Hint: ${p.hint}`
    : 'Use the most natural human ordering — chronological for processes, geographic for regions, popularity for retail, alphabetical otherwise.';

  const list = p.items.map((i) => ({ id: i.id, code: i.code, label: i.label }));

  const system = `You are a catalog ordering assistant.
Return ONLY a JSON array of item ids in the desired sort order. Include every id exactly once.
No prose, no markdown, no code fences.`;

  const user = `Sort these catalog entries in the most logical/natural order for the catalog named "${p.catalogName}"${descriptionHint}.
${hintLine}

Items:
${JSON.stringify(list, null, 2)}

Respond with ONLY a JSON array of item ids in the new desired order, including every id exactly once.
Example: ["id-1","id-2","id-3"]`;

  const t1 = Date.now();
  const result = await llm().complete({ system, user, json: true, maxTokens: 1500 });
  logPrompt(ctx, {
    feature: 'catalog-sort-items',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t1,
    status: 'ok',
    input: user,
    output: result.text,
  });

  const parsed = tryExtractJson(result.text);
  if (!Array.isArray(parsed)) {
    ctx.logger.warn({ preview: result.text.slice(0, 200) }, 'catalog-ai.sort-items: non-array response');
    return p.items.map((i) => i.id);
  }

  const inputIds = new Set(p.items.map((i) => i.id));
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const id of parsed) {
    if (typeof id === 'string' && inputIds.has(id) && !seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }

  // Append any ids the model omitted, in original input order
  for (const item of p.items) {
    if (!seen.has(item.id)) {
      ordered.push(item.id);
    }
  }

  return ordered;
}
