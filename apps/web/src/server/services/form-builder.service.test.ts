import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import * as acl from '../auth/acl';
import * as llmClient from '../ai/client';
import * as repo from '../repositories/form-builder.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../ai/client', () => ({
  llm: vi.fn(),
}));

// Mock @ga10/shared DSL utilities
vi.mock('@ga10/shared', () => {
  class ParseError extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = 'ParseError';
    }
  }
  return {
    parse: vi.fn(),
    collectRefs: vi.fn(),
    detectCycle: vi.fn(),
    ParseError,
  };
});

vi.mock('../repositories/form-builder.repository', () => ({
  findBySlugWithEverything: vi.fn(),
  updateFormFields: vi.fn(),
  snapshotVersion: vi.fn(),
  listVersions: vi.fn(),
  findVersion: vi.fn(),
  getFieldConfig: vi.fn(),
  upsertFieldConfig: vi.fn(),
  listOverrides: vi.fn(),
  upsertOverride: vi.fn(),
  upsertRelation: vi.fn(),
}));

vi.mock('../ai/prompts/fb-v3a-calc', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn(() => 'usr'),
  responseSchema: { safeParse: vi.fn() },
}));

vi.mock('../ai/prompts/fb-v3a-validation', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn(() => 'usr'),
  responseSchema: { safeParse: vi.fn() },
}));

vi.mock('../ai/prompts/fb-v3a-dep', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn(() => 'usr'),
  responseSchema: { safeParse: vi.fn() },
}));

vi.mock('../ai/prompts/fb-v3b-tests', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn(() => 'usr'),
  responseSchema: { safeParse: vi.fn() },
}));

vi.mock('../ai/prompts/fb-v3b-explanation', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn(() => 'usr'),
  responseSchema: { safeParse: vi.fn() },
}));

import {
  getFormBuilderState,
  updateForm,
  saveFieldConfig,
  suggestFieldBlock,
  generateFieldTests,
  generateFieldExplanation,
} from './form-builder.service';
import { ForbiddenError, NotFoundError, ValidationError, BadRequestError } from '../http/errors';
import { parse as parseDsl, collectRefs, detectCycle, ParseError } from '@ga10/shared';
import * as calcPrompt from '../ai/prompts/fb-v3a-calc';
import * as testsPrompt from '../ai/prompts/fb-v3b-tests';
import * as explainPrompt from '../ai/prompts/fb-v3b-explanation';

const mockComplete = vi.fn();

const prisma = {
  form_definition: { findFirst: vi.fn(), update: vi.fn() },
  form_definition_h: { create: vi.fn() },
  form_field_config: { findMany: vi.fn(), findUnique: vi.fn() },
  ai_prompt_log: { create: vi.fn().mockReturnValue(Promise.resolve()) },
  $transaction: vi.fn(),
};

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: prisma as unknown as PrismaClient,
  prismaReplica: {} as never,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const fakeForm = {
  id: 'fd1',
  slug: 'my-form',
  name: 'My Form',
  description: null,
  version: 2,
  fields: [{ name: 'age', type: 'number', label: 'Age' }, { name: 'name', type: 'text', label: 'Name' }],
  status: 'active',
  createdAt: new Date(),
  fieldConfigs: [],
  relations: [],
  softDelete: false,
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(llmClient.llm).mockReturnValue({ complete: mockComplete } as never);
  mockComplete.mockReset();

  vi.mocked(repo.findBySlugWithEverything).mockReset();
  vi.mocked(repo.getFieldConfig).mockReset();
  vi.mocked(repo.upsertFieldConfig).mockReset();

  vi.mocked(prisma.form_definition.findFirst).mockReset();
  vi.mocked(prisma.form_field_config.findMany).mockReset();
  vi.mocked(prisma.$transaction as ReturnType<typeof vi.fn>).mockReset();

  vi.mocked(parseDsl).mockReset();
  vi.mocked(collectRefs).mockReset();
  vi.mocked(detectCycle).mockReset();
  vi.mocked(calcPrompt.responseSchema.safeParse).mockReset();
  vi.mocked(testsPrompt.responseSchema.safeParse).mockReset();
  vi.mocked(explainPrompt.responseSchema.safeParse).mockReset();

  // Default: parse succeeds and returns an empty AST
  vi.mocked(parseDsl).mockReturnValue({} as never);
  vi.mocked(collectRefs).mockReturnValue(new Set() as never);
  vi.mocked(detectCycle).mockReturnValue(null as never);
});

// ─── getFormBuilderState ──────────────────────────────────────────────────────

describe('form-builder.service — getFormBuilderState', () => {
  it('throws ForbiddenError when ACL denies read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getFormBuilderState(ctx, ['viewer'], 'my-form')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when form not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findBySlugWithEverything).mockResolvedValue(null as never);

    await expect(getFormBuilderState(ctx, ['admin'], 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns form when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findBySlugWithEverything).mockResolvedValue(fakeForm as never);

    const result = await getFormBuilderState(ctx, ['admin'], 'my-form');

    expect(result).toMatchObject({ id: 'fd1', slug: 'my-form' });
  });
});

