// Form Engine — Editor reference-aware key rename · unit tests.

import { describe, expect, it } from 'vitest';
import type { FieldElement } from '@ga10/shared';
import { renameKeyInElements } from './rename-refs';

function leaf(over: Partial<FieldElement> & { key: string }): FieldElement {
  return { type: 'text', label: '', ...over } as FieldElement;
}

describe('renameKeyInElements', () => {
  it('rewrites a {old} reference inside validators.constraint', () => {
    const els: FieldElement[] = [
      leaf({ key: 'age' }),
      leaf({ key: 'guardian', validators: { constraint: '{age} >= 18' } }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'age', 'years');
    expect(refsRewritten).toBe(1);
    expect((elements[1] as { validators: { constraint: string } }).validators.constraint).toBe(
      '{years} >= 18',
    );
  });

  it('rewrites references inside validators.relevant', () => {
    const els: FieldElement[] = [
      leaf({ key: 'married', validators: { relevant: "{spouse} = 'yes'" } }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'spouse', 'partner');
    expect(refsRewritten).toBe(1);
    expect((elements[0] as { validators: { relevant: string } }).validators.relevant).toBe(
      "{partner} = 'yes'",
    );
  });

  it('rewrites references inside calculation', () => {
    const els: FieldElement[] = [
      leaf({ type: 'calculate', key: 'total', calculation: '{price} * {qty}' }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'qty', 'quantity');
    expect(refsRewritten).toBe(1);
    expect((elements[0] as { calculation: string }).calculation).toBe(
      '{price} * {quantity}',
    );
  });

  it('rewrites every occurrence and counts across all slots', () => {
    const els: FieldElement[] = [
      leaf({
        key: 'a',
        validators: { constraint: '{x} > 0 and {x} < 10', relevant: '{x} != null' },
        calculation: '{x} + {x}',
      }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'x', 'value');
    expect(refsRewritten).toBe(5);
    const e0 = elements[0] as {
      validators: { constraint: string; relevant: string };
      calculation: string;
    };
    expect(e0.validators.constraint).toBe('{value} > 0 and {value} < 10');
    expect(e0.validators.relevant).toBe('{value} != null');
    expect(e0.calculation).toBe('{value} + {value}');
  });

  it('matches tokens with inner whitespace', () => {
    const els: FieldElement[] = [
      leaf({ key: 'b', validators: { constraint: '{  age  } > 1' } }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'age', 'years');
    expect(refsRewritten).toBe(1);
    expect((elements[0] as { validators: { constraint: string } }).validators.constraint).toBe(
      '{years} > 1',
    );
  });

  it('is exact-name only — does not rewrite {oldGroup} when renaming old', () => {
    const els: FieldElement[] = [
      leaf({ key: 'c', validators: { constraint: '{oldGroup} > 0' }, calculation: '{old_2}' }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'old', 'new');
    expect(refsRewritten).toBe(0);
    expect(elements).toBe(els); // unchanged reference (no rewrites)
  });

  it('escapes regex special characters in the old key', () => {
    const els: FieldElement[] = [
      leaf({ key: 'd', validators: { constraint: '{a.b+c} = 1' } }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'a.b+c', 'safe');
    expect(refsRewritten).toBe(1);
    expect((elements[0] as { validators: { constraint: string } }).validators.constraint).toBe(
      '{safe} = 1',
    );
  });

  it('does not rewrite a different similarly-prefixed special key', () => {
    const els: FieldElement[] = [
      leaf({ key: 'd', validators: { constraint: '{aXbYc} = 1' } }),
    ];
    // 'a.b.c' as a regex would match 'aXbYc'; escaping prevents that.
    const { refsRewritten } = renameKeyInElements(els, 'a.b.c', 'safe');
    expect(refsRewritten).toBe(0);
  });

  it('is a no-op when old === new', () => {
    const els: FieldElement[] = [
      leaf({ key: 'e', validators: { constraint: '{age} > 1' } }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'age', 'age');
    expect(refsRewritten).toBe(0);
    expect(elements).toBe(els);
  });

  it('is a no-op when the old key is empty', () => {
    const els: FieldElement[] = [leaf({ key: 'f' })];
    const { elements, refsRewritten } = renameKeyInElements(els, '', 'x');
    expect(refsRewritten).toBe(0);
    expect(elements).toBe(els);
  });

  it('leaves section sentinels and unreferenced leaves untouched', () => {
    const els: FieldElement[] = [
      { type: 'title', text: 'Section', style: 'section' } as FieldElement,
      leaf({ key: 'g', validators: { constraint: '{other} > 1' } }),
    ];
    const { elements, refsRewritten } = renameKeyInElements(els, 'age', 'years');
    expect(refsRewritten).toBe(0);
    expect(elements).toBe(els);
  });

  it('only clones the elements that changed', () => {
    const unchanged = leaf({ key: 'h' });
    const els: FieldElement[] = [
      unchanged,
      leaf({ key: 'i', validators: { constraint: '{age} > 1' } }),
    ];
    const { elements } = renameKeyInElements(els, 'age', 'years');
    expect(elements[0]).toBe(unchanged); // untouched element kept by reference
    expect(elements[1]).not.toBe(els[1]); // changed element cloned
  });
});
