import { describe, it, expect } from 'vitest';
import { computeColumnWidths } from './column-widths';

describe('computeColumnWidths', () => {
  const cols = [
    { field: 'id', header: 'ID' },
    { field: 'nombre', header: 'Nombre completo' },
    { field: 'email', header: 'Email' },
  ];

  it('widths sum exactly to the available width', () => {
    const w = computeColumnWidths(cols, [{ id: '1', nombre: 'Ada Lovelace', email: 'ada@example.com' }], 515);
    expect(w.reduce((a, b) => a + b, 0)).toBe(515);
  });

  it('gives a column with longer content more room', () => {
    const rows = [{ id: '1', nombre: 'Juan Carlos Pérez González', email: 'a@b.co' }];
    const w = computeColumnWidths(cols, rows, 515);
    // nombre (long values) should be wider than id (short).
    expect(w[1]!).toBeGreaterThan(w[0]!);
  });

  it('respects a minimum width and never returns 0', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ field: `f${i}`, header: 'x' }));
    const w = computeColumnWidths(many, [], 515);
    expect(Math.min(...w)).toBeGreaterThanOrEqual(40);
    expect(w).toHaveLength(10);
  });

  it('handles no sample data (falls back to header length)', () => {
    const w = computeColumnWidths(cols, undefined, 300);
    expect(w.reduce((a, b) => a + b, 0)).toBe(300);
  });
});
