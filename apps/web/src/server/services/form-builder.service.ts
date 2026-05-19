// Form Builder v3 base — service layer.
// Owns: form schema versioning, per-field block config, AI-assisted rule
// suggestion. All DSL expressions are parsed server-side before being saved;
// malformed input is rejected with ValidationError. See FORM_BUILDER_V3_DESIGN.md.

import type { RequestContext } from '../http/context';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import { collectRefs, detectCycle, parse as parseDsl, ParseError } from '@ga10/shared';
import type { FieldBlocks } from '@ga10/shared';
import * as repo from '../repositories/form-builder.repository';
import * as calcPrompt from '../ai/prompts/fb-v3a-calc';
import * as validPrompt from '../ai/prompts/fb-v3a-validation';
import * as depPrompt from '../ai/prompts/fb-v3a-dep';
import * as testsPrompt from '../ai/prompts/fb-v3b-tests';
import * as explainPrompt from '../ai/prompts/fb-v3b-explanation';
import type {
  FieldBlocksInput,
  GenerateExplainInput,
  GenerateTestsInput,
  SaveFieldConfigInput,
  SuggestBlockInput,
  UpdateFormInput,
} from '../http/schemas/form-builder';

interface FieldShape { name: string; type: string; label?: string }

// ─── helpers ─────────────────────────────────────────────────────────────────

function fieldsArrayFromJson(json: unknown): FieldShape[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((f) => {
    if (!f || typeof f !== 'object') return [];
    const obj = f as Record<string, unknown>;
    if (typeof obj.name !== 'string' || typeof obj.type !== 'string') return [];
    return [{ name: obj.name, type: obj.type, label: typeof obj.label === 'string' ? obj.label : undefined }];
  });
}

function assertExprValid(expr: string, ctx: string): void {
  try {
    parseDsl(expr);
  } catch (e) {
    if (e instanceof ParseError) {
      throw new ValidationError(`invalid_dsl_${ctx}: ${e.message}`);
    }
    throw e;
  }
}

/** Validate every DSL expression in a FieldBlocks payload. */
function validateBlocks(blocks: FieldBlocksInput, fieldName: string): void {
  if (blocks.calc) {
    assertExprValid(blocks.calc.expr, `calc(${fieldName})`);
    const refs = collectRefs(parseDsl(blocks.calc.expr));
    const watches = new Set(blocks.calc.watches);
    for (const ref of refs) {
      if (!watches.has(ref)) {
        throw new ValidationError(`unwatched_field_in_calc(${fieldName}): {${ref}} appears in expr but is missing from watches[]`);
      }
    }
  }
  if (blocks.validation) {
    for (let i = 0; i < blocks.validation.length; i++) {
      // biome-ignore lint/style/noNonNullAssertion: i < length
      assertExprValid(blocks.validation[i]!.expr, `validation[${i}](${fieldName})`);
    }
  }
  if (blocks.dependencyRule) {
    const { showWhen, disableWhen, requireWhen } = blocks.dependencyRule;
    if (showWhen) assertExprValid(showWhen, `showWhen(${fieldName})`);
    if (disableWhen) assertExprValid(disableWhen, `disableWhen(${fieldName})`);
    if (requireWhen) assertExprValid(requireWhen, `requireWhen(${fieldName})`);
  }
  // ReDoS guard on mask pattern
  if (blocks.mask) validateMaskPattern(blocks.mask.pattern);
}

/** Re-build the calc dep graph across all existing configs + the new one. */
async function assertNoCycles(
  ctx: RequestContext,
  formId: string,
  newFieldName: string,
  newBlocks: FieldBlocksInput,
): Promise<void> {
  const all = await ctx.prisma.form_field_config.findMany({
    where: { formDefinitionId: formId },
    select: { fieldName: true, blocksJson: true },
  });
  const deps = new Map<string, string[]>();
  for (const row of all) {
    if (row.fieldName === newFieldName) continue; // replace with new payload
    const blocks = row.blocksJson as unknown as FieldBlocks | null;
    if (blocks?.calc) deps.set(row.fieldName, blocks.calc.watches);
  }
  if (newBlocks.calc) deps.set(newFieldName, newBlocks.calc.watches);
  const cycle = detectCycle(deps);
  if (cycle) throw new ValidationError(`calc_cycle: ${cycle.join(' → ')}`);
}

