import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../../auth/acl';
import * as formRepo from '../../repositories/form.repository';
import type { RequestContext } from '../../http/context';

vi.mock('../../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../../repositories/form.repository', () => ({ findById: vi.fn() }));

// Capture the pivot-refresh enqueue so we can assert it fires (and never blocks).
const pivotAdd = vi.fn().mockResolvedValue(undefined);
vi.mock('../../queues/form-engine-pivot-refresh.queue', () => ({
  formEnginePivotRefreshQueue: { add: (...a: unknown[]) => pivotAdd(...a) },
}));

import { submitForm } from './submit.service';
import { ForbiddenError, NotFoundError, ValidationError } from '../../http/errors';

// A required text field + an optional one. Real `buildResponseSchema` (.strict)
// rejects missing required values AND unknown keys.
const requiredField = { name: 'fullName', type: 'text', key: 'fullName', required: true };

function makeForm(over: Record<string, unknown> = {}) {
  return {
    id: 'form-1',
    slug: 'intake',
    version: 2,
    fields: [requiredField],
    ...over,
  } as never;
}

type TxMocks = {
  form_response: { create: ReturnType<typeof vi.fn> };
  form_field_value: { createMany: ReturnType<typeof vi.fn> };
  unified_application_log: { create: ReturnType<typeof vi.fn> };
};

function makeCtx(txImpl?: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>): RequestContext {
  const created = { id: 'resp-1', submittedAt: new Date('2026-01-01T00:00:00Z') };
  const tx = {
    form_response: { create: vi.fn().mockResolvedValue(created) },
    form_field_value: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    unified_application_log: { create: vi.fn().mockResolvedValue({}) },
  };
  return {
    requestId: 'req',
    ip: '10.0.0.1',
    prisma: {
      $transaction: txImpl ?? ((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      __tx: tx,
    },
    logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
    user: { id: 'u1', roles: ['staff'] },
  } as unknown as RequestContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

describe('submit.service — submitForm', () => {
  it('throws NotFoundError when the form is missing', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(null);
    await expect(submitForm(makeCtx(), 'u1', { formId: 'x', values: {} })).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'form_not_found',
    });
  });

  it('throws ForbiddenError when write access is denied', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      submitForm(makeCtx(), 'u1', { formId: 'form-1', values: { fullName: 'Ana' } }),
    ).rejects.toMatchObject({ constructor: ForbiddenError, code: 'form_submit_denied' });
    expect(acl.enforce).toHaveBeenCalledWith(['staff'], 'form:intake', 'write');
  });

  it('throws ValidationError when a required field is missing', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    await expect(
      submitForm(makeCtx(), 'u1', { formId: 'form-1', values: {} }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws ValidationError on an unknown (strict) field', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    await expect(
      submitForm(makeCtx(), 'u1', { formId: 'form-1', values: { fullName: 'Ana', rogue: 1 } }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  // ponytail: a cross-field-rule failure isn't reachable from a unit test here —
  // `readCrossFieldRules` only reads the `__crossField` marker when `form.fields`
  // is a non-array object envelope, but `parseFields` (and thus the Zod schema)
  // only sees fields when `form.fields` is an array. The two paths are mutually
  // exclusive on the same column, so no input both validates AND trips a rule.

  it('persists response + index rows + audit log and returns the result DTO', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    const ctx = makeCtx();
    const result = await submitForm(ctx, 'u1', {
      formId: 'form-1',
      values: { fullName: 'Ana' },
      recordId: 'b1',
      recordModel: 'beneficiary',
    });
    expect(result).toEqual({ id: 'resp-1', submittedAt: '2026-01-01T00:00:00.000Z', schemaVersion: 2 });

    const tx = (ctx.prisma as unknown as { __tx: TxMocks }).__tx;
    expect(tx.form_response.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          formDefinitionId: 'form-1',
          userId: 'u1',
          status: 'submitted',
          schemaVersion: 2,
          recordId: 'b1',
          recordModel: 'beneficiary',
        }),
      }),
    );
    expect(tx.form_field_value.createMany).toHaveBeenCalled();
    expect(tx.unified_application_log.create).toHaveBeenCalled();
  });

  it('skips the index insert when no values flatten to index rows', async () => {
    // Optional-only field, omitted → flattenForIndexing yields nothing.
    vi.mocked(formRepo.findById).mockResolvedValue(
      makeForm({ fields: [{ name: 'note', type: 'text', key: 'note' }] }),
    );
    const ctx = makeCtx();
    await submitForm(ctx, 'u1', { formId: 'form-1', values: {} });
    const tx = (ctx.prisma as unknown as { __tx: TxMocks }).__tx;
    expect(tx.form_field_value.createMany).not.toHaveBeenCalled();
  });

  it('enqueues a debounced pivot refresh and swallows enqueue errors', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    pivotAdd.mockRejectedValueOnce(new Error('redis down'));
    await expect(
      submitForm(makeCtx(), 'u1', { formId: 'form-1', values: { fullName: 'Ana' } }),
    ).resolves.toMatchObject({ id: 'resp-1' });
    expect(pivotAdd).toHaveBeenCalledWith(
      'refresh',
      { formDefinitionId: 'form-1', formSlug: 'intake' },
      expect.objectContaining({ jobId: 'pivot-intake' }),
    );
  });

  it('accepts a null userId (anonymous authenticated path)', async () => {
    vi.mocked(formRepo.findById).mockResolvedValue(makeForm());
    const ctx = makeCtx();
    await expect(
      submitForm(ctx, null, { formId: 'form-1', values: { fullName: 'Ana' } }),
    ).resolves.toMatchObject({ id: 'resp-1' });
  });
});
