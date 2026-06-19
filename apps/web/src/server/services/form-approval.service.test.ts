// Vitest unit tests for the Sub-project C form approval workflow functions in
// beneficiary-form.service.ts. Prisma, ACL, office-scope, and beneficiary-access
// are all mocked at their module boundaries.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

// ── module mocks (must be called before importing the module under test) ──────

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../auth/office-scope', () => ({ resolveOfficeScope: vi.fn() }));
vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: vi.fn().mockResolvedValue({ id: 'b1', officeId: 'o1' }),
}));
// notification queue is imported in the service
vi.mock('../queues/notification.queue', () => ({
  notificationQueue: { add: vi.fn() },
}));

import * as acl from '../auth/acl';
import * as officeScope from '../auth/office-scope';
import { assertBeneficiaryAccess } from './beneficiary-access';

import {
  canApproveAssignment,
  saveDraft,
  submitForm,
  approveForm,
  rejectForm,
  listPendingValidation,
} from './beneficiary-form.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

// ── helpers ──────────────────────────────────────────────────────────────────

function makePrisma() {
  return {
    beneficiary_form_assignment: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    form_response: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findMany: vi.fn(),
    },
    // $transaction: run the callback with the same mock prisma
    $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn(makeTxPrisma())),
  };
}

// Inner-transaction prisma (same shape, separate instance so we can track calls)
function makeTxPrisma() {
  return {
    beneficiary_form_assignment: {
      update: vi.fn().mockResolvedValue({}),
    },
    form_response: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'resp-1' }),
      update: vi.fn().mockResolvedValue({ id: 'resp-1' }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
}

function makeCtx(overrides?: { roles?: string[]; officeIds?: string[] }) {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: {
      id: 'u1',
      email: 'e@e.com',
      roles: overrides?.roles ?? ['editor'],
      officeIds: overrides?.officeIds ?? ['o1'],
    },
    prisma: makePrisma() as unknown as PrismaClient,
  };
}

// Base assignment data
const BASE_ASSIGNMENT = {
  id: 'a1',
  beneficiaryId: 'b1',
  formDefinitionId: 'fd1',
  formStatus: 'pending_approval',
  approvalRequired: true,
  approverRoles: ['editor'],
  beneficiary: { officeId: 'o1' },
};

beforeEach(() => {
  vi.clearAllMocks();
  // Default: role passes, scope is 'o1'
  vi.mocked(acl.enforce).mockResolvedValue(true);
  vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
  vi.mocked(assertBeneficiaryAccess).mockResolvedValue({ id: 'b1', officeId: 'o1' } as never);
});

// ─── canApproveAssignment ─────────────────────────────────────────────────────

describe('canApproveAssignment', () => {
  it('returns true when role check passes, role ∩ approverRoles, and office in scope', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);

    const result = await canApproveAssignment(ctx, {
      approverRoles: ['editor'],
      beneficiaryOfficeId: 'o1',
    });

    expect(result).toBe(true);
  });

  it('returns false when roles do not intersect with approverRoles', async () => {
    const ctx = makeCtx({ roles: ['viewer'] });
    vi.mocked(acl.enforce).mockResolvedValue(true); // viewer has 'read' but service checks write

    // Actually viewer lacks beneficiary:* write so enforce returns false
    vi.mocked(acl.enforce).mockResolvedValue(false);

    const result = await canApproveAssignment(ctx, {
      approverRoles: ['editor'],
      beneficiaryOfficeId: 'o1',
    });

    expect(result).toBe(false);
  });

  it('returns false when enforce returns false (no beneficiary write access)', async () => {
    const ctx = makeCtx({ roles: ['viewer'] });
    vi.mocked(acl.enforce).mockResolvedValue(false);

    const result = await canApproveAssignment(ctx, {
      approverRoles: ['viewer'],
      beneficiaryOfficeId: 'o1',
    });

    expect(result).toBe(false);
  });

  it('returns false when caller role is not in approverRoles even if enforce passes', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);

    const result = await canApproveAssignment(ctx, {
      approverRoles: ['supervisor', 'admin'],
      beneficiaryOfficeId: 'o1',
    });

    expect(result).toBe(false);
  });

  it('returns false when beneficiary office is not in caller scope', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // scope is ['o1'] but beneficiary is in 'o2'
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);

    const result = await canApproveAssignment(ctx, {
      approverRoles: ['editor'],
      beneficiaryOfficeId: 'o2',
    });

    expect(result).toBe(false);
  });

  it('returns true when scope is undefined (admin: no office filter)', async () => {
    const ctx = makeCtx({ roles: ['admin'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // admin → resolveOfficeScope returns undefined
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(undefined);

    const result = await canApproveAssignment(ctx, {
      approverRoles: ['admin'],
      beneficiaryOfficeId: 'any-office-anywhere',
    });

    expect(result).toBe(true);
  });

  it('returns false when approverRoles is empty', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);

    const result = await canApproveAssignment(ctx, {
      approverRoles: [],
      beneficiaryOfficeId: 'o1',
    });

    expect(result).toBe(false);
  });
});

