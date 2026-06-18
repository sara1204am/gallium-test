import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as repo from '../repositories/beneficiary-contact.repository';
import { createContactService } from './beneficiary-contact.service';

vi.mock('../repositories/beneficiary-contact.repository');
vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));

const ctx = { user: { id: 'u1' }, prisma: {} } as any;

describe('createContactService — single primary', () => {
  beforeEach(() => vi.clearAllMocks());
  it('clears other primaries when the new contact is primary', async () => {
    vi.mocked(repo.create).mockResolvedValue({ id: 'k1', primaryContact: true } as any);
    await createContactService(ctx, 'b1', { firstName: 'A', lastName: 'B', relationship: 'mother', primaryContact: true } as any);
    expect(repo.clearOtherPrimaries).toHaveBeenCalledWith(ctx.prisma, 'b1', 'k1');
  });
  it('does NOT clear primaries when the new contact is not primary', async () => {
    vi.mocked(repo.create).mockResolvedValue({ id: 'k2', primaryContact: false } as any);
    await createContactService(ctx, 'b1', { firstName: 'A', lastName: 'B', relationship: 'father', primaryContact: false } as any);
    expect(repo.clearOtherPrimaries).not.toHaveBeenCalled();
  });
});