// ─── ReDoS guard ─────────────────────────────────────────────────────────────

// Catastrophic backtracking patterns: nested quantifiers, overlapping alternations.
const REDOS_PATTERNS = [
  /(\([^)]*\)[+*?]\s*[+*?{])/,     // (x+)+ or (x*)? style
  /(\[[^\]]+\][+*?]\s*[+*?{])/,    // [a-z]++ style
  /(\{[\d,]+\}\s*\{[\d,]+\})/,     // {n,m}{n,m} double quantifier
];

function validateMaskPattern(pattern: string): void {
  if (pattern.length > 100) {
    throw new ValidationError('mask_pattern_too_long: max 100 characters');
  }
  // Guard against ReDoS-prone constructs if someone passes a regex-like pattern
  for (const re of REDOS_PATTERNS) {
    if (re.test(pattern)) {
      throw new ValidationError('mask_pattern_redos_risk: pattern contains potentially catastrophic construct');
    }
  }
}

// ─── PII auto-detection ───────────────────────────────────────────────────────

const PII_HIGH = [/email/i, /phone/i, /\bssn\b/i, /national[_\s]?id/i, /passport/i, /credit[_\s]?card/i, /tax[_\s]?id/i, /\bdni\b/i, /\brut\b/i, /\bdob\b/i, /birth/i, /biometric/i];
const PII_MEDIUM = [/address/i, /salary/i, /income/i, /\bbank\b/i, /gender/i, /\brace\b/i, /religion/i, /health/i, /medical/i, /disability/i];

function detectPiiRisk(fieldName: string, fieldLabel?: string): 'high' | 'medium' | 'none' {
  const text = `${fieldName} ${fieldLabel ?? ''}`;
  if (PII_HIGH.some((r) => r.test(text))) return 'high';
  if (PII_MEDIUM.some((r) => r.test(text))) return 'medium';
  return 'none';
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

function logPrompt(ctx: RequestContext, entry: { feature: string; model: string; inputTokens: number; outputTokens: number; durationMs: number; status: 'ok' | 'error' }): void {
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
    .catch((err: unknown) => ctx.logger.warn({ err }, 'form-builder: prompt log write failed'));
}

// ─── public API ──────────────────────────────────────────────────────────────

export async function getFormBuilderState(
  ctx: RequestContext,
  roles: string[],
  slug: string,
) {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) {
    throw new ForbiddenError('form_read_denied');
  }
  const form = await repo.findBySlugWithEverything(ctx.prisma, slug);
  if (!form) throw new NotFoundError('form_not_found');
  return form;
}

