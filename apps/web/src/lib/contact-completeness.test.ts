import { describe, expect, it } from 'vitest';
import { computeCompleteness, missingFields, type CompletenessInput } from './contact-completeness';

const empty: CompletenessInput = {
  email: null,
  phone: null,
  organization: null,
  address: null,
  contactTypeCt: null,
  jobCt: null,
  notes: null,
  tags: [],
  consentGiven: false,
  languagePref: null,
};

const full: CompletenessInput = {
  email: 'a@b.com',
  phone: '+34600000000',
  organization: 'Org',
  address: '1 Main St',
  contactTypeCt: 'ct',
  jobCt: 'job',
  notes: 'hi',
  tags: ['x'],
  consentGiven: true,
  languagePref: 'es',
};

describe('computeCompleteness', () => {
  it('scores an all-empty contact at 0', () => {
    expect(computeCompleteness(empty)).toBe(0);
  });

  it('scores a fully-filled contact at 100', () => {
    expect(computeCompleteness(full)).toBe(100);
  });

  it('sums field weights (email 25 + phone 20 = 45)', () => {
    expect(computeCompleteness({ ...empty, email: 'a@b.com', phone: '+34600000000' })).toBe(45);
  });

  it('treats whitespace-only strings as not filled', () => {
    expect(computeCompleteness({ ...empty, email: '   ' })).toBe(0);
  });

  it('treats an empty tag array as not filled but a non-empty one as filled', () => {
    expect(computeCompleteness({ ...empty, tags: [] })).toBe(0);
    expect(computeCompleteness({ ...empty, tags: ['t'] })).toBe(5);
  });

  it('treats consentGiven=false as not filled', () => {
    expect(computeCompleteness({ ...empty, consentGiven: false })).toBe(0);
    expect(computeCompleteness({ ...empty, consentGiven: true })).toBe(5);
  });

  it('treats a non-string non-array tags value as not filled', () => {
    expect(computeCompleteness({ ...empty, tags: 123 as unknown })).toBe(0);
  });
});

describe('missingFields', () => {
  it('lists every field for an empty contact', () => {
    expect(missingFields(empty)).toEqual([
      'email',
      'phone',
      'organization',
      'address',
      'contactTypeCt',
      'jobCt',
      'notes',
      'tags',
      'consentGiven',
      'languagePref',
    ]);
  });

  it('returns no missing fields for a full contact', () => {
    expect(missingFields(full)).toEqual([]);
  });

  it('reports only the absent fields', () => {
    expect(missingFields({ ...empty, email: 'a@b.com' })).not.toContain('email');
  });
});
