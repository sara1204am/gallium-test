import { describe, expect, it } from 'vitest';
import type { ParameterDef } from '@ga10/shared';
import type { EntitySource } from '../subscription/entity-sources';
import { recipientBindingParam, mapEntityToRecipient } from './recipient-binding';

const src: EntitySource = {
  url: '/api/beneficiaries',
  searchParam: 'search',
  valueField: 'id',
  labelTemplate: '{firstName} {lastName}',
  emailField: 'email',
};

describe('recipientBindingParam', () => {
  it('finds the perRecipient param', () => {
    const params: ParameterDef[] = [
      { name: 'month', type: 'string' },
      { name: 'id', type: 'string', perRecipient: true },
    ];
    expect(recipientBindingParam(params)?.name).toBe('id');
  });
  it('returns null when none is flagged', () => {
    expect(recipientBindingParam([{ name: 'month', type: 'string' }])).toBeNull();
  });
});

describe('mapEntityToRecipient', () => {
  const bindingParam: ParameterDef = { name: 'id', type: 'string', perRecipient: true };

  it('maps id, name, email and the binding value', () => {
    const row = { id: 'abc', firstName: 'María', lastName: 'Gómez', email: 'maria@ej.com' };
    expect(mapEntityToRecipient(row, src, bindingParam)).toEqual({
      externalId: 'abc',
      name: 'María Gómez',
      email: 'maria@ej.com',
      binding: { id: 'abc' },
    });
  });

  it('leaves email undefined when the entity has none', () => {
    const row = { id: 'x', firstName: 'Juan', lastName: 'Pérez', email: '' };
    const r = mapEntityToRecipient(row, src, bindingParam);
    expect(r.email).toBeUndefined();
    expect(r.binding).toEqual({ id: 'x' });
  });
});
