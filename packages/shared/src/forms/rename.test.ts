import { describe, expect, it } from 'vitest';
import type { FormNode } from './nodes';
import { renameField } from './rename';

describe('renameField — reference-aware rename (R11)', () => {
  it('renames the field itself', () => {
    const nodes: FormNode[] = [{ name: 'age', type: 'number' }];
    const { nodes: out } = renameField(nodes, 'age', 'years');
    expect((out[0] as { name: string }).name).toBe('years');
  });

  it('rewrites structured showOn references in OTHER fields', () => {
    const nodes: FormNode[] = [
      { name: 'hasPet', type: 'checkbox' },
      {
        name: 'petName',
        type: 'text',
        showOn: { condition: { field: 'hasPet', operator: 'eq', value: true } },
      },
    ];
    const { nodes: out, refsRewritten } = renameField(nodes, 'hasPet', 'ownsPet');
    expect(refsRewritten).toBe(1);
    const petName = out.find((n) => (n as { name?: string }).name === 'petName') as {
      showOn?: { condition: { field: string } };
    };
    expect(petName.showOn?.condition.field).toBe('ownsPet');
  });

  it('rewrites references inside nested AND/OR groups and containers', () => {
    const nodes: FormNode[] = [
      {
        type: 'row',
        fields: [
          { name: 'country', type: 'select' },
          {
            name: 'state',
            type: 'select',
            showOn: {
              condition: {
                op: 'AND',
                conditions: [
                  { field: 'country', operator: 'eq', value: 'US' },
                  { field: 'country', operator: 'neq', value: 'XX' },
                ],
              },
            },
          },
        ],
      },
    ];
    const { refsRewritten } = renameField(nodes, 'country', 'nation');
    expect(refsRewritten).toBe(2);
  });

  it('rewrites {name} refs in legacy string expressions (visibleIf)', () => {
    const nodes: FormNode[] = [
      { name: 'age', type: 'number' },
      { name: 'guardian', type: 'text', visibleIf: '{age} < 18' },
    ];
    const { nodes: out, refsRewritten } = renameField(nodes, 'age', 'years');
    expect(refsRewritten).toBe(1);
    expect((out[1] as { visibleIf?: string }).visibleIf).toBe('{years} < 18');
  });

  it('only rewrites EXACT-name refs, not substrings', () => {
    const nodes: FormNode[] = [
      { name: 'age', type: 'number' },
      { name: 'x', type: 'text', visibleIf: '{age} + {ageGroup}' },
    ];
    const { nodes: out } = renameField(nodes, 'age', 'years');
    expect((out[1] as { visibleIf?: string }).visibleIf).toBe('{years} + {ageGroup}');
  });

  it('reaches into repeatable row schemas', () => {
    const nodes: FormNode[] = [
      {
        type: 'array',
        name: 'people',
        fields: [
          { name: 'kind', type: 'select' },
          { name: 'detail', type: 'text', visibleIf: '{kind} == "other"' },
        ],
      },
    ];
    const { refsRewritten } = renameField(nodes, 'kind', 'category');
    expect(refsRewritten).toBe(1);
  });

  it('is a no-op when old === new', () => {
    const nodes: FormNode[] = [{ name: 'a', type: 'text' }];
    expect(renameField(nodes, 'a', 'a').refsRewritten).toBe(0);
  });
});
