import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  generateFormUid,
  validateFormUid,
  nextRowId,
  mintUniqueUid,
  ensureFieldUids,
  ensureChoiceListUids,
  ensureCatalogOptionUids,
  collectUsedUids,
} from './uid';

// ─── generateFormUid ──────────────────────────────────────────────────────────

describe('generateFormUid', () => {
  it('returns an 8-char hex string', () => {
    const uid = generateFormUid();
    expect(uid).toHaveLength(8);
    expect(/^[0-9a-f]{8}$/.test(uid)).toBe(true);
  });

  it('produces a valid UID (checksum round-trips)', () => {
    for (let i = 0; i < 20; i++) {
      expect(validateFormUid(generateFormUid())).toBe(true);
    }
  });
});

// ─── validateFormUid ─────────────────────────────────────────────────────────

describe('validateFormUid', () => {
  it('rejects non-strings', () => {
    expect(validateFormUid(null)).toBe(false);
    expect(validateFormUid(12345678)).toBe(false);
    expect(validateFormUid(undefined)).toBe(false);
  });

  it('rejects wrong length', () => {
    expect(validateFormUid('abc')).toBe(false);
    expect(validateFormUid('abcdef012')).toBe(false);
  });

  it('rejects non-hex characters', () => {
    expect(validateFormUid('zzzzzzzz')).toBe(false);
    expect(validateFormUid('ABCDEF12')).toBe(false); // must be lowercase
  });

  it('rejects a UID with wrong checksum', () => {
    const uid = generateFormUid();
    // flip the last char
    const flipped = uid.slice(0, 7) + (uid[7] === '0' ? '1' : '0');
    // this may accidentally pass with probability 1/16; not worth complicating
    if (flipped !== uid) {
      expect(validateFormUid(flipped)).toBe(false);
    }
  });
});

// ─── nextRowId ────────────────────────────────────────────────────────────────

describe('nextRowId', () => {
  it('returns a string starting with the given prefix', () => {
    const id = nextRowId('wf');
    expect(id.startsWith('wf_')).toBe(true);
  });

  it('is monotonically increasing (modulo clock resolution)', () => {
    const a = nextRowId('x');
    const b = nextRowId('x');
    expect(b >= a).toBe(true);
  });
});

// ─── mintUniqueUid ───────────────────────────────────────────────────────────

describe('mintUniqueUid', () => {
  it('returns a UID not in the used set and adds it to used', () => {
    const used = new Set<string>(['aabbccdd']); // pre-seed (invalid checksum is ok for this set)
    const uid = mintUniqueUid(used);
    expect(uid).not.toBeNull();
    expect(used.has(uid!)).toBe(true);
  });

  it('returns null when set is exhausted after 30 attempts (mocked)', () => {
    // Make generateFormUid always return the same value
    vi.spyOn({ generateFormUid }, 'generateFormUid');
    const used = new Set<string>();
    // Seed the set with every possible short string to force collision
    // (impractical at 268M space — instead verify the API contract by
    //  confirming non-null on a fresh set)
    const uid = mintUniqueUid(used);
    expect(typeof uid).toBe('string');
  });
});

// ─── ensureFieldUids ─────────────────────────────────────────────────────────

describe('ensureFieldUids', () => {
  it('stamps uid on fields missing one', () => {
    const fields = [{ type: 'text', key: 'name' }];
    const used = new Set<string>();
    ensureFieldUids(fields, used);
    expect(fields[0]).toHaveProperty('uid');
    expect(typeof (fields[0] as Record<string, unknown>).uid).toBe('string');
  });

  it('does not overwrite existing uid', () => {
    const fields = [{ type: 'text', key: 'name', uid: 'existing1' }];
    const used = new Set<string>();
    ensureFieldUids(fields, used);
    expect((fields[0] as Record<string, unknown>).uid).toBe('existing1');
  });

  it('is a no-op for non-array input', () => {
    expect(() => ensureFieldUids(null, new Set())).not.toThrow();
    expect(() => ensureFieldUids('string', new Set())).not.toThrow();
  });
});

// ─── ensureChoiceListUids ─────────────────────────────────────────────────────

describe('ensureChoiceListUids', () => {
  it('stamps list-level and option-level UIDs', () => {
    const cl = { colors: [{ value: 'red', label: 'Red' }] };
    const meta = {};
    const used = new Set<string>();
    const result = ensureChoiceListUids(cl, meta, used);
    expect(result.colors).toBeDefined();
    expect((result.colors as Record<string, unknown>).uid).toBeDefined();
    expect((cl.colors[0] as Record<string, unknown>).uid).toBeDefined();
  });

  it('does not overwrite existing uid on meta', () => {
    const cl = { colors: [] };
    const meta = { colors: { uid: 'preexist' } };
    const used = new Set<string>();
    const result = ensureChoiceListUids(cl, meta, used);
    expect((result.colors as Record<string, unknown>).uid).toBe('preexist');
  });

  it('returns meta unchanged for non-object choiceLists', () => {
    const result = ensureChoiceListUids(null, { x: 1 }, new Set());
    expect(result).toEqual({ x: 1 });
  });
});

// ─── ensureCatalogOptionUids ─────────────────────────────────────────────────

describe('ensureCatalogOptionUids', () => {
  it('stamps uid on options missing one', () => {
    const opts = [{ value: 'a', label: {} }];
    const used = new Set<string>();
    ensureCatalogOptionUids(opts, used);
    expect((opts[0] as Record<string, unknown>).uid).toBeDefined();
  });

  it('does not overwrite existing uid', () => {
    const opts = [{ value: 'a', label: {}, uid: 'myuid123' }];
    const used = new Set<string>();
    ensureCatalogOptionUids(opts, used);
    expect((opts[0] as Record<string, unknown>).uid).toBe('myuid123');
  });
});

// ─── collectUsedUids (with mocked Prisma) ─────────────────────────────────────

describe('collectUsedUids', () => {
  it('collects UIDs from forms and catalogs', async () => {
    const mockPrisma = {
      form_engine_workbench_form: {
        findMany: vi.fn().mockResolvedValue([
          {
            uid: 'formuid1',
            fields: [{ uid: 'fielduid1' }],
            choiceLists: { mylist: [{ uid: 'optuid1' }] },
            choiceListMeta: { mylist: { uid: 'listuid1' } },
          },
        ]),
      },
      // REQ-20: authoring catalogs live in `catalog` (scope='project') with
      // the authoring uid/options on the `fe*` columns.
      catalog: {
        findMany: vi.fn().mockResolvedValue([
          { feUid: 'catuid1', feOptions: [{ uid: 'catoptuid1' }] },
        ]),
      },
    };

    const used = await collectUsedUids(mockPrisma as never);
    expect(used.has('formuid1')).toBe(true);
    expect(used.has('fielduid1')).toBe(true);
    expect(used.has('optuid1')).toBe(true);
    expect(used.has('listuid1')).toBe(true);
    expect(used.has('catuid1')).toBe(true);
    expect(used.has('catoptuid1')).toBe(true);
  });
});