// ─── updateForm ───────────────────────────────────────────────────────────────

describe('form-builder.service — updateForm', () => {
  const updateInput = {
    fields: [{ name: 'age', type: 'number', label: 'Age' }],
    name: 'Updated Form',
    description: 'desc',
  };

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(updateForm(ctx, ['viewer'], 'my-form', updateInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when form not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(null as never);

    await expect(updateForm(ctx, ['admin'], 'missing', updateInput)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ValidationError on duplicate field names', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(fakeForm as never);

    const dupInput = {
      fields: [{ name: 'age', type: 'number', label: 'Age' }, { name: 'age', type: 'text', label: 'Also Age' }],
    };

    await expect(updateForm(ctx, ['admin'], 'my-form', dupInput)).rejects.toBeInstanceOf(ValidationError);
  });

  it('calls transaction and updates form on valid input', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(fakeForm as never);

    const updated = { id: 'fd1', slug: 'my-form', version: 3, fields: updateInput.fields };
    vi.mocked(prisma.$transaction as ReturnType<typeof vi.fn>).mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        form_definition_h: { create: vi.fn().mockResolvedValue({}) },
        form_definition: { update: vi.fn().mockResolvedValue(updated) },
      };
      return fn(tx);
    });

    const result = await updateForm(ctx, ['admin'], 'my-form', updateInput);
    expect(result).toMatchObject({ id: 'fd1', version: 3 });
  });
});

// ─── saveFieldConfig ──────────────────────────────────────────────────────────

