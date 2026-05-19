import { describe, expect, it } from 'vitest';
import { coerceVCardEmails, coerceVCardPhones, serialiseVCard } from './vcard';

describe('serialiseVCard', () => {
  it('emits a minimal valid vCard 3.0 envelope', () => {
    const out = serialiseVCard({ id: 'c1', firstName: 'Ana', lastName: 'García' });
    expect(out).toMatch(/^BEGIN:VCARD\r\n/);
    expect(out).toMatch(/\r\nVERSION:3\.0\r\n/);
    expect(out).toMatch(/\r\nEND:VCARD\r\n$/);
    expect(out).toContain('N:García;Ana;;;');
    expect(out).toContain('FN:Ana García');
    expect(out).toContain('UID:urn:gallium:contact:c1');
  });

  it('uses CRLF line endings throughout', () => {
    const out = serialiseVCard({ id: 'c1', firstName: 'A', lastName: 'B' });
    // No bare LF without preceding CR.
    expect(out.match(/(?<!\r)\n/g)).toBeNull();
  });

  it('escapes commas, semicolons, backslashes, and newlines in values', () => {
    const out = serialiseVCard({
      id: 'c1',
      firstName: 'Jane',
      lastName: 'Doe',
      organization: 'Acme, Inc.; back\\slash\nnext line',
    });
    expect(out).toContain('ORG:Acme\\, Inc.\\; back\\\\slash\\nnext line');
  });

  it('preserves structural semicolons inside N (does not double-escape)', () => {
    const out = serialiseVCard({
      id: 'c1',
      firstName: 'Last; with semi',
      lastName: 'Family',
    });
    // Family;Given;;; — the GIVEN component has its internal ';' escaped, but
    // the four structural ';' separators must remain.
    expect(out).toMatch(/\r\nN:Family;Last\\; with semi;;;\r\n/);
  });

  it('emits emails with PREF and TYPE parameters', () => {
    const out = serialiseVCard({
      id: 'c1',
      firstName: 'A',
      lastName: 'B',
      emails: [
        { value: 'work@a.com', type: 'work', primary: true },
        { value: 'home@a.com', type: 'home' },
      ],
    });
    expect(out).toContain('EMAIL;TYPE=WORK,PREF:work@a.com');
    expect(out).toContain('EMAIL;TYPE=HOME:home@a.com');
  });

  it('emits phones with TYPE parameters', () => {
    const out = serialiseVCard({
      id: 'c1',
      firstName: 'A',
      lastName: 'B',
      phones: [{ value: '+34 600 000 000', type: 'cell', primary: true }],
    });
    expect(out).toContain('TEL;TYPE=CELL,PREF:+34 600 000 000');
  });

  it('emits ADR with the address in the street component', () => {
    const out = serialiseVCard({
      id: 'c1',
      firstName: 'A',
      lastName: 'B',
      address: 'Calle Alcalá 1, Madrid, Spain',
    });
    expect(out).toContain('ADR;TYPE=WORK:;;Calle Alcalá 1\\, Madrid\\, Spain;;;;');
  });

  it('emits GEO with comma-separated lat,lng to 6 decimals', () => {
    const out = serialiseVCard({
      id: 'c1',
      firstName: 'A',
      lastName: 'B',
      latitude: 40.4168,
      longitude: -3.7038,
    });
    expect(out).toContain('GEO:40.416800,-3.703800');
  });

  it('skips GEO when only one of lat/lng is present', () => {
    const out = serialiseVCard({
      id: 'c1',
      firstName: 'A',
      lastName: 'B',
      latitude: 40.4,
      longitude: null,
    });
    expect(out).not.toContain('GEO:');
  });

  it('emits PHOTO from gravatar hash', () => {
    const out = serialiseVCard({
      id: 'c1',
      firstName: 'A',
      lastName: 'B',
      gravatarHash: 'abc123',
    });
    expect(out).toContain('PHOTO;VALUE=URI:https://www.gravatar.com/avatar/abc123?d=identicon&s=256');
  });

  it('folds long lines at 75 octets', () => {
    const longNote = 'x'.repeat(200);
    const out = serialiseVCard({ id: 'c1', firstName: 'A', lastName: 'B', notes: longNote });
    // Each fold introduces a CRLF followed by a space. Find the NOTE line.
    const noteBlock = out.split(CRLF_TOKEN()).filter((l) => l.startsWith('NOTE:') || l.startsWith(' '));
    // First line plus several continuation lines that start with a space.
    expect(noteBlock.length).toBeGreaterThan(1);
    for (const line of noteBlock) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    }
  });
});

function CRLF_TOKEN() {
  return '\r\n';
}

describe('coerceVCardEmails / coerceVCardPhones', () => {
  it('falls back to legacy single email when JSON is empty', () => {
    expect(coerceVCardEmails([], 'a@b.com')).toEqual([{ value: 'a@b.com', primary: true }]);
  });

  it('accepts array of strings', () => {
    expect(coerceVCardEmails(['x@y.com', 'p@q.com'], null)).toEqual([
      { value: 'x@y.com' },
      { value: 'p@q.com' },
    ]);
  });

  it('accepts array of v2 objects with type + primary', () => {
    const r = coerceVCardEmails(
      [{ value: 'w@a.com', label: 'work', primary: true }, { value: 'h@a.com', label: 'home' }],
      null,
    );
    expect(r).toEqual([
      { value: 'w@a.com', type: 'work', primary: true },
      { value: 'h@a.com', type: 'home', primary: false },
    ]);
  });

  it('coerces phone labels to vCard phone types', () => {
    const r = coerceVCardPhones([{ value: '+1', label: 'cell' }, { value: '+2', label: 'fax' }], null);
    expect(r).toEqual([
      { value: '+1', type: 'cell', primary: false },
      { value: '+2', type: 'fax', primary: false },
    ]);
  });

  it('ignores garbage labels (no type set)', () => {
    const r = coerceVCardEmails([{ value: 'x@y.com', label: 'unknown' }], null);
    expect(r).toEqual([{ value: 'x@y.com', type: undefined, primary: false }]);
  });

  it('drops malformed entries silently', () => {
    const r = coerceVCardEmails(['ok@a.com', null, 42, { noValue: true }, { value: 'p@q.com' }], null);
    expect(r).toEqual([{ value: 'ok@a.com' }, { value: 'p@q.com', type: undefined, primary: false }]);
  });
});
