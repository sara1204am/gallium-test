import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as repo from '../repositories/beneficiary-contact.repository';
import { createContactService, updateContactService } from './beneficiary-contact.service';

vi.mock('../repositories/beneficiary-contact.repository');
vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));

// The repository accepts a transaction client as first arg (type Tx = PrismaClient | Prisma.TransactionClient).
// Provide a minimal txClient and wire $transaction to pass it to the callback.
const txClient = {} as any;
const prismaMock = {
  $transaction: vi.fn().mockImplementation(async (fn: (tx: typeof txClient) => Promise<unknown>) => fn(txClient)),
};

const ctx = { user: { id: 'u1' }, prisma: prismaMock } as any;

describe('createContactService — single primary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('clears other primaries when the new contact is primary', async () => {
    vi.mocked(repo.create).mockResolvedValue({ id: 'k1', primaryContact: true } as any);
    await createContactService(ctx, 'b1', { firstName: 'A', lastName: 'B', relationship: 'mother', primaryContact: true } as any);
    // repo calls receive the tx client, not ctx.prisma
    expect(repo.create).toHaveBeenCalledWith(txClient, 'b1', expect.any(Object), 'u1');
    expect(repo.clearOtherPrimaries).toHaveBeenCalledWith(txClient, 'b1', 'k1');
  });

  it('does NOT clear primaries when the new contact is not primary', async () => {
    vi.mocked(repo.create).mockResolvedValue({ id: 'k2', primaryContact: false } as any);
    await createContactService(ctx, 'b1', { firstName: 'A', lastName: 'B', relationship: 'father', primaryContact: false } as any);
    expect(repo.clearOtherPrimaries).not.toHaveBeenCalled();
  });

  it('wraps create + clearOtherPrimaries in a single $transaction', async () => {
    vi.mocked(repo.create).mockResolvedValue({ id: 'k3', primaryContact: true } as any);
    await createContactService(ctx, 'b1', { firstName: 'A', lastName: 'B', relationship: 'mother', primaryContact: true } as any);
    // Both repo calls happened inside the one transaction callback
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(repo.create).toHaveBeenCalledTimes(1);
    expect(repo.clearOtherPrimaries).toHaveBeenCalledTimes(1);
  });
});

describe('updateContactService — single primary (transaction)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // assertContactInBeneficiary uses repo.findById — stub it to return a valid contact
    vi.mocked(repo.findById).mockResolvedValue({ id: 'k1', beneficiaryId: 'b1', softDelete: false } as any);
  });

  it('wraps update + clearOtherPrimaries in a single $transaction', async () => {
    vi.mocked(repo.update).mockResolvedValue({ id: 'k1', primaryContact: true } as any);
    await updateContactService(ctx, 'b1', 'k1', { firstName: 'A', lastName: 'B', relationship: 'mother', primaryContact: true } as any);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(repo.update).toHaveBeenCalledWith(txClient, 'k1', expect.any(Object));
    expect(repo.clearOtherPrimaries).toHaveBeenCalledWith(txClient, 'b1', 'k1');
  });

  it('does NOT clear primaries when the updated contact is not primary', async () => {
    vi.mocked(repo.update).mockResolvedValue({ id: 'k1', primaryContact: false } as any);
    await updateContactService(ctx, 'b1', 'k1', { firstName: 'A', lastName: 'B', relationship: 'mother', primaryContact: false } as any);
    expect(repo.clearOtherPrimaries).not.toHaveBeenCalled();
  });
});