describe('form-builder.service — saveFieldConfig', () => {
  const formWithFields = { ...fakeForm, id: 'fd1', fields: [{ name: 'total', type: 'number', label: 'Total' }, { name: 'qty', type: 'number', label: 'Qty' }] };

  beforeEach(() => {
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(formWithFields as never);
    vi.mocked(prisma.form_field_config.findMany).mockResolvedValue([] as never);
  });

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      saveFieldConfig(ctx, ['viewer'], 'my-form', 'total', { blocks: {} }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ValidationError for invalid DSL expression in calc block', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // parse throws ParseError for invalid expr
    vi.mocked(parseDsl).mockImplementation(() => { throw new ParseError('unexpected token', 0); });

    await expect(
      saveFieldConfig(ctx, ['admin'], 'my-form', 'total', {
        blocks: { calc: { expr: '1 +', watches: ['qty'], readOnly: false } },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws ValidationError for catastrophic ReDoS pattern in mask block', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);

    // (a+)+? triggers REDOS_PATTERNS[0]: nested quantifier construct
    await expect(
      saveFieldConfig(ctx, ['admin'], 'my-form', 'total', {
        blocks: { mask: { pattern: '(a+)+?', stripOnSubmit: false } },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws ValidationError when calc watches is missing a referenced field', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // parse succeeds but collectRefs returns a ref that is not in watches
    vi.mocked(parseDsl).mockReturnValue({} as never);
    vi.mocked(collectRefs).mockReturnValue(new Set(['qty']) as never);

    await expect(
      saveFieldConfig(ctx, ['admin'], 'my-form', 'total', {
        blocks: { calc: { expr: '{qty}', watches: [], readOnly: false } }, // watches empty — qty not listed
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('saves successfully with valid empty blocks (no DSL)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.upsertFieldConfig).mockResolvedValue({ id: 'cfg1', fieldName: 'total', updatedAt: Date.now() } as never);

    const result = await saveFieldConfig(ctx, ['admin'], 'my-form', 'total', { blocks: {} });

    expect(repo.upsertFieldConfig).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ fieldName: 'total' });
  });

  it('saves successfully when calc has valid expr and watches match refs', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(parseDsl).mockReturnValue({} as never);
    vi.mocked(collectRefs).mockReturnValue(new Set(['qty']) as never);
    vi.mocked(detectCycle).mockReturnValue(null as never);
    vi.mocked(repo.upsertFieldConfig).mockResolvedValue({ id: 'cfg1', fieldName: 'total', updatedAt: Date.now() } as never);

    const result = await saveFieldConfig(ctx, ['admin'], 'my-form', 'total', {
      blocks: { calc: { expr: '{qty}', watches: ['qty'], readOnly: false } },
    });

    expect(result).toMatchObject({ fieldName: 'total' });
  });
});

// ─── suggestFieldBlock ────────────────────────────────────────────────────────

describe('form-builder.service — suggestFieldBlock', () => {
  const suggestInput = { block: 'calc' as const, intent: 'sum qty * price' };

  beforeEach(() => {
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(fakeForm as never);
  });

  it('throws ForbiddenError when form update ACL denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      suggestFieldBlock(ctx, ['viewer'], 'my-form', 'age', suggestInput),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when ai read ACL denied', async () => {
    // first enforce (form update) → allowed; second (ai read) → denied
    vi.mocked(acl.enforce).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(
      suggestFieldBlock(ctx, ['admin'], 'my-form', 'age', suggestInput),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws BadRequestError when LLM returns bad JSON for calc block', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    mockComplete.mockResolvedValue({ text: 'not json', model: 'gpt', usage: { inputTokens: 0, outputTokens: 0 } });
    vi.mocked(calcPrompt.responseSchema.safeParse).mockReturnValue({ success: false } as never);

    await expect(
      suggestFieldBlock(ctx, ['admin'], 'my-form', 'age', suggestInput),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('returns suggestion when LLM returns valid calc block', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    mockComplete.mockResolvedValue({
      text: '{"expr": "{name}", "watches": ["name"]}',
      model: 'gpt',
      usage: { inputTokens: 10, outputTokens: 20 },
    });
    vi.mocked(calcPrompt.responseSchema.safeParse).mockReturnValue({
      success: true,
      data: { expr: '{name}', watches: ['name'] },
    } as never);
    vi.mocked(parseDsl).mockReturnValue({} as never);

    const result = await suggestFieldBlock(ctx, ['admin'], 'my-form', 'age', suggestInput);

    expect(result).toMatchObject({ block: 'calc', suggestion: { expr: '{name}' } });
  });
});

// ─── generateFieldTests ───────────────────────────────────────────────────────

describe('form-builder.service — generateFieldTests', () => {
  const testsInput = { language: 'en' as const };
  const formWithValidation = {
    ...fakeForm,
    id: 'fd1',
    fields: [{ name: 'age', type: 'number', label: 'Age' }],
  };

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      generateFieldTests(ctx, ['viewer'], 'my-form', 'age', testsInput),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when form not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(null as never);

    await expect(
      generateFieldTests(ctx, ['admin'], 'missing', 'age', testsInput),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns empty tests array when no validation rules exist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(formWithValidation as never);
    vi.mocked(repo.getFieldConfig).mockResolvedValue({ blocksJson: {} } as never);

    const result = await generateFieldTests(ctx, ['admin'], 'my-form', 'age', testsInput);
    expect(result).toEqual({ tests: [] });
  });

  it('returns tests from LLM when validation rules exist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(formWithValidation as never);
    vi.mocked(repo.getFieldConfig).mockResolvedValue({
      blocksJson: {
        validation: [{ expr: '{age} > 0', message: 'Must be positive', severity: 'error' }],
      },
    } as never);
    mockComplete.mockResolvedValue({ text: '{"tests":[{"description":"positive","input":1,"expect":"pass"}]}', model: 'gpt', usage: { inputTokens: 5, outputTokens: 10 } });
    vi.mocked(testsPrompt.responseSchema.safeParse).mockReturnValue({
      success: true,
      data: { tests: [{ description: 'positive', input: 1, expect: 'pass' }] },
    } as never);

    const result = await generateFieldTests(ctx, ['admin'], 'my-form', 'age', testsInput);
    expect(result.tests).toHaveLength(1);
  });
});

// ─── generateFieldExplanation ─────────────────────────────────────────────────

describe('form-builder.service — generateFieldExplanation', () => {
  const explainInput = { language: 'en' as const };
  const formForExplain = {
    ...fakeForm,
    id: 'fd1',
    name: 'My Form',
    fields: [{ name: 'age', type: 'number', label: 'Age' }],
  };

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      generateFieldExplanation(ctx, ['viewer'], 'my-form', 'age', explainInput),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when form not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(null as never);

    await expect(
      generateFieldExplanation(ctx, ['admin'], 'missing', 'age', explainInput),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws NotFoundError when field not found in form', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(formForExplain as never);

    await expect(
      generateFieldExplanation(ctx, ['admin'], 'my-form', 'nonexistent', explainInput),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns explanation text from LLM', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(formForExplain as never);
    vi.mocked(repo.getFieldConfig).mockResolvedValue({ blocksJson: {} } as never);
    vi.mocked(repo.upsertFieldConfig).mockResolvedValue({ id: 'cfg1', fieldName: 'age', updatedAt: Date.now() } as never);
    mockComplete.mockResolvedValue({ text: '{"text":"Enter your age"}', model: 'gpt', usage: { inputTokens: 5, outputTokens: 10 } });
    vi.mocked(explainPrompt.responseSchema.safeParse).mockReturnValue({
      success: true,
      data: { text: 'Enter your age' },
    } as never);

    const result = await generateFieldExplanation(ctx, ['admin'], 'my-form', 'age', explainInput);
    expect(result).toEqual({ text: 'Enter your age' });
  });
});
