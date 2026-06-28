// applyFormResponseOp tests (REG-002). The two repositories are mocked; we feed
// the apply fn synthetic SyncOps and assert the OpOutcome + that an immutable
// amendment is appended on every effective write. Covers create (new + replay +
// missing formDefinitionId), update (applied + not-found + no-op-after-merge),
// and delete (applied + not-found).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as frRepo from '../repositories/form-response.repository';
import * as syncRepo from '../repositories/sync.repository';

vi.mock('../repositories/form-response.repository', () => ({
  findResponseById: vi.fn(),
  latestAmendmentVersion: vi.fn(),
  createResponse: vi.fn(),
  createAmendment: vi.fn(),
  updateResponseValues: vi.fn(),
}));
vi.mock('../repositories/sync.repository', () => ({ recordOp: vi.fn() }));

import { applyFormResponseOp } from './sync-form-response.service';

const tx = {} as never;
const deps = { authorId: 'author-1', roles: ['editor'], officeIds: ['o1'] };
const ctx = {} as never;

function op(over: Record<string, unknown>) {
  return {
    opId: 'op-1',
    entityType: 'formResponse',
    entityId: 'resp-1',
    kind: 'create',
    fields: {},
    baseVersion: null,
    authorId: 'author-1',
    authoredAt: 0,
    ...over,
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(frRepo.createResponse).mockResolvedValue({} as never);
  vi.mocked(frRepo.createAmendment).mockResolvedValue(undefined as never);
  vi.mocked(frRepo.updateResponseValues).mockResolvedValue(undefined as never);
  vi.mocked(syncRepo.recordOp).mockResolvedValue(undefined as never);
});

describe('applyFormResponseOp — create', () => {
  it('creates the response + version-1 amendment when new', async () => {
    vi.mocked(frRepo.findResponseById).mockResolvedValue(null as never);
    const out = await applyFormResponseOp(
      ctx, deps,
      op({ kind: 'create', fields: { formDefinitionId: 'f1', values: { a: 1 } } }),
      tx,
    );
    expect(out).toMatchObject({ result: 'applied', version: 1, entityId: 'resp-1' });
    expect(frRepo.createResponse).toHaveBeenCalled();
    expect(frRepo.createAmendment).toHaveBeenCalledWith(tx, expect.objectContaining({ version: 1 }));
  });

  it('drops as already_applied when the PK already exists (idempotent replay)', async () => {
    vi.mocked(frRepo.findResponseById).mockResolvedValue({ id: 'resp-1', values: {}, status: 'submitted' } as never);
    vi.mocked(frRepo.latestAmendmentVersion).mockResolvedValue(3);
    const out = await applyFormResponseOp(ctx, deps, op({ kind: 'create', fields: { formDefinitionId: 'f1' } }), tx);
    expect(out).toMatchObject({ result: 'dropped', reason: 'already_applied' });
    expect(frRepo.createResponse).not.toHaveBeenCalled();
  });

  it('drops as entity_not_found when formDefinitionId is missing', async () => {
    vi.mocked(frRepo.findResponseById).mockResolvedValue(null as never);
    const out = await applyFormResponseOp(ctx, deps, op({ kind: 'create', fields: { values: {} } }), tx);
    expect(out).toMatchObject({ result: 'dropped', reason: 'entity_not_found' });
  });
});

describe('applyFormResponseOp — update', () => {
  it('drops as not_found when the response is missing or deleted', async () => {
    vi.mocked(frRepo.findResponseById).mockResolvedValue(null as never);
    const out = await applyFormResponseOp(ctx, deps, op({ kind: 'update', fields: { values: { a: 2 } } }), tx);
    expect(out).toMatchObject({ result: 'dropped', reason: 'not_found' });
  });

  it('appends a new amendment when fields change', async () => {
    vi.mocked(frRepo.findResponseById).mockResolvedValue({ id: 'resp-1', values: { a: 1 }, status: 'submitted' } as never);
    vi.mocked(frRepo.latestAmendmentVersion).mockResolvedValue(1);
    const out = await applyFormResponseOp(ctx, deps, op({ kind: 'update', fields: { values: { a: 2 } } }), tx);
    expect(out).toMatchObject({ result: 'applied', version: 2 });
    expect(frRepo.updateResponseValues).toHaveBeenCalledWith(tx, 'resp-1', { a: 2 }, undefined);
    expect(frRepo.createAmendment).toHaveBeenCalledWith(tx, expect.objectContaining({ version: 2, changedFields: ['a'] }));
  });

  it('drops as no_op_after_merge when nothing changes and status is absent', async () => {
    vi.mocked(frRepo.findResponseById).mockResolvedValue({ id: 'resp-1', values: { a: 1 }, status: 'submitted' } as never);
    vi.mocked(frRepo.latestAmendmentVersion).mockResolvedValue(2);
    const out = await applyFormResponseOp(ctx, deps, op({ kind: 'update', fields: { values: { a: 1 } } }), tx);
    expect(out).toMatchObject({ result: 'dropped', reason: 'no_op_after_merge' });
    expect(frRepo.createAmendment).not.toHaveBeenCalled();
  });
});

describe('applyFormResponseOp — delete', () => {
  it('drops as not_found when the response is missing', async () => {
    vi.mocked(frRepo.findResponseById).mockResolvedValue(null as never);
    const out = await applyFormResponseOp(ctx, deps, op({ kind: 'delete' }), tx);
    expect(out).toMatchObject({ result: 'dropped', reason: 'not_found' });
  });

  it('soft-deletes by appending a status amendment', async () => {
    vi.mocked(frRepo.findResponseById).mockResolvedValue({ id: 'resp-1', values: { a: 1 }, status: 'submitted' } as never);
    vi.mocked(frRepo.latestAmendmentVersion).mockResolvedValue(2);
    const out = await applyFormResponseOp(ctx, deps, op({ kind: 'delete' }), tx);
    expect(out).toMatchObject({ result: 'applied', version: 3 });
    expect(frRepo.updateResponseValues).toHaveBeenCalledWith(tx, 'resp-1', { a: 1 }, 'deleted');
    expect(frRepo.createAmendment).toHaveBeenCalledWith(tx, expect.objectContaining({ changedFields: ['status'] }));
  });
});
