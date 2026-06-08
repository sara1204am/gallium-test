// @vitest-environment node
/**
 * Unit tests for office-types constants and getOfficePath helper.
 */

import { describe, expect, it } from 'vitest';
import {
  OFFICE_TYPE_LABELS,
  OFFICE_TYPE_OPTIONS,
  TYPE_COLORS,
  getOfficePath,
  type OfficeLike,
} from './office-types';
import type { OfficeType } from '@/lib/api/office';

const ALL_TYPES: OfficeType[] = [
  'HQ', 'REGIONAL_OFFICE', 'HOSPITAL', 'CLINIC', 'PHARMACY',
  'LABORATORY', 'ADMINISTRATIVE', 'WAREHOUSE', 'FIELD_OFFICE', 'OTHER',
];

// ─── OFFICE_TYPE_LABELS ───────────────────────────────────────────────────────

describe('OFFICE_TYPE_LABELS', () => {
  it('has a non-empty label for every OfficeType', () => {
    for (const type of ALL_TYPES) {
      expect(OFFICE_TYPE_LABELS[type]).toBeTruthy();
      expect(typeof OFFICE_TYPE_LABELS[type]).toBe('string');
    }
  });

  it('contains exactly 10 entries', () => {
    expect(Object.keys(OFFICE_TYPE_LABELS)).toHaveLength(10);
  });
});

// ─── OFFICE_TYPE_OPTIONS ──────────────────────────────────────────────────────

describe('OFFICE_TYPE_OPTIONS', () => {
  it('has an option for every OfficeType', () => {
    expect(OFFICE_TYPE_OPTIONS).toHaveLength(10);
  });

  it('each option has matching label and value', () => {
    for (const opt of OFFICE_TYPE_OPTIONS) {
      expect(OFFICE_TYPE_LABELS[opt.value]).toBe(opt.label);
    }
  });
});

// ─── TYPE_COLORS ──────────────────────────────────────────────────────────────

describe('TYPE_COLORS', () => {
  it('has a bg and text entry for every OfficeType', () => {
    for (const type of ALL_TYPES) {
      const colors = TYPE_COLORS[type];
      expect(colors).toBeDefined();
      expect(colors.bg).toBeTruthy();
      expect(colors.text).toBeTruthy();
    }
  });

  it('HQ colors match spec §4.2', () => {
    expect(TYPE_COLORS.HQ).toEqual({ bg: '#ede9fe', text: '#6d28d9' });
  });

  it('HOSPITAL colors match spec §4.2', () => {
    expect(TYPE_COLORS.HOSPITAL).toEqual({ bg: '#fee2e2', text: '#dc2626' });
  });
});

// ─── getOfficePath ────────────────────────────────────────────────────────────

describe('getOfficePath', () => {
  const offices: OfficeLike[] = [
    { id: '1', name: 'Root', code: 'ROOT', officeDependencyId: null },
    { id: '2', name: 'Child', code: 'CHILD', officeDependencyId: '1' },
    { id: '3', name: null, code: 'NO-NAME', officeDependencyId: '2' },
  ];

  it('returns just the office name for a root office', () => {
    expect(getOfficePath('1', offices)).toBe('Root');
  });

  it('returns Root / Child for a one-level nested office', () => {
    expect(getOfficePath('2', offices)).toBe('Root / Child');
  });

  it('returns the full path for a deeply nested office', () => {
    expect(getOfficePath('3', offices)).toBe('Root / Child / NO-NAME');
  });

  it('falls back to code when name is null', () => {
    expect(getOfficePath('3', offices)).toContain('NO-NAME');
  });

  it('returns empty string for an unknown officeId', () => {
    expect(getOfficePath('999', offices)).toBe('');
  });
});
