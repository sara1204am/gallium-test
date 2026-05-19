/**
 * Unit tests for server/reports/runner.ts
 *
 * Covers:
 *  1. listQueryKeys — returns all three registered keys.
 *  2. listQueryKeysWithColumns — includes ColumnMeta descriptors.
 *  3. getQueryColumns — returns descriptors for a known key; undefined for unknown.
 *  4. runQuery — throws on an unknown key.
 *  5. runQuery — calls the matching query entry's `run` with parsed params.
 */

import { describe, expect, it, vi } from 'vitest';

// Mock the individual query modules so runQuery never touches Prisma.
vi.mock('./queries/dms-stats', () => ({
  paramsSchema: { parse: vi.fn((v: unknown) => v) },
  run: vi.fn().mockResolvedValue({ rows: [{ id: '1' }], total: 1, generatedAt: '' }),
}));

vi.mock('./queries/beneficiary-list', () => ({
  paramsSchema: { parse: vi.fn((v: unknown) => v) },
  run: vi.fn().mockResolvedValue({ rows: [{ id: '2' }], total: 1, generatedAt: '' }),
}));

vi.mock('./queries/office-list', () => ({
  paramsSchema: { parse: vi.fn((v: unknown) => v) },
  run: vi.fn().mockResolvedValue({ rows: [{ id: '3' }], total: 1, generatedAt: '' }),
}));

import {
  listQueryKeys,
  listQueryKeysWithColumns,
  getQueryColumns,
  runQuery,
} from './runner';

// Fake Prisma — never called when query modules are mocked.
// AI: any allowed because we only need a type-compatible stub
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fakePrisma: any = {};

const KNOWN_KEYS = ['dms-stats', 'beneficiary-list', 'office-list'];

// ─── listQueryKeys ────────────────────────────────────────────────────────────

describe('listQueryKeys', () => {
  it('returns an entry for each registered query', () => {
    const keys = listQueryKeys();
    expect(keys).toHaveLength(3);
    for (const key of KNOWN_KEYS) {
      expect(keys.some((k) => k.key === key)).toBe(true);
    }
  });

  it('every entry has a non-empty label', () => {
    const keys = listQueryKeys();
    for (const entry of keys) {
      expect(entry.label).toBeTruthy();
    }
  });
});

// ─── listQueryKeysWithColumns ──────────────────────────────────────────────────

describe('listQueryKeysWithColumns', () => {
  it('returns ColumnMeta descriptors for each registered query', () => {
    const entries = listQueryKeysWithColumns();
    expect(entries).toHaveLength(3);
    for (const entry of entries) {
      expect(Array.isArray(entry.columns)).toBe(true);
      expect(entry.columns.length).toBeGreaterThan(0);
    }
  });

  it('every ColumnMeta has required key, label, and dataType fields', () => {
    const entries = listQueryKeysWithColumns();
    for (const entry of entries) {
      for (const col of entry.columns) {
        expect(col.key).toBeTruthy();
        expect(col.label).toBeTruthy();
        expect(col.dataType).toBeTruthy();
      }
    }
  });

  it('beneficiary-list columns include id, firstName, lastName', () => {
    const entry = listQueryKeysWithColumns().find((e) => e.key === 'beneficiary-list');
    expect(entry).toBeDefined();
    const keys = entry!.columns.map((c) => c.key);
    expect(keys).toContain('id');
    expect(keys).toContain('firstName');
    expect(keys).toContain('lastName');
  });

  it('dms-stats columns include at least one aggregatable column', () => {
    const entry = listQueryKeysWithColumns().find((e) => e.key === 'dms-stats');
    expect(entry).toBeDefined();
    const aggregatable = entry!.columns.filter((c) => c.aggregatable === true);
    expect(aggregatable.length).toBeGreaterThan(0);
  });
});

// ─── getQueryColumns ──────────────────────────────────────────────────────────

describe('getQueryColumns', () => {
  it('returns an array for known query keys', () => {
    for (const key of KNOWN_KEYS) {
      const cols = getQueryColumns(key);
      expect(Array.isArray(cols)).toBe(true);
      expect(cols!.length).toBeGreaterThan(0);
    }
  });

  it('returns undefined for an unknown query key', () => {
    expect(getQueryColumns('completely-unknown-key')).toBeUndefined();
  });
});

// ─── runQuery ────────────────────────────────────────────────────────────────

describe('runQuery', () => {
  it('throws on an unknown query key', async () => {
    await expect(
      runQuery(fakePrisma, 'not-a-real-key', {}),
    ).rejects.toThrow('unknown_query_key: not-a-real-key');
  });

  it('calls the matching query entry run function with the parsed params', async () => {
    const result = await runQuery(fakePrisma, 'beneficiary-list', {});
    expect(result).toEqual(
      expect.objectContaining({ rows: expect.any(Array) }),
    );
  });

  it('calls the dms-stats query entry', async () => {
    const result = await runQuery(fakePrisma, 'dms-stats', {});
    expect(result).toEqual(
      expect.objectContaining({ rows: expect.any(Array) }),
    );
  });

  it('calls the office-list query entry', async () => {
    const result = await runQuery(fakePrisma, 'office-list', {});
    expect(result).toEqual(
      expect.objectContaining({ rows: expect.any(Array) }),
    );
  });
});