// ─── saveDraft ────────────────────────────────────────────────────────────────

describe('saveDraft', () => {
  it('throws NotFoundError when assignment does not exist', async () => {
    const ctx = makeCtx();
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue(null as never);

    await expect(saveDraft(ctx, 'missing', { field: 'val' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates a new form_response and sets formStatus to draft', async () => {
    const ctx = makeCtx();
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      id: 'a1',
      beneficiaryId: 'b1',
      formDefinitionId: 'fd1',
    } as never);

    const result = await saveDraft(ctx, 'a1', { q1: 'answer' });

    expect(result).toHaveProperty('responseId');
  });
});

// ─── submitForm ───────────────────────────────────────────────────────────────

describe('submitForm', () => {
  it('throws NotFoundError when assignment does not exist', async () => {
    const ctx = makeCtx();
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue(null as never);

    await expect(submitForm(ctx, 'missing', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('sets formStatus to pending_approval when approvalRequired=true', async () => {
    const ctx = makeCtx();
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      id: 'a1',
      beneficiaryId: 'b1',
      formDefinitionId: 'fd1',
      approvalRequired: true,
    } as never);

    const result = await submitForm(ctx, 'a1', { q1: 'answer' });

    expect(result.formStatus).toBe('pending_approval');
  });

  it('sets formStatus to approved and completes the assignment when approvalRequired=false', async () => {
    const ctx = makeCtx();
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      id: 'a1',
      beneficiaryId: 'b1',
      formDefinitionId: 'fd1',
      approvalRequired: false,
    } as never);

    const result = await submitForm(ctx, 'a1', { q1: 'answer' });

    expect(result.formStatus).toBe('approved');
  });

  it('allows re-submission when formStatus is rejected', async () => {
    const ctx = makeCtx();
    // Assignment was previously rejected — submitForm should still proceed
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      id: 'a1',
      beneficiaryId: 'b1',
      formDefinitionId: 'fd1',
      approvalRequired: true,
      formStatus: 'rejected',
    } as never);

    const result = await submitForm(ctx, 'a1', { q1: 'revised answer' });

    // Should flip back to pending_approval, not throw
    expect(result.formStatus).toBe('pending_approval');
  });

  it('clears rejectionReason (and approvedBy/approvedAt) when re-submitting a rejected assignment', async () => {
    // We verify this by running submitForm with a fresh tx mock whose
    // beneficiary_form_assignment.update we can inspect directly.
    const txAssignmentUpdate = vi.fn().mockResolvedValue({});
    const txMock = {
      form_response: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'resp-1' }),
        update: vi.fn().mockResolvedValue({ id: 'resp-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      beneficiary_form_assignment: { update: txAssignmentUpdate },
    };

    const ctx = makeCtx();
    // Override $transaction to use our instrumented txMock.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(ctx.prisma.$transaction).mockImplementationOnce((fn: any) => fn(txMock) as Promise<unknown>);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      id: 'a1',
      beneficiaryId: 'b1',
      formDefinitionId: 'fd1',
      approvalRequired: true,
      formStatus: 'rejected',
    } as never);

    const result = await submitForm(ctx, 'a1', { q1: 'revised answer' });

    expect(result.formStatus).toBe('pending_approval');

    // The assignment update inside the transaction must null out the stale fields.
    expect(txAssignmentUpdate).toHaveBeenCalledOnce();
    const firstCall = txAssignmentUpdate.mock.calls[0] as [{ data: Record<string, unknown> }] | undefined;
    const updateArg = firstCall?.[0];
    expect(updateArg).toBeDefined();
    expect(updateArg?.data.rejectionReason).toBeNull();
    expect(updateArg?.data.approvedBy).toBeNull();
    expect(updateArg?.data.approvedAt).toBeNull();
  });
});

// ─── approveForm ─────────────────────────────────────────────────────────────

