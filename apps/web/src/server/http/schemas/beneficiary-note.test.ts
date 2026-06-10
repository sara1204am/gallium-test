import { describe, expect, it } from 'vitest';
import { noteBulkPositionSchema, noteCreateSchema, noteUpdateSchema } from './beneficiary-note';

describe('beneficiary-note schemas', () => {
  it('applies defaults on create', () => {
    const v = noteCreateSchema.parse({});
    expect(v).toEqual({ body: '', color: 'yellow', x: 40, y: 40, w: 230, h: 165 });
  });

  it('rejects an out-of-range size', () => {
    expect(noteCreateSchema.safeParse({ w: 9999 }).success).toBe(false);
    expect(noteCreateSchema.safeParse({ h: 10 }).success).toBe(false);
  });

  it('rejects an unknown colour and over-long body', () => {
    expect(noteCreateSchema.safeParse({ color: 'teal' }).success).toBe(false);
    expect(noteCreateSchema.safeParse({ body: 'x'.repeat(2001) }).success).toBe(false);
  });

  it('rejects an empty update', () => {
    expect(noteUpdateSchema.safeParse({}).success).toBe(false);
    expect(noteUpdateSchema.safeParse({ color: 'pink' }).success).toBe(true);
  });

  it('validates bulk-position payloads', () => {
    expect(noteBulkPositionSchema.safeParse({ notes: [{ id: 'n1', x: 5, y: 5 }] }).success).toBe(true);
    expect(noteBulkPositionSchema.safeParse({ notes: [] }).success).toBe(false);
  });
});
