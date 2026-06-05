// Five CRITICAL entities — sync apply behaviour.
//
// SYN-006: a child op (formResponse/bfa/dms) whose parent beneficiary is missing
// or soft-deleted is dropped with reason `parent_not_found` + an
// `op_dead_due_to_parent` telemetry row.
//
// REG-002..005: the per-entity apply paths.
//   - formResponse  → append-only amendments (create + update)
//   - bfa           → parent_not_found drop
//   - dms           → PENDING_UPLOAD on create
//   - consent       → idempotent dedupe (already_applied) on duplicate accept
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../http/context';
import { applyOp, type SyncOp } from './sync.service';
import { DMS_PENDING_UPLOAD } from './sync-dms.service';

const deps = { authorId: 'u1', roles: [], officeIds: ['*'] };

// ─── SYN-006 cascade (parent_not_found) ───────────────────────────────────────

interface CascadeTx {
  sync_op_log: { create: ReturnType<typeof vi.fn> };
  sync_telemetry_event: { create: ReturnType<typeof vi.fn> };
}

function makeCascadeCtx(parent: { softDelete: boolean } | null) {
  const tx: CascadeTx = {
    sync_op_log: { create: vi.fn().mockResolvedValue({}) },
    sync_telemetry_event: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
    beneficiary: { findUnique: vi.fn().mockResolvedValue(parent) },
    $transaction: vi.fn(async (fn: (t: CascadeTx) => unknown) => fn(tx)),
  };
  return { ctx: { prisma } as unknown as RequestContext, prisma, tx };
}

function childOp(overrides: Partial<SyncOp> = {}): SyncOp {
  return {
    opId: 'op-aaaaaaaa',
    entityType: 'formResponse',
    entityId: 'fr-1',
    kind: 'create',
    fields: { beneficiaryId: 'ben-missing', formDefinitionId: 'fd-1', values: {} },
    baseVersion: null,
    authorId: 'u1',
    authoredAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('SYN-006 parent_not_found', () => {
  it('drops a formResponse whose parent beneficiary does not exist', async () => {
    const { ctx, prisma, tx } = makeCascadeCtx(null);
    const outcome = await applyOp(ctx, deps, childOp());
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'parent_not_found', entityId: 'fr-1' });
    expect(prisma.beneficiary.findUnique).toHaveBeenCalledWith({
      where: { id: 'ben-missing' },
      select: { softDelete: true },
    });
    expect(tx.sync_op_log.create).toHaveBeenCalledTimes(1);
    expect(tx.sync_telemetry_event.create).toHaveBeenCalledTimes(1);
    const eventArg = tx.sync_telemetry_event.create.mock.calls[0]?.[0] as { data: unknown };
    expect(eventArg.data).toMatchObject({
      event: 'op_dead_due_to_parent',
      entityType: 'formResponse',
    });
  });

  it('drops a formResponse whose parent beneficiary is soft-deleted', async () => {
    const { ctx } = makeCascadeCtx({ softDelete: true });
    const outcome = await applyOp(ctx, deps, childOp());
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'parent_not_found' });
  });

  it('does not run the parent check for a delete op', async () => {
    const { ctx, prisma } = makeCascadeCtx(null);
    // delete has no parent gate; formResponse delete falls through to apply,
    // where the (mocked) response is absent → dropped not_found.
    const localTx = {
      sync_op_log: { create: vi.fn().mockResolvedValue({}) },
      form_response: { findUnique: vi.fn().mockResolvedValue(null) },
      form_response_amendment: {},
    };
    prisma.$transaction = vi.fn(async (fn: (t: unknown) => unknown) => fn(localTx));
    const outcome = await applyOp(ctx, deps, childOp({ kind: 'delete', fields: {} }));
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'not_found' });
    expect(prisma.beneficiary.findUnique).not.toHaveBeenCalled();
  });
});

// ─── REG-002 formResponse amendments ──────────────────────────────────────────

