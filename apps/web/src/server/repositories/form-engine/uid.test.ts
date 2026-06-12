import { describe, expect, it, vi } from 'vitest';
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

  it('produces a UID that validates (32-bit random hex)', () => {
    for (let i = 0; i < 20; i++) {
      expect(validateFormUid(generateFormUid())).toBe(true);
    }
  });

  it('uses the full 32-bit space (8th nibble is not a derived checksum)', () => {
    // With a checksum the last nibble is determined by the first 7; without it
    // all 16 last-nibble values must appear across enough samples.
    const lastNibbles = new Set<string>();
    for (let i = 0; i < 400; i++) lastNibbles.add(generateFormUid()[7]!);
    expect(lastNibbles.size).toBe(16);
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

  it('accepts any 8-char lowercase hex (no checksum constraint — greenfield R13)', () => {
    expect(validateFormUid('00000000')).toBe(true);
    expect(validateFormUid('deadbeef')).toBe(true);
    expect(validateFormUid('ffffffff')).toBe(true);
  });
});

// ─── nextRowId ────────────────────────────────────────────────────────────────

describe('nextRowId', () => {
  it('returns a string starting with the given prefix', () => {
    expect(nextRowId('wf').startsWith('wf_')).toBe(true);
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
    const used = new Set<string>(['aabbccdd']);
    const uid = mintUniqueUid(used);
    expect(uid).not.toBeNull();
    expect(used.has(uid!)).toBe(true);
  });
});

// ─── ensureFieldUids ─────────────────────────────────────────────────────────

describe('ensureFieldUids', () => {
  it('stamps uid on fields missing one', () => {
    const fields = [{ type: 'text', key: 'name' }];
    ensureFieldUids(fields, new Set());
    expect(fields[0]).toHaveProperty('uid');
    expect(typeof (fields[0] as Record<string, unknown>).uid).toBe('string');
  });

  it('does not overwrite existing uid', () => {
    const fields = [{ type: 'text', key: 'name', uid: 'existing1' }];
    ensureFieldUids(fields, new Set());
    expect((fields[0] as Record<string, unknown>).uid).toBe('existing1');
  });

  it('skips section sentinels (type:title)', () => {
    const fields = [{ type: 'title', text: 'Section', style: 'section' }];
    ensureFieldUids(fields, new Set());
    expect(fields[0]).not.toHaveProperty('uid');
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
    const result = ensureChoiceListUids(cl, {}, new Set());
    expect(result.colors).toBeDefined();
    expect((result.colors as Record<string, unknown>).uid).toBeDefined();
    expect((cl.colors[0] as Record<string, unknown>).uid).toBeDefined();
  });

  it('does not overwrite existing uid on meta', () => {
    const result = ensureChoiceListUids(
      { colors: [] },
      { colors: { uid: 'preexist' } },
      new Set(),
    );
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
    ensureCatalogOptionUids(opts, new Set());
    expect((opts[0] as Record<string, unknown>).uid).toBeDefined();
  });

  it('does not overwrite existing uid', () => {
    const opts = [{ value: 'a', label: {}, uid: 'myuid123' }];
    ensureCatalogOptionUids(opts, new Set());
    expect((opts[0] as Record<string, unknown>).uid).toBe('myuid123');
  });
});

// ─── collectUsedUids (with mocked Prisma) ─────────────────────────────────────

describe('collectUsedUids', () => {
  it('collects UIDs from forms (schema column) and catalogs', async () => {
    const mockPrisma = {
      fe_workbench_form: {
        findMany: vi.fn().mockResolvedValue([
          {
            uid: 'formuid1',
            // The field list lives on `schema` now (was `fields`).
            schema: [{ uid: 'fielduid1' }],
            choiceLists: { mylist: [{ uid: 'optuid1' }] },
            choiceListMeta: { mylist: { uid: 'listuid1' } },
          },
        ]),
      },
      // Authoring catalogs live on `catalog` (scope='project') with the
      // authoring uid/options on the `fe*` columns.
      catalog: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ feUid: 'catuid1', feOptions: [{ uid: 'catoptuid1' }] }]),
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

describe('ensureFieldUids — containers (R11)', () => {
  it('does NOT stamp a uid on the container, but DOES stamp nested leaves', () => {
    const schema = [
      { type: 'row', fields: [{ type: 'text', key: 'a' }, { type: 'text', key: 'b' }] },
    ];
    ensureFieldUids(schema, new Set());
    const row = schema[0] as Record<string, unknown>;
    expect(row.uid).toBeUndefined();                          // container: no uid
    const fields = row.fields as Array<Record<string, unknown>>;
    expect(typeof fields[0]!.uid).toBe('string');             // nested leaf: uid stamped
    expect(typeof fields[1]!.uid).toBe('string');
  });
  it('recurses into wizard steps', () => {
    const schema = [
      { type: 'wizard', steps: [{ key: 's', label: 'S', fields: [{ type: 'text', key: 'x' }] }] },
    ];
    ensureFieldUids(schema, new Set());
    const step = (schema[0] as { steps: Array<{ fields: Array<Record<string, unknown>> }> }).steps[0]!;
    expect(typeof step.fields[0]!.uid).toBe('string');
  });
});
