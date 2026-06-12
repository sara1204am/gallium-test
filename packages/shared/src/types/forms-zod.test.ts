import { describe, it, expect } from 'vitest';
import { buildResponseSchema } from './forms-zod';
import type { FormField } from './forms';

function field(overrides: Partial<FormField> & Pick<FormField, 'name' | 'type'>): FormField {
  return { ...overrides };
}

describe('buildResponseSchema — text/textarea', () => {
  it('accepts a non-empty string when required', () => {
    const schema = buildResponseSchema([field({ name: 'name', type: 'text', required: true })]);
    expect(schema.parse({ name: 'Ana' })).toEqual({ name: 'Ana' });
  });

  it('rejects empty string when required', () => {
    const schema = buildResponseSchema([field({ name: 'name', type: 'text', required: true })]);
    expect(() => schema.parse({ name: '' })).toThrow();
  });

  it('coerces empty string to undefined when optional', () => {
    const schema = buildResponseSchema([field({ name: 'notes', type: 'textarea' })]);
    const result = schema.parse({ notes: '' });
    expect(result.notes).toBeUndefined();
  });

  it('applies minLength/maxLength/pattern validators', () => {
    const schema = buildResponseSchema([
      field({
        name: 'code',
        type: 'text',
        required: true,
        validators: [
          { kind: 'minLength', args: { value: 3 } },
          { kind: 'maxLength', args: { value: 5 } },
          { kind: 'pattern', args: { value: '^[A-Z]+$', message: 'upper only' } },
        ],
      }),
    ]);
    expect(() => schema.parse({ code: 'AB' })).toThrow();
    expect(() => schema.parse({ code: 'ABCDEF' })).toThrow();
    expect(() => schema.parse({ code: 'abc' })).toThrow();
    expect(schema.parse({ code: 'ABCD' })).toEqual({ code: 'ABCD' });
  });
});

describe('buildResponseSchema — number', () => {
  it('coerces strings to numbers and applies min/max', () => {
    const schema = buildResponseSchema([
      field({
        name: 'age',
        type: 'number',
        required: true,
        validators: [
          { kind: 'min', args: { value: 0 } },
          { kind: 'max', args: { value: 120 } },
          { kind: 'integer' },
        ],
      }),
    ]);
    expect(schema.parse({ age: '42' })).toEqual({ age: 42 });
    expect(() => schema.parse({ age: -1 })).toThrow();
    expect(() => schema.parse({ age: 121 })).toThrow();
    expect(() => schema.parse({ age: 1.5 })).toThrow();
  });
});

describe('buildResponseSchema — email/phone', () => {
  it('rejects malformed email and accepts a valid one', () => {
    const schema = buildResponseSchema([field({ name: 'email', type: 'email', required: true })]);
    expect(() => schema.parse({ email: 'not-an-email' })).toThrow();
    expect(schema.parse({ email: 'a@b.com' })).toEqual({ email: 'a@b.com' });
  });

  it('rejects malformed phone and accepts E.164-ish numbers', () => {
    const schema = buildResponseSchema([field({ name: 'phone', type: 'phone', required: true })]);
    expect(() => schema.parse({ phone: 'abc' })).toThrow();
    expect(schema.parse({ phone: '+1 555-000-0000' })).toEqual({ phone: '+1 555-000-0000' });
  });
});

describe('buildResponseSchema — date/datetime', () => {
  it('accepts YYYY-MM-DD and rejects other shapes', () => {
    const schema = buildResponseSchema([field({ name: 'dob', type: 'date', required: true })]);
    expect(schema.parse({ dob: '2025-01-31' })).toEqual({ dob: '2025-01-31' });
    expect(() => schema.parse({ dob: '01/31/2025' })).toThrow();
  });

  it('accepts datetime-local format', () => {
    const schema = buildResponseSchema([field({ name: 'at', type: 'datetime', required: true })]);
    expect(schema.parse({ at: '2025-01-31T08:30' })).toEqual({ at: '2025-01-31T08:30' });
    expect(() => schema.parse({ at: '2025-01-31' })).toThrow();
  });
});

describe('buildResponseSchema — select/radio/multiselect', () => {
  it('restricts select to declared option values', () => {
    const schema = buildResponseSchema([
      field({
        name: 'country',
        type: 'select',
        required: true,
        options: [
          { value: 'es', label: 'Spain' },
          { value: 'mx', label: 'Mexico' },
        ],
      }),
    ]);
    expect(schema.parse({ country: 'es' })).toEqual({ country: 'es' });
    expect(() => schema.parse({ country: 'fr' })).toThrow();
  });

  it('multiselect required must have at least one item', () => {
    const schema = buildResponseSchema([
      field({
        name: 'tags',
        type: 'multiselect',
        required: true,
        options: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ],
      }),
    ]);
    expect(() => schema.parse({ tags: [] })).toThrow();
    expect(schema.parse({ tags: ['a'] })).toEqual({ tags: ['a'] });
  });

  it('multiselect honours minItems/maxItems', () => {
    const schema = buildResponseSchema([
      field({
        name: 'tags',
        type: 'multiselect',
        required: true,
        options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }],
        validators: [{ kind: 'maxItems', args: { value: 2 } }],
      }),
    ]);
    expect(() => schema.parse({ tags: ['a', 'b', 'c'] })).toThrow();
    expect(schema.parse({ tags: ['a', 'b'] })).toEqual({ tags: ['a', 'b'] });
  });
});

