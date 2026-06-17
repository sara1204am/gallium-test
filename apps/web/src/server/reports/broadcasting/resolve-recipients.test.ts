import { describe, expect, it } from 'vitest';
import { mapBeneficiaryRow } from './resolve-recipients';

describe('mapBeneficiaryRow', () => {
  it('maps id, full name, email and the binding param', () => {
    expect(
      mapBeneficiaryRow({ id: 'abc', firstName: 'María', lastName: 'Gómez', email: 'maria@ej.com' }, 'id'),
    ).toEqual({
      externalId: 'abc',
      name: 'María Gómez',
      email: 'maria@ej.com',
      extraParams: { id: 'abc' },
    });
  });

  it('falls back to the id as name and leaves email undefined when absent', () => {
    expect(mapBeneficiaryRow({ id: 'x', firstName: null, lastName: null, email: null }, 'beneficiaryId')).toEqual({
      externalId: 'x',
      name: 'x',
      email: undefined,
      extraParams: { beneficiaryId: 'x' },
    });
  });
});