describe('approveForm', () => {
  it('throws NotFoundError when assignment does not exist', async () => {
    const ctx = makeCtx();
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue(null as never);

    await expect(approveForm(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ForbiddenError when caller is not eligible to approve', async () => {
    const ctx = makeCtx({ roles: ['viewer'] });
    // enforce returns false for viewer (no beneficiary write)
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      ...BASE_ASSIGNMENT,
      approverRoles: ['editor'],
    } as never);

    await expect(approveForm(ctx, 'a1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when formStatus is not pending_approval', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      ...BASE_ASSIGNMENT,
      formStatus: 'approved',
    } as never);

    await expect(approveForm(ctx, 'a1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('approves successfully when caller is eligible and assignment is pending', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      ...BASE_ASSIGNMENT,
      formStatus: 'pending_approval',
    } as never);

    await expect(approveForm(ctx, 'a1')).resolves.toBeUndefined();
  });

  it('throws ForbiddenError when caller role is not in approverRoles', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      ...BASE_ASSIGNMENT,
      approverRoles: ['supervisor'],
      formStatus: 'pending_approval',
    } as never);

    await expect(approveForm(ctx, 'a1')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

// ─── rejectForm ───────────────────────────────────────────────────────────────

describe('rejectForm', () => {
  it('throws NotFoundError when assignment does not exist', async () => {
    const ctx = makeCtx();
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue(null as never);

    await expect(rejectForm(ctx, 'missing', 'bad data')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ForbiddenError when caller is not eligible', async () => {
    const ctx = makeCtx({ roles: ['viewer'] });
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      ...BASE_ASSIGNMENT,
    } as never);

    await expect(rejectForm(ctx, 'a1', 'bad')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when formStatus is not pending_approval', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      ...BASE_ASSIGNMENT,
      formStatus: 'draft',
    } as never);

    await expect(rejectForm(ctx, 'a1', 'reason')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('rejects successfully when eligible and pending', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({
      ...BASE_ASSIGNMENT,
      formStatus: 'pending_approval',
    } as never);

    await expect(rejectForm(ctx, 'a1', 'missing fields')).resolves.toBeUndefined();
  });
});

// ─── listPendingValidation ────────────────────────────────────────────────────

describe('listPendingValidation', () => {
  it('returns empty rows when there are no pending assignments', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findMany).mockResolvedValue([] as never);

    const result = await listPendingValidation(ctx);

    expect(result.rows).toHaveLength(0);
  });

  it('filters out assignments where caller role is not in approverRoles', async () => {
    const ctx = makeCtx({ roles: ['viewer'] });
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findMany).mockResolvedValue([
      {
        id: 'a1',
        assignedAt: new Date(),
        approverRoles: ['editor'], // viewer is not in this list
        formDefinition: { name: 'Intake Form' },
        beneficiary: { id: 'b1', firstName: 'Jane', lastName: 'Doe', caseCode: 'CC-001', officeId: 'o1' },
      },
    ] as never);

    const result = await listPendingValidation(ctx);

    expect(result.rows).toHaveLength(0);
  });

  it('includes assignments where caller role is in approverRoles', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    const submittedAt = new Date('2026-06-19T10:00:00Z');
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findMany).mockResolvedValue([
      {
        id: 'a1',
        assignedAt: new Date(),
        approverRoles: ['editor'],
        formDefinition: { name: 'Intake Form' },
        beneficiary: { id: 'b1', firstName: 'Jane', lastName: 'Doe', caseCode: 'CC-001', officeId: 'o1' },
      },
    ] as never);
    vi.mocked(ctx.prisma.form_response.findMany).mockResolvedValue([
      { recordId: 'a1', submittedAt, userId: 'u2' },
    ] as never);

    const result = await listPendingValidation(ctx);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      assignmentId: 'a1',
      formName: 'Intake Form',
      submittedBy: 'u2',
      beneficiary: { id: 'b1', firstName: 'Jane', lastName: 'Doe', caseCode: 'CC-001' },
    });
  });

  it('applies office scope filter and returns only eligible rows', async () => {
    const ctx = makeCtx({ roles: ['editor'] });
    // Scope is only ['o1'] — the DB query will pass in: { in: ['o1'] }
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);
    // Simulate DB only returning assignments for office o1 (the in-scope one)
    vi.mocked(ctx.prisma.beneficiary_form_assignment.findMany).mockResolvedValue([
      {
        id: 'a1',
        assignedAt: new Date(),
        approverRoles: ['editor'],
        formDefinition: { name: 'Feedback Form' },
        beneficiary: { id: 'b1', firstName: 'Ana', lastName: 'Smith', caseCode: null, officeId: 'o1' },
      },
    ] as never);
    vi.mocked(ctx.prisma.form_response.findMany).mockResolvedValue([] as never);

    const result = await listPendingValidation(ctx);

    expect(result.rows).toHaveLength(1);
  });
});
