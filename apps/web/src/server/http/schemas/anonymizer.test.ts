import { describe, expect, it } from 'vitest';
import { anonymizerBulkCandidatesQuerySchema, anonymizerBulkSchema } from './anonymizer';

describe('anonymizerBulkCandidatesQuerySchema', () => {
  it('accepts each registered entity type', () => {
    for (const entityType of ['beneficiary', 'user', 'office'] as const) {
      expect(anonymizerBulkCandidatesQuerySchema.safeParse({ entityType }).success).toBe(true);
    }
  });

  it('rejects an unknown entity type', () => {
    expect(anonymizerBulkCandidatesQuerySchema.safeParse({ entityType: 'invoice' }).success).toBe(false);
  });

  it('rejects a missing entity type', () => {
    expect(anonymizerBulkCandidatesQuerySchema.safeParse({}).success).toBe(false);
  });

  it('rejects unknown extra keys (strict)', () => {
    expect(anonymizerBulkCandidatesQuerySchema.safeParse({ entityType: 'user', take: 10 }).success).toBe(false);
  });
});

describe('anonymizerBulkSchema', () => {
  const rule = { field: 'firstName', kind: 'system' as const, presetId: 'person.firstName' };

  it('accepts a multi-entity batch for any registered type', () => {
    for (const entityType of ['beneficiary', 'user', 'office'] as const) {
      const res = anonymizerBulkSchema.safeParse({ entityType, entityIds: ['a', 'b'], fieldRules: [rule] });
      expect(res.success).toBe(true);
    }
  });

  it('caps the batch at 50 entity ids', () => {
    const entityIds = Array.from({ length: 51 }, (_, i) => `id-${i}`);
    expect(anonymizerBulkSchema.safeParse({ entityType: 'user', entityIds, fieldRules: [rule] }).success).toBe(false);
  });

  it('requires at least one entity id and one field rule', () => {
    expect(anonymizerBulkSchema.safeParse({ entityType: 'user', entityIds: [], fieldRules: [rule] }).success).toBe(false);
    expect(anonymizerBulkSchema.safeParse({ entityType: 'user', entityIds: ['a'], fieldRules: [] }).success).toBe(false);
  });
});
