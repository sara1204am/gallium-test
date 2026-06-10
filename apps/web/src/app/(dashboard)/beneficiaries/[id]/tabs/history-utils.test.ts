import { describe, expect, it } from 'vitest';
import { dayBucket, extractDiff, humanizeKey, opKind } from './history-utils';

describe('history-utils', () => {
  describe('opKind', () => {
    it('maps sub-entity creates to distinct kinds', () => {
      expect(opKind('dms', 'create')).toBe('upload');
      expect(opKind('alert', 'create')).toBe('send');
      expect(opKind('beneficiary_form_assignment', 'create')).toBe('assign');
      expect(opKind('beneficiary_note', 'create')).toBe('note');
      expect(opKind('beneficiary', 'create')).toBe('create');
    });
    it('always maps delete to delete and unknown updates to update', () => {
      expect(opKind('dms', 'delete')).toBe('delete');
      expect(opKind('beneficiary', 'update')).toBe('update');
    });
  });

  describe('extractDiff', () => {
    it('returns old→new for an update with before-state', () => {
      const rows = extractDiff({ data: { gradeLevel: 'Grade 9' }, before: { gradeLevel: 'Grade 8' } });
      expect(rows).toEqual([{ key: 'gradeLevel', old: 'Grade 8', new: 'Grade 9' }]);
    });
    it('keeps only the fields that actually changed when a before snapshot exists', () => {
      // The form re-submits every field; unchanged ones must not count as changes.
      const rows = extractDiff({
        data: { gradeLevel: 'Grade 9', email: 'a@b.c', cityCt: 'seville' },
        before: { gradeLevel: 'Grade 8', email: 'a@b.c', cityCt: 'seville' },
      });
      expect(rows).toEqual([{ key: 'gradeLevel', old: 'Grade 8', new: 'Grade 9' }]);
    });
    it('ignores bookkeeping columns (updatedAt) even if present', () => {
      const rows = extractDiff({ data: { updatedAt: 123, status: 'inactive' }, before: { updatedAt: 100, status: 'active' } });
      expect(rows).toEqual([{ key: 'status', old: 'active', new: 'inactive' }]);
    });
    it('returns new-only for a create (no before)', () => {
      const rows = extractDiff({ data: { fileName: 'report.pdf', categoryCt: 'academic' } });
      expect(rows).toEqual([
        { key: 'fileName', old: '', new: 'report.pdf' },
        { key: 'categoryCt', old: '', new: 'academic' },
      ]);
    });
    it('redacts secrets and drops empty rows', () => {
      const rows = extractDiff({ data: { password: 'x', firstName: '' } });
      expect(rows).toEqual([]);
    });
    it('renders removed values as old for a delete', () => {
      const rows = extractDiff({ before: { body: 'gone' }, where: { id: 'n1' } });
      expect(rows).toEqual([{ key: 'body', old: 'gone', new: '' }]);
    });
  });

  describe('humanizeKey', () => {
    it('strips catalog/id suffixes and title-cases', () => {
      expect(humanizeKey('genderCt')).toBe('Gender');
      expect(humanizeKey('maritalStatusCt')).toBe('Marital status');
      expect(humanizeKey('officeId')).toBe('Office');
      expect(humanizeKey('file_name')).toBe('File name');
    });
  });

  describe('dayBucket', () => {
    const now = new Date('2026-06-10T12:00:00Z');
    it('buckets same UTC day as today', () => {
      expect(dayBucket('2026-06-10T01:00:00Z', now)).toEqual({ kind: 'today' });
    });
    it('buckets the prior UTC day as yesterday', () => {
      expect(dayBucket('2026-06-09T23:00:00Z', now)).toEqual({ kind: 'yesterday' });
    });
    it('buckets older days as a date', () => {
      expect(dayBucket('2026-06-01T10:00:00Z', now)).toEqual({ kind: 'date', date: '2026-06-01T10:00:00Z' });
    });
  });
});
