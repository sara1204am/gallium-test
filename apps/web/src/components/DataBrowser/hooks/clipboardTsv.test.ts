import { describe, expect, it } from 'vitest';
import type { BrowserColumn, Row } from '../types';
import { rowsToTsv } from './clipboardTsv';

const cols = [
  { key: 'name', header: 'Name' },
  { key: 'age', header: 'Age' },
] as BrowserColumn[];

const rows: Row[] = [
  { id: '1', name: 'Ana', age: 18 },
  { id: '2', name: 'B\to', age: 25 },
];

describe('rowsToTsv', () => {
  it('emits a header row then tab-separated values', () => {
    expect(rowsToTsv(rows, cols)).toBe('Name\tAge\nAna\t18\nB o\t25');
  });

  it('renders empty string for missing values', () => {
    expect(rowsToTsv([{ id: '3', name: 'Cira' }], cols)).toBe('Name\tAge\nCira\t');
  });
});
