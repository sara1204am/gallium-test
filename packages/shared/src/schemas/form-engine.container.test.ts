import { describe, expect, it } from 'vitest';
import { fieldElementSchema } from './form-engine';

describe('fieldElementSchema — accepts authoring containers (R11 autosave fix)', () => {
  it('validates a row container nesting leaf fields', () => {
    const ok = fieldElementSchema.safeParse({
      type: 'row',
      fields: [{ type: 'text', key: 'a' }, { type: 'text', key: 'b' }],
    });
    expect(ok.success).toBe(true);
  });
  it('validates a wizard with steps + nested containers', () => {
    const ok = fieldElementSchema.safeParse({
      type: 'wizard',
      steps: [{ key: 's1', label: 'One', fields: [{ type: 'row', fields: [{ type: 'text', key: 'x' }] }] }],
    });
    expect(ok.success).toBe(true);
  });
  it('still accepts a plain leaf + section, and rejects garbage', () => {
    expect(fieldElementSchema.safeParse({ type: 'text', key: 'k' }).success).toBe(true);
    expect(fieldElementSchema.safeParse({ type: 'title', text: 'S', style: 'section' }).success).toBe(true);
    expect(fieldElementSchema.safeParse({ type: 'not-real' }).success).toBe(false);
  });
});
