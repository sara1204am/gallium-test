import { describe, expect, it } from 'vitest';
import { parseEntityFilter } from './entity-filter';

describe('parseEntityFilter', () => {
  it('maps known prefixes to entity types and strips them', () => {
    expect(parseEntityFilter('b:ana')).toEqual({
      types: ['beneficiaries'],
      prefix: 'b',
      term: 'ana',
    });
    expect(parseEntityFilter('d:invoice')).toEqual({
      types: ['documents'],
      prefix: 'd',
      term: 'invoice',
    });
    expect(parseEntityFilter('f:intake')).toEqual({
      types: ['forms'],
      prefix: 'f',
      term: 'intake',
    });
    expect(parseEntityFilter('r:roster')).toEqual({
      types: ['reports'],
      prefix: 'r',
      term: 'roster',
    });
  });

  it('is case-insensitive on the prefix and trims leading space', () => {
    expect(parseEntityFilter('B:  ana')).toEqual({
      types: ['beneficiaries'],
      prefix: 'b',
      term: 'ana',
    });
  });

  it('handles a bare prefix with an empty term', () => {
    expect(parseEntityFilter('b:')).toEqual({ types: ['beneficiaries'], prefix: 'b', term: '' });
  });

  it('returns the raw term when the prefix is unknown', () => {
    expect(parseEntityFilter('x:foo')).toEqual({ types: null, prefix: null, term: 'x:foo' });
  });

  it('does not treat plain queries with colons as filters', () => {
    expect(parseEntityFilter('ana')).toEqual({ types: null, prefix: null, term: 'ana' });
    expect(parseEntityFilter('12:30 meeting')).toEqual({
      types: null,
      prefix: null,
      term: '12:30 meeting',
    });
  });
});