describe('buildResponseSchema — checkbox/switch', () => {
  it('required checkbox must be true (terms of service)', () => {
    const schema = buildResponseSchema([field({ name: 'agree', type: 'checkbox', required: true })]);
    expect(() => schema.parse({ agree: false })).toThrow();
    expect(schema.parse({ agree: true })).toEqual({ agree: true });
  });

  it('switch defaults to false', () => {
    const schema = buildResponseSchema([field({ name: 'opt', type: 'switch' })]);
    expect(schema.parse({})).toEqual({ opt: false });
  });
});

describe('buildResponseSchema — signature', () => {
  it('requires a data-URL when required', () => {
    const schema = buildResponseSchema([field({ name: 'sig', type: 'signature', required: true })]);
    expect(() => schema.parse({ sig: 'nope' })).toThrow();
    expect(schema.parse({ sig: 'data:image/png;base64,AAAA' })).toEqual({
      sig: 'data:image/png;base64,AAAA',
    });
  });

  it('coerces empty string to undefined when optional', () => {
    const schema = buildResponseSchema([field({ name: 'sig', type: 'signature' })]);
    const result = schema.parse({ sig: '' });
    expect(result.sig).toBeUndefined();
  });
});

describe('buildResponseSchema — file/image', () => {
  it('accepts a non-empty upload key string', () => {
    const schema = buildResponseSchema([field({ name: 'doc', type: 'file', required: true })]);
    expect(schema.parse({ doc: 'uploads/abc.pdf' })).toEqual({ doc: 'uploads/abc.pdf' });
    expect(() => schema.parse({ doc: '' })).toThrow();
  });

  it('accepts a File-like object', () => {
    const schema = buildResponseSchema([field({ name: 'avatar', type: 'image', required: true })]);
    const fakeFile = { name: 'a.png', size: 100, type: 'image/png' };
    expect(schema.parse({ avatar: fakeFile })).toEqual({ avatar: fakeFile });
  });
});

describe('buildResponseSchema — strict mode', () => {
  it('rejects unknown keys', () => {
    const schema = buildResponseSchema([field({ name: 'name', type: 'text' })]);
    expect(() => schema.parse({ name: 'Ana', extra: 'reject' })).toThrow();
  });
});

describe('buildResponseSchema — consent (R8)', () => {
  it('requires acceptance (true) when required', () => {
    const schema = buildResponseSchema([field({ name: 'tos', type: 'consent', required: true })]);
    expect(schema.parse({ tos: true })).toEqual({ tos: true });
    expect(() => schema.parse({ tos: false })).toThrow();
  });
  it('is optional and defaults false when not required', () => {
    const schema = buildResponseSchema([field({ name: 'tos', type: 'consent' })]);
    expect(schema.parse({})).toEqual({ tos: false });
  });
});

describe('buildResponseSchema — rating (R8)', () => {
  it('requires a positive number when required', () => {
    const schema = buildResponseSchema([field({ name: 'stars', type: 'rating', required: true })]);
    expect(schema.parse({ stars: 4 })).toEqual({ stars: 4 });
    expect(() => schema.parse({ stars: 0 })).toThrow();
  });
  it('is optional when not required', () => {
    const schema = buildResponseSchema([field({ name: 'stars', type: 'rating' })]);
    expect(schema.parse({})).toEqual({});
  });
});

describe('buildResponseSchema — repeatables + containers (R10)', () => {
  it('validates an array node as an array of row objects', () => {
    const schema = buildResponseSchema([
      {
        type: 'array',
        name: 'contacts',
        minItems: 1,
        fields: [
          { name: 'email', type: 'email', required: true },
          { name: 'phone', type: 'phone' },
        ],
      },
    ] as never);
    expect(schema.safeParse({ contacts: [{ email: 'a@b.com' }] }).success).toBe(true);
    // bad email in a row → fails
    expect(schema.safeParse({ contacts: [{ email: 'nope' }] }).success).toBe(false);
    // below minItems → fails
    expect(schema.safeParse({ contacts: [] }).success).toBe(false);
  });

  it('recurses into layout containers (flat namespace)', () => {
    const schema = buildResponseSchema([
      { type: 'row', fields: [{ name: 'a', type: 'text', required: true }] },
      { type: 'section', name: '__s', label: 'X' },
    ] as never);
    expect(schema.safeParse({ a: 'hi' }).success).toBe(true);
    expect(schema.safeParse({ a: '' }).success).toBe(false);
  });
});