describe('REG-002 formResponse apply', () => {
  it('create writes a form_response row AND a v1 amendment with the diff', async () => {
    const tx = {
      sync_op_log: { create: vi.fn().mockResolvedValue({}) },
      form_response: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'fr-1' }),
      },
      form_response_amendment: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
      beneficiary: { findUnique: vi.fn().mockResolvedValue({ softDelete: false }) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    };
    const ctx = { prisma } as unknown as RequestContext;
    const outcome = await applyOp(
      ctx,
      deps,
      childOp({ fields: { beneficiaryId: 'ben-1', formDefinitionId: 'fd-1', values: { q1: 'a' } } }),
    );
    expect(outcome).toMatchObject({ result: 'applied', version: 1, entityId: 'fr-1' });
    expect(tx.form_response.create).toHaveBeenCalledTimes(1);
    expect(tx.form_response_amendment.create).toHaveBeenCalledTimes(1);
    const amendArg = tx.form_response_amendment.create.mock.calls[0]?.[0] as { data: { version: number; newValues: unknown } };
    expect(amendArg.data.version).toBe(1);
    expect(amendArg.data.newValues).toMatchObject({ q1: 'a' });
  });

  it('update appends a new amendment and re-materialises values atomically', async () => {
    const tx = {
      sync_op_log: { create: vi.fn().mockResolvedValue({}) },
      form_response: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'fr-1',
          formDefinitionId: 'fd-1',
          recordId: 'ben-1',
          recordModel: 'beneficiary',
          values: { q1: 'a' },
          status: 'submitted',
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      form_response_amendment: {
        findFirst: vi.fn().mockResolvedValue({ version: 1 }),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
      beneficiary: { findUnique: vi.fn().mockResolvedValue({ softDelete: false }) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    };
    const ctx = { prisma } as unknown as RequestContext;
    const outcome = await applyOp(
      ctx,
      deps,
      childOp({
        kind: 'update',
        fields: { beneficiaryId: 'ben-1', values: { q2: 'b' } },
        baseVersion: 1,
      }),
    );
    expect(outcome).toMatchObject({ result: 'applied', version: 2 });
    expect(tx.form_response_amendment.create).toHaveBeenCalledTimes(1);
    const amendArg = tx.form_response_amendment.create.mock.calls[0]?.[0] as { data: { version: number; newValues: Record<string, unknown> } };
    expect(amendArg.data.version).toBe(2);
    // Shallow merge: previous q1 retained, new q2 added.
    expect(amendArg.data.newValues).toMatchObject({ q1: 'a', q2: 'b' });
    expect(tx.form_response.update).toHaveBeenCalledTimes(1);
  });
});

// ─── REG-003 beneficiaryFormAssignment ────────────────────────────────────────

describe('REG-003 beneficiaryFormAssignment apply', () => {
  it('drops a bfa whose parent beneficiary does not exist (parent_not_found)', async () => {
    const tx = { sync_op_log: { create: vi.fn().mockResolvedValue({}) }, sync_telemetry_event: { create: vi.fn().mockResolvedValue({}) } };
    const prisma = {
      sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
      beneficiary: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    };
    const ctx = { prisma } as unknown as RequestContext;
    const outcome = await applyOp(ctx, deps, {
      opId: 'op-bfa00001',
      entityType: 'beneficiaryFormAssignment',
      entityId: 'bfa-1',
      kind: 'create',
      fields: { beneficiaryId: 'ben-missing', formDefinitionId: 'fd-1', status: 'pending' },
      baseVersion: null,
      authorId: 'u1',
      authoredAt: 1_700_000_000_000,
    });
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'parent_not_found' });
  });

  it('creates a bfa when the parent exists', async () => {
    const tx = {
      sync_op_log: { create: vi.fn().mockResolvedValue({}) },
      beneficiary_form_assignment: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
      beneficiary: { findUnique: vi.fn().mockResolvedValue({ softDelete: false }) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    };
    const ctx = { prisma } as unknown as RequestContext;
    const outcome = await applyOp(ctx, deps, {
      opId: 'op-bfa00002',
      entityType: 'beneficiaryFormAssignment',
      entityId: 'bfa-2',
      kind: 'create',
      fields: { beneficiaryId: 'ben-1', formDefinitionId: 'fd-1', status: 'pending' },
      baseVersion: null,
      authorId: 'u1',
      authoredAt: 1_700_000_000_000,
    });
    expect(outcome).toMatchObject({ result: 'applied', entityId: 'bfa-2' });
    expect(tx.beneficiary_form_assignment.create).toHaveBeenCalledTimes(1);
  });
});

