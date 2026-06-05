// REG-006 — client sync registry lock-step + field filtering.
import { describe, expect, it } from 'vitest';
import {
  SYNC_REGISTRY,
  assertClientRegistryIntegrity,
  filterToSyncFields,
  isReadOnlyEntity,
  isSyncableEntity,
} from './sync-registry';

describe('client sync-registry (REG-006)', () => {
  it('declares all 13 entities and passes the lock-step guard', () => {
    expect(Object.keys(SYNC_REGISTRY)).toHaveLength(13);
    expect(() => assertClientRegistryIntegrity()).not.toThrow();
  });

  it('flags the 8 USEFUL entities as read-only', () => {
    for (const t of [
      'library',
      'catalog',
      'catalogItem',
      'formDefinition',
      'addressBook',
      'translationKey',
      'translationValue',
      'formEngineTranslation',
    ] as const) {
      expect(isReadOnlyEntity(t)).toBe(true);
    }
  });

  it('keeps the 5 CRITICAL entities writable', () => {
    for (const t of [
      'beneficiary',
      'formResponse',
      'beneficiaryFormAssignment',
      'dms',
      'subjectConsentAcceptance',
    ] as const) {
      expect(isReadOnlyEntity(t)).toBe(false);
    }
  });

  it('isSyncableEntity narrows known/unknown types', () => {
    expect(isSyncableEntity('formResponse')).toBe(true);
    expect(isSyncableEntity('nope')).toBe(false);
  });

  it('filterToSyncFields keeps only whitelisted writable fields', () => {
    const out = filterToSyncFields('formResponse', {
      values: { a: 1 },
      formDefinitionId: 'fd-1',
      secretServerColumn: 'x',
    });
    expect(out).toEqual({ values: { a: 1 }, formDefinitionId: 'fd-1' });
  });

  it('filterToSyncFields returns {} for read-only entities', () => {
    expect(filterToSyncFields('library', { name: 'x' })).toEqual({});
  });
});
