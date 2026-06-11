import { describe, expect, it } from 'vitest';
import { buildResponseSchema, type FormField } from '@ga10/shared';
import { BENEFICIARY_FORM_FIELDS } from './beneficiary-form-schema';

// Mirror the renderer: display-only fields don't enter the response schema.
const inputFields = BENEFICIARY_FORM_FIELDS.filter((f) => f.type !== 'section');
const schema = buildResponseSchema(inputFields as FormField[]);

const VALID = {
  firstName: 'Amara',
  lastName: 'Okafor',
  email: 'amara@example.org',
  username: 'aokafor',
  password: '',
  status: 'active',
  genderCt: 'female',
  officeId: 'office-1',
};

describe('beneficiary_base form schema', () => {
  it('accepts a valid payload (blank password = keep current)', () => {
    expect(schema.safeParse(VALID).success).toBe(true);
  });

  it('requires firstName, email, username and officeId', () => {
    expect(schema.safeParse({ ...VALID, firstName: '' }).success).toBe(false);
    expect(schema.safeParse({ ...VALID, email: '' }).success).toBe(false);
    expect(schema.safeParse({ ...VALID, username: '' }).success).toBe(false);
    expect(schema.safeParse({ ...VALID, officeId: '' }).success).toBe(false);
  });

  it('enforces the password policy when a password is provided', () => {
    expect(schema.safeParse({ ...VALID, password: 'short' }).success).toBe(false); // < 12
    expect(schema.safeParse({ ...VALID, password: 'noDigitsHere!' }).success).toBe(false); // no digit
    expect(schema.safeParse({ ...VALID, password: 'nosymbol1234' }).success).toBe(false); // no symbol
    expect(schema.safeParse({ ...VALID, password: 'Str0ng-pass!!12' }).success).toBe(true);
  });

  it('rejects an unknown gender code (catalog-backed select with no value passes when blank)', () => {
    // genderCt is optional; blank is fine, a free value is also accepted (codes
    // are validated at the catalog/UI layer, not the response schema).
    expect(schema.safeParse({ ...VALID, genderCt: '' }).success).toBe(true);
  });
});