// ─── REG-004 dms ──────────────────────────────────────────────────────────────

describe('REG-004 dms apply', () => {
  it('creates a dms row with parseStatus=PENDING_UPLOAD', async () => {
    const tx = {
      sync_op_log: { create: vi.fn().mockResolvedValue({}) },
      dms: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
      beneficiary: { findUnique: vi.fn().mockResolvedValue({ softDelete: false }) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    };
    const ctx = { prisma } as unknown as RequestContext;
    const outcome = await applyOp(ctx, deps, {
      opId: 'op-dms00001',
      entityType: 'dms',
      entityId: 'dms-1',
      kind: 'create',
      fields: {
        beneficiaryId: 'ben-1',
        fileName: 'passport.pdf',
        fileKey: 'default/beneficiary/ben-1/uuid-passport.pdf',
        fileMime: 'application/pdf',
        fileSize: 1024,
      },
      baseVersion: null,
      authorId: 'u1',
      authoredAt: 1_700_000_000_000,
    });
    expect(outcome).toMatchObject({ result: 'applied', entityId: 'dms-1' });
    const createArg = tx.dms.create.mock.calls[0]?.[0] as { data: { parseStatus: string } };
    expect(createArg.data.parseStatus).toBe(DMS_PENDING_UPLOAD);
  });
});

// ─── REG-005 subjectConsentAcceptance (idempotent) ────────────────────────────

describe('REG-005 subjectConsentAcceptance apply', () => {
  const consentOp = (entityId: string): SyncOp => ({
    opId: `op-c-${entityId}`,
    entityType: 'subjectConsentAcceptance',
    entityId,
    kind: 'create',
    fields: { subjectId: 's-1', model: 'beneficiary', agreementId: 'ag-1', translationId: 'tr-1' },
    baseVersion: null,
    authorId: 'u1',
    authoredAt: 1_700_000_000_000,
  });

  it('keeps one row; the second accept of the same identity is dropped already_applied', async () => {
    // First accept: no existing identity row → applied.
    const tx1 = {
      sync_op_log: { create: vi.fn().mockResolvedValue({}) },
      subject_consent_acceptance: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const prisma1 = {
      sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx1)),
    };
    const out1 = await applyOp({ prisma: prisma1 } as unknown as RequestContext, deps, consentOp('sca-1'));
    expect(out1).toMatchObject({ result: 'applied' });

    // Second accept (different op + entityId, same identity tuple) → dropped.
    const tx2 = {
      sync_op_log: { create: vi.fn().mockResolvedValue({}) },
      subject_consent_acceptance: {
        findFirst: vi.fn().mockResolvedValue({ id: 'sca-1' }),
        create: vi.fn(),
      },
    };
    const prisma2 = {
      sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx2)),
    };
    const out2 = await applyOp({ prisma: prisma2 } as unknown as RequestContext, deps, consentOp('sca-2'));
    expect(out2).toMatchObject({ result: 'dropped', reason: 'already_applied', entityId: 'sca-1' });
    expect(tx2.subject_consent_acceptance.create).not.toHaveBeenCalled();
  });
});

// ─── REG-006 read-only USEFUL entities reject writes ──────────────────────────

describe('REG-006 USEFUL read-only entities', () => {
  it('drops a write op for a read-only cache entity (library)', async () => {
    const prisma = {
      sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(),
    };
    const ctx = { prisma } as unknown as RequestContext;
    const outcome = await applyOp(ctx, deps, {
      opId: 'op-lib00001',
      // Cast: the wire schema forbids read-only types, but the service must
      // still fail-closed if one slips through (defence in depth).
      entityType: 'library' as unknown as SyncOp['entityType'],
      entityId: 'lib-1',
      kind: 'update',
      fields: { name: 'x' },
      baseVersion: null,
      authorId: 'u1',
      authoredAt: 1_700_000_000_000,
    });
    expect(outcome).toMatchObject({ result: 'dropped', entityId: 'lib-1' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
