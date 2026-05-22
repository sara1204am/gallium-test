/**
 * Form Engine — UID utilities (server-only)
 *
 * Ported from casper-zn45/backend/src/routes/form-engine-author/lib.ts.
 * 8-char hex UID: 7 random nibbles + 1 XOR-checksum nibble.
 * Cross-table collision check is caller's responsibility (see collectUsedUids).
 */

import { randomBytes } from 'crypto';
import type { PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ─── UID generation ───────────────────────────────────────────────────────────

/** Generate an 8-char hex UID with a XOR checksum in the last nibble. */
export function generateFormUid(): string {
  const buf = randomBytes(4);
  const nibbles: number[] = [];
  for (let i = 0; i < 4; i++) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    nibbles.push((buf[i]! >> 4) & 0xf);
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    nibbles.push(buf[i]! & 0xf);
  }
  const seven = nibbles.slice(0, 7);
  let checksum = 0;
  for (const n of seven) checksum ^= n;
  return seven.map((n) => n.toString(16)).join('') + checksum.toString(16);
}

/** True if uid is 8 hex chars and the XOR checksum matches. */
export function validateFormUid(uid: unknown): boolean {
  if (typeof uid !== 'string' || uid.length !== 8) return false;
  const nibbles: number[] = [];
  for (const c of uid) {
    const n = parseInt(c, 16);
    if (Number.isNaN(n)) return false;
    nibbles.push(n);
  }
  let checksum = 0;
  for (let i = 0; i < 7; i++) checksum ^= nibbles[i] ?? 0;
  return checksum === (nibbles[7] ?? -1);
}

/** Generate a row id of the form `<prefix>_<hex(now)>`. Mirrors Casper's `_next_id`. */
export function nextRowId(prefix: string): string {
  return `${prefix}_${Math.floor(Date.now()).toString(16)}`;
}

// ─── Cross-table UID dedup ────────────────────────────────────────────────────

/**
 * Collect every UID currently in use across all form-engine tables so that a
 * freshly generated UID can be checked for cross-table collisions.
 * Ported from casper-zn45 lib.ts:collectUsedUids (single client edition).
 */
export async function collectUsedUids(tx: Tx): Promise<Set<string>> {
  const used = new Set<string>();

  const formRows = await (tx as PrismaClient).form_engine_workbench_form.findMany({
    select: { uid: true, fields: true, choiceLists: true, choiceListMeta: true },
  });

  for (const r of formRows) {
    if (r.uid) used.add(r.uid);
    const fields = r.fields as unknown[];
    if (Array.isArray(fields)) {
      for (const f of fields) {
        if (f && typeof f === 'object' && !Array.isArray(f)) {
          const uid = (f as Record<string, unknown>).uid;
          if (typeof uid === 'string') used.add(uid);
        }
      }
    }
    const cl = r.choiceLists as unknown;
    if (cl && typeof cl === 'object' && !Array.isArray(cl)) {
      for (const opts of Object.values(cl as Record<string, unknown>)) {
        if (Array.isArray(opts)) {
          for (const o of opts) {
            if (o && typeof o === 'object' && !Array.isArray(o)) {
              const uid = (o as Record<string, unknown>).uid;
              if (typeof uid === 'string') used.add(uid);
            }
          }
        }
      }
    }
    const cm = r.choiceListMeta as unknown;
    if (cm && typeof cm === 'object' && !Array.isArray(cm)) {
      for (const v of Object.values(cm as Record<string, unknown>)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          const uid = (v as Record<string, unknown>).uid;
          if (typeof uid === 'string') used.add(uid);
        }
      }
    }
  }

  // REQ-20: authoring catalogs now live in `catalog` (scope='project') with
  // the authoring uid/options on the `fe*` columns.
  const catRows = await (tx as PrismaClient).catalog.findMany({
    where: { scope: 'project' },
    select: { feUid: true, feOptions: true },
  });

  for (const r of catRows) {
    if (r.feUid) used.add(r.feUid);
    const opts = r.feOptions as unknown[];
    if (Array.isArray(opts)) {
      for (const o of opts) {
        if (o && typeof o === 'object' && !Array.isArray(o)) {
          const uid = (o as Record<string, unknown>).uid;
          if (typeof uid === 'string') used.add(uid);
        }
      }
    }
  }

  return used;
}

/**
 * Mint a UID guaranteed not to collide with anything in the supplied `used` set.
 * Mutates `used` to include the new UID. Returns null after 30 failed attempts
 * (effectively never at our cardinality).
 */
export function mintUniqueUid(used: Set<string>): string | null {
  for (let i = 0; i < 30; i++) {
    const cand = generateFormUid();
    if (!used.has(cand)) {
      used.add(cand);
      return cand;
    }
  }
  return null;
}

// ─── Field / choice-list UID stamping ─────────────────────────────────────────

/** Stamp a UID on every field-shaped object that lacks one. Mutates `fields`. */
export function ensureFieldUids(
  fields: unknown,
  used: Set<string>,
): void {
  if (!Array.isArray(fields)) return;
  for (const f of fields) {
    if (f && typeof f === 'object' && !Array.isArray(f)) {
      const fld = f as Record<string, unknown>;
      if (!fld.uid) {
        const u = mintUniqueUid(used);
        if (u) fld.uid = u;
      }
    }
  }
}

/**
 * Stamp UIDs on inline choice lists and their options. Mutates both inputs.
 * Returns the (possibly-new) `choiceListMeta` object.
 */
export function ensureChoiceListUids(
  choiceLists: unknown,
  choiceListMeta: unknown,
  used: Set<string>,
): Record<string, unknown> {
  if (!choiceLists || typeof choiceLists !== 'object' || Array.isArray(choiceLists)) {
    return (choiceListMeta as Record<string, unknown>) ?? {};
  }
  const meta: Record<string, unknown> =
    choiceListMeta && typeof choiceListMeta === 'object' && !Array.isArray(choiceListMeta)
      ? (choiceListMeta as Record<string, unknown>)
      : {};

  for (const [name, opts] of Object.entries(choiceLists as Record<string, unknown>)) {
    let entry = meta[name];
    if (!entry || typeof entry !== 'object') {
      entry = {};
      meta[name] = entry;
    }
    const entryObj = entry as Record<string, unknown>;
    if (!entryObj.uid) {
      const u = mintUniqueUid(used);
      if (u) entryObj.uid = u;
    }
    if (Array.isArray(opts)) {
      for (const o of opts) {
        if (o && typeof o === 'object' && !Array.isArray(o)) {
          const opt = o as Record<string, unknown>;
          if (!opt.uid) {
            const u = mintUniqueUid(used);
            if (u) opt.uid = u;
          }
        }
      }
    }
  }

  return meta;
}

/** Stamp item-level UIDs on catalog options missing one. Mutates `options`. */
export function ensureCatalogOptionUids(
  options: unknown,
  used: Set<string>,
): void {
  if (!Array.isArray(options)) return;
  for (const o of options) {
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      const opt = o as Record<string, unknown>;
      if (!opt.uid) {
        const u = mintUniqueUid(used);
        if (u) opt.uid = u;
      }
    }
  }
}