export async function updateForm(
  ctx: RequestContext,
  roles: string[],
  slug: string,
  input: UpdateFormInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) {
    throw new ForbiddenError('form_update_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true, version: true, fields: true, name: true, description: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  // Server-side guard: every field name unique.
  const names = new Set<string>();
  for (const f of input.fields) {
    if (names.has(f.name)) throw new ValidationError(`duplicate_field_name: ${f.name}`);
    names.add(f.name);
  }

  const newVersion = form.version + 1;

  return ctx.prisma.$transaction(async (tx) => {
    // Snapshot CURRENT state into history before overwriting.
    await tx.form_definition_h.create({
      data: {
        formDefinitionId: form.id,
        version: form.version,
        schemaJson: {
          name: form.name,
          description: form.description,
          fields: form.fields ?? [],
        } as object,
        // biome-ignore lint/style/noNonNullAssertion: route handler ensures user is present
        createdBy: ctx.user!.id,
      },
    });

    return tx.form_definition.update({
      where: { id: form.id },
      data: {
        fields: input.fields as object,
        ...(input.name ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        version: newVersion,
        updatedAt: Date.now(),
      },
      select: { id: true, slug: true, version: true, fields: true, name: true, description: true },
    });
  });
}

export async function listFormVersions(
  ctx: RequestContext,
  roles: string[],
  slug: string,
) {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) {
    throw new ForbiddenError('form_read_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true },
  });
  if (!form) throw new NotFoundError('form_not_found');
  return repo.listVersions(ctx.prisma, form.id);
}

export async function rollbackForm(
  ctx: RequestContext,
  roles: string[],
  slug: string,
  version: number,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) {
    throw new ForbiddenError('form_update_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true, version: true, fields: true, name: true, description: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const snap = await repo.findVersion(ctx.prisma, form.id, version);
  if (!snap) throw new NotFoundError('version_not_found');

  const schema = snap.schemaJson as Record<string, unknown>;
  if (!schema || typeof schema !== 'object' || !Array.isArray(schema.fields)) {
    throw new BadRequestError('version_payload_invalid');
  }

  const newVersion = form.version + 1;

  return ctx.prisma.$transaction(async (tx) => {
    // Snapshot the state we're replacing.
    await tx.form_definition_h.create({
      data: {
        formDefinitionId: form.id,
        version: form.version,
        schemaJson: {
          name: form.name,
          description: form.description,
          fields: form.fields ?? [],
        } as object,
        // biome-ignore lint/style/noNonNullAssertion: route handler ensures user is present
        createdBy: ctx.user!.id,
      },
    });

    return tx.form_definition.update({
      where: { id: form.id },
      data: {
        fields: schema.fields as object,
        ...(typeof schema.name === 'string' ? { name: schema.name } : {}),
        ...(typeof schema.description === 'string' ? { description: schema.description } : {}),
        version: newVersion,
        updatedAt: Date.now(),
      },
      select: { id: true, slug: true, version: true, fields: true },
    });
  });
}

export async function getFieldConfig(
  ctx: RequestContext,
  roles: string[],
  slug: string,
  fieldName: string,
) {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) {
    throw new ForbiddenError('form_read_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true, fields: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const fields = fieldsArrayFromJson(form.fields);
  if (!fields.some((f) => f.name === fieldName)) {
    throw new NotFoundError('field_not_found');
  }

  const cfg = await repo.getFieldConfig(ctx.prisma, form.id, fieldName);
  return cfg ?? { fieldName, blocksJson: {}, nlJson: {}, meta: {} };
}

export async function saveFieldConfig(
  ctx: RequestContext,
  roles: string[],
  slug: string,
  fieldName: string,
  input: SaveFieldConfigInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) {
    throw new ForbiddenError('form_update_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true, fields: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const fields = fieldsArrayFromJson(form.fields);
  if (!fields.some((f) => f.name === fieldName)) {
    throw new NotFoundError('field_not_found');
  }

  validateBlocks(input.blocks, fieldName);
  await assertNoCycles(ctx, form.id, fieldName, input.blocks);

  const targetField = fields.find((f) => f.name === fieldName);
  const piiRisk = detectPiiRisk(fieldName, targetField?.label);
  const mergedMeta = { ...(input.meta ?? {}), piiRisk };

  return repo.upsertFieldConfig(ctx.prisma, {
    formDefinitionId: form.id,
    fieldName,
    blocksJson: input.blocks as object,
    nlJson: input.nl as object | undefined,
    meta: mergedMeta,
  });
}

// ─── AI suggest ──────────────────────────────────────────────────────────────

export async function suggestFieldBlock(
  ctx: RequestContext,
  roles: string[],
  slug: string,
  fieldName: string,
  input: SuggestBlockInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) {
    throw new ForbiddenError('form_update_denied');
  }
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true, slug: true, fields: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const allFields = fieldsArrayFromJson(form.fields);
  const target = allFields.find((f) => f.name === fieldName);
  if (!target) throw new NotFoundError('field_not_found');
  const others = allFields.filter((f) => f.name !== fieldName);

  const baseInput = {
    formCode: form.slug,
    fieldName: target.name,
    fieldLabel: target.label,
    fieldType: target.type,
    otherFields: others,
    intent: input.intent,
  };

  const t0 = Date.now();
  let result: { text: string; model: string; usage?: { inputTokens: number; outputTokens: number } };
  let feature: string;
  let validated: unknown;

  if (input.block === 'calc') {
    feature = 'fb-v3a-calc-suggest';
    result = await llm().complete({
      system: calcPrompt.systemPrompt,
      user: calcPrompt.userPrompt(baseInput),
      json: true,
      maxTokens: 400,
    });
    const parsed = tryExtractJson(result.text);
    const ok = calcPrompt.responseSchema.safeParse(parsed);
    if (!ok.success) throw new BadRequestError('ai_invalid_response');
    assertExprValid(ok.data.expr, 'calc(suggest)');
    validated = ok.data;
  } else if (input.block === 'validation') {
    feature = 'fb-v3a-validation-suggest';
    result = await llm().complete({
      system: validPrompt.systemPrompt,
      user: validPrompt.userPrompt({ ...baseInput, language: input.language }),
      json: true,
      maxTokens: 600,
    });
    const parsed = tryExtractJson(result.text);
    const ok = validPrompt.responseSchema.safeParse(parsed);
    if (!ok.success) throw new BadRequestError('ai_invalid_response');
    for (let i = 0; i < ok.data.rules.length; i++) {
      // biome-ignore lint/style/noNonNullAssertion: i < length
      assertExprValid(ok.data.rules[i]!.expr, `validation[${i}](suggest)`);
    }
    validated = ok.data;
  } else {
    feature = 'fb-v3a-dep-suggest';
    result = await llm().complete({
      system: depPrompt.systemPrompt,
      user: depPrompt.userPrompt(baseInput),
      json: true,
      maxTokens: 400,
    });
    const parsed = tryExtractJson(result.text);
    const ok = depPrompt.responseSchema.safeParse(parsed);
    if (!ok.success) throw new BadRequestError('ai_invalid_response');
    if (ok.data.showWhen) assertExprValid(ok.data.showWhen, 'showWhen(suggest)');
    if (ok.data.disableWhen) assertExprValid(ok.data.disableWhen, 'disableWhen(suggest)');
    if (ok.data.requireWhen) assertExprValid(ok.data.requireWhen, 'requireWhen(suggest)');
    validated = ok.data;
  }

  logPrompt(ctx, {
    feature,
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });

  return { block: input.block, suggestion: validated };
}

// ─── Auto-test generation ─────────────────────────────────────────────────────

export async function generateFieldTests(
  ctx: RequestContext,
  roles: string[],
  slug: string,
  fieldName: string,
  input: GenerateTestsInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) {
    throw new ForbiddenError('form_update_denied');
  }
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true, fields: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const fields = fieldsArrayFromJson(form.fields);
  const target = fields.find((f) => f.name === fieldName);
  if (!target) throw new NotFoundError('field_not_found');

  const cfg = await repo.getFieldConfig(ctx.prisma, form.id, fieldName);
  const blocks = cfg?.blocksJson as unknown as FieldBlocks | null;
  const validationRules = (blocks?.validation ?? []).map((r) => ({
    expr: r.expr,
    message: r.message,
    severity: r.severity,
  }));

  if (validationRules.length === 0) {
    return { tests: [] };
  }

  const t0 = Date.now();
  const result = await llm().complete({
    system: testsPrompt.systemPrompt,
    user: testsPrompt.userPrompt({
      fieldName: target.name,
      fieldLabel: target.label,
      fieldType: target.type,
      validationRules,
      language: input.language,
    }),
    json: true,
    maxTokens: 800,
  });

  const parsed = tryExtractJson(result.text);
  const ok = testsPrompt.responseSchema.safeParse(parsed);

  logPrompt(ctx, {
    feature: 'fb-v3b-generate-tests',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: ok.success ? 'ok' : 'error',
  });

  if (!ok.success) throw new BadRequestError('ai_invalid_response');
  return { tests: ok.data.tests };
}

// ─── Explanation generation ───────────────────────────────────────────────────

export async function generateFieldExplanation(
  ctx: RequestContext,
  roles: string[],
  slug: string,
  fieldName: string,
  input: GenerateExplainInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) {
    throw new ForbiddenError('form_update_denied');
  }
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true, name: true, fields: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const fields = fieldsArrayFromJson(form.fields);
  const target = fields.find((f) => f.name === fieldName);
  if (!target) throw new NotFoundError('field_not_found');

  const cfg = await repo.getFieldConfig(ctx.prisma, form.id, fieldName);
  const blocks = cfg?.blocksJson as unknown as FieldBlocks | null;

  const t0 = Date.now();
  const result = await llm().complete({
    system: explainPrompt.systemPrompt,
    user: explainPrompt.userPrompt({
      fieldName: target.name,
      fieldLabel: target.label,
      fieldType: target.type,
      required: false,
      validationRules: blocks?.validation?.map((r) => ({ message: r.message })),
      formName: form.name,
      language: input.language,
    }),
    json: true,
    maxTokens: 300,
  });

  const parsed = tryExtractJson(result.text);
  const ok = explainPrompt.responseSchema.safeParse(parsed);

  logPrompt(ctx, {
    feature: 'fb-v3b-generate-explanation',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: ok.success ? 'ok' : 'error',
  });

  if (!ok.success) throw new BadRequestError('ai_invalid_response');

  // Persist generated text back into the explanation block
  const existingBlocks = (blocks ?? {}) as FieldBlocks;
  await repo.upsertFieldConfig(ctx.prisma, {
    formDefinitionId: form.id,
    fieldName,
    blocksJson: {
      ...existingBlocks,
      explanation: {
        ...(existingBlocks.explanation ?? { auto: true }),
        text: ok.data.text,
        language: input.language ?? 'en',
      },
    } as object,
  });

  return { text: ok.data.text };
}

// ─── Field health dashboard ───────────────────────────────────────────────────

export type HealthStatus = 'healthy' | 'drifted' | 'pii_risk' | 'no_config';

export interface FieldHealth {
  fieldName: string;
  fieldType: string;
  status: HealthStatus;
  issues: string[];
  blocks: string[];
  piiRisk: 'high' | 'medium' | 'none';
}

export async function getFormFieldHealth(
  ctx: RequestContext,
  roles: string[],
  slug: string,
): Promise<{ fields: FieldHealth[] }> {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) {
    throw new ForbiddenError('form_read_denied');
  }
  const form = await ctx.prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: { id: true, fields: true, fieldConfigs: { select: { fieldName: true, blocksJson: true, meta: true } } },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const allFields = fieldsArrayFromJson(form.fields);
  const fieldNameSet = new Set(allFields.map((f) => f.name));
  const configMap = new Map(form.fieldConfigs.map((c) => [c.fieldName, c]));

  const healthRows: FieldHealth[] = allFields.map((f) => {
    const cfg = configMap.get(f.name);
    const issues: string[] = [];

    if (!cfg) {
      return {
        fieldName: f.name,
        fieldType: f.type,
        status: 'no_config' as const,
        issues: [],
        blocks: [],
        piiRisk: detectPiiRisk(f.name, f.label),
      };
    }

    const blocks = cfg.blocksJson as unknown as FieldBlocks | null ?? {};
    const meta = cfg.meta as Record<string, unknown>;
    const piiRisk = (meta.piiRisk as 'high' | 'medium' | 'none' | undefined) ?? detectPiiRisk(f.name, f.label);

    // Drift check: calc watches reference removed fields
    if (blocks.calc) {
      for (const watched of blocks.calc.watches) {
        if (!fieldNameSet.has(watched)) {
          issues.push(`calc watches removed field: "${watched}"`);
        }
      }
    }
    // Drift check: dependency rule refs
    if (blocks.dependencyRule) {
      for (const key of ['showWhen', 'disableWhen', 'requireWhen'] as const) {
        const expr = blocks.dependencyRule[key];
        if (!expr) continue;
        try {
          const refs = collectRefs(parseDsl(expr));
          for (const ref of refs) {
            if (!fieldNameSet.has(ref)) issues.push(`${key} references removed field: "${ref}"`);
          }
        } catch {
          issues.push(`${key} contains invalid DSL`);
        }
      }
    }
    // Drift check: enrichment watchField
    if (blocks.enrichment && !fieldNameSet.has(blocks.enrichment.watchField)) {
      issues.push(`enrichment.watchField references removed field: "${blocks.enrichment.watchField}"`);
    }

    const enabledBlocks = (Object.keys(blocks) as (keyof FieldBlocks)[]).filter((k) => blocks[k] !== undefined);

    const status: HealthStatus = issues.length > 0 ? 'drifted' : piiRisk !== 'none' ? 'pii_risk' : 'healthy';

    return { fieldName: f.name, fieldType: f.type, status, issues, blocks: enabledBlocks, piiRisk };
  });

  return { fields: healthRows };
}
