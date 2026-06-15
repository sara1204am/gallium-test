import { describe, expect, it } from 'vitest';
import {
  collectShowOnRefs,
  evaluateCondition,
  evaluateNode,
  evaluateShowOn,
  type ShowOn,
  type ShowOnGroup,
} from './show-on';

describe('evaluateCondition — operators', () => {
  const V = { age: 30, name: 'Ada', tags: ['x', 'y'], blank: '', missing: undefined };

  it('eq / neq with numeric coercion', () => {
    expect(evaluateCondition({ field: 'age', operator: 'eq', value: 30 }, V)).toBe(true);
    expect(evaluateCondition({ field: 'age', operator: 'eq', value: '30' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'age', operator: 'neq', value: 18 }, V)).toBe(true);
  });

  it('eq string match', () => {
    expect(evaluateCondition({ field: 'name', operator: 'eq', value: 'Ada' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'name', operator: 'eq', value: 'Bob' }, V)).toBe(false);
  });

  it('gt / gte / lt / lte numeric', () => {
    expect(evaluateCondition({ field: 'age', operator: 'gt', value: 18 }, V)).toBe(true);
    expect(evaluateCondition({ field: 'age', operator: 'gte', value: 30 }, V)).toBe(true);
    expect(evaluateCondition({ field: 'age', operator: 'lt', value: 18 }, V)).toBe(false);
    expect(evaluateCondition({ field: 'age', operator: 'lte', value: 30 }, V)).toBe(true);
  });

  it('non-numeric comparisons are false (not thrown)', () => {
    expect(evaluateCondition({ field: 'name', operator: 'gt', value: 5 }, V)).toBe(false);
  });

  it('empty / present', () => {
    expect(evaluateCondition({ field: 'blank', operator: 'empty' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'missing', operator: 'empty' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'name', operator: 'present' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'blank', operator: 'present' }, V)).toBe(false);
    expect(evaluateCondition({ field: 'tags', operator: 'present' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'tags', operator: 'empty' }, { tags: [] })).toBe(true);
  });

  it('startsWith / endsWith / contains (string)', () => {
    expect(evaluateCondition({ field: 'name', operator: 'startsWith', value: 'Ad' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'name', operator: 'endsWith', value: 'da' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'name', operator: 'contains', value: 'd' }, V)).toBe(true);
  });

  it('contains on arrays uses membership', () => {
    expect(evaluateCondition({ field: 'tags', operator: 'contains', value: 'x' }, V)).toBe(true);
    expect(evaluateCondition({ field: 'tags', operator: 'contains', value: 'z' }, V)).toBe(false);
  });
});

describe('evaluateNode — AND/OR recursion', () => {
  const values = { country: 'US', age: 21, consent: true };

  it('AND requires all', () => {
    const node: ShowOnGroup = {
      op: 'AND',
      conditions: [
        { field: 'country', operator: 'eq', value: 'US' },
        { field: 'age', operator: 'gte', value: 18 },
      ],
    };
    expect(evaluateNode(node, values)).toBe(true);
    expect(evaluateNode(node, { ...values, age: 16 })).toBe(false);
  });

  it('OR requires any', () => {
    const node: ShowOnGroup = {
      op: 'OR',
      conditions: [
        { field: 'country', operator: 'eq', value: 'CA' },
        { field: 'consent', operator: 'eq', value: true },
      ],
    };
    expect(evaluateNode(node, values)).toBe(true);
  });

  it('nested groups', () => {
    const node: ShowOnGroup = {
      op: 'AND',
      conditions: [
        { field: 'consent', operator: 'eq', value: true },
        {
          op: 'OR',
          conditions: [
            { field: 'country', operator: 'eq', value: 'US' },
            { field: 'country', operator: 'eq', value: 'CA' },
          ],
        },
      ],
    };
    expect(evaluateNode(node, values)).toBe(true);
    expect(evaluateNode(node, { ...values, country: 'FR' })).toBe(false);
  });

  it('empty group is true', () => {
    expect(evaluateNode({ op: 'AND', conditions: [] }, values)).toBe(true);
  });
});

describe('evaluateShowOn — top level', () => {
  it('undefined showOn → visible', () => {
    expect(evaluateShowOn(undefined, {})).toBe(true);
    expect(evaluateShowOn(null, {})).toBe(true);
  });

  it('evaluates the wrapped condition', () => {
    const showOn: ShowOn = { condition: { field: 'x', operator: 'eq', value: 1 } };
    expect(evaluateShowOn(showOn, { x: 1 })).toBe(true);
    expect(evaluateShowOn(showOn, { x: 2 })).toBe(false);
  });
});

describe('collectShowOnRefs', () => {
  it('collects all referenced field names across nesting', () => {
    const node: ShowOnGroup = {
      op: 'AND',
      conditions: [
        { field: 'a', operator: 'present' },
        { op: 'OR', conditions: [{ field: 'b', operator: 'eq', value: 1 }, { field: 'c', operator: 'eq', value: 2 }] },
      ],
    };
    expect([...collectShowOnRefs(node)].sort()).toEqual(['a', 'b', 'c']);
  });
});
