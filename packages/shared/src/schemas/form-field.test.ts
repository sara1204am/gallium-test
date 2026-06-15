import { describe, expect, it } from 'vitest';
import { formNodeArraySchema, showOnSchema } from './form-field';

describe('formNodeArraySchema — leaves', () => {
  it('accepts a flat list of valid runtime leaf fields', () => {
    const fields = [
      { name: 'firstName', type: 'text', label: 'First name', required: true },
      { name: 'age', type: 'number' },
      { name: '__section_0', type: 'section', label: 'Personal' },
    ];
    expect(() => formNodeArraySchema.parse(fields)).not.toThrow();
  });

  it('throws on a leaf missing its name', () => {
    expect(() => formNodeArraySchema.parse([{ type: 'text' }])).toThrow();
  });

  it('throws on an unknown leaf type that is not a container', () => {
    expect(() => formNodeArraySchema.parse([{ name: 'x', type: 'not-a-real-type' }])).toThrow();
  });
});

describe('formNodeArraySchema — recursive containers', () => {
  it('accepts a row containing leaf fields', () => {
    const nodes = [
      {
        type: 'row',
        fields: [
          { name: 'a', type: 'text' },
          { name: 'b', type: 'text' },
        ],
      },
    ];
    expect(() => formNodeArraySchema.parse(nodes)).not.toThrow();
  });

  it('accepts a wizard with steps nesting fields', () => {
    const nodes = [
      {
        type: 'wizard',
        steps: [
          { key: 's1', label: 'Step 1', fields: [{ name: 'a', type: 'text' }] },
          { key: 's2', label: 'Step 2', fields: [{ name: 'b', type: 'number' }] },
        ],
      },
    ];
    expect(() => formNodeArraySchema.parse(nodes)).not.toThrow();
  });

  it('accepts an array repeatable whose row schema nests fields', () => {
    const nodes = [
      {
        type: 'array',
        name: 'contacts',
        fields: [
          { name: 'email', type: 'email' },
          { name: 'phone', type: 'phone' },
        ],
        minItems: 1,
      },
    ];
    expect(() => formNodeArraySchema.parse(nodes)).not.toThrow();
  });

  it('accepts deeply nested containers (tabs > row > field)', () => {
    const nodes = [
      {
        type: 'tabs',
        tabs: [
          {
            key: 't1',
            header: 'Tab 1',
            fields: [{ type: 'row', fields: [{ name: 'deep', type: 'text' }] }],
          },
        ],
      },
    ];
    expect(() => formNodeArraySchema.parse(nodes)).not.toThrow();
  });
});

describe('showOnSchema', () => {
  it('accepts a structured AND/OR tree', () => {
    const showOn = {
      condition: {
        op: 'AND',
        conditions: [
          { field: 'age', operator: 'gte', value: 18 },
          { op: 'OR', conditions: [{ field: 'c', operator: 'eq', value: 'US' }] },
        ],
      },
    };
    expect(() => showOnSchema.parse(showOn)).not.toThrow();
  });

  it('rejects an unknown operator', () => {
    expect(() =>
      showOnSchema.parse({ condition: { field: 'x', operator: 'bogus', value: 1 } }),
    ).toThrow();
  });
});
