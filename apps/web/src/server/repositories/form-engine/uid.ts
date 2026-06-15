/**
 * Form Engine — UID utilities (server-only)
 *
 * 8-char hex UID: 7 random nibbles + 1 XOR-checksum nibble. Cross-table
 * collision check is the caller's responsibility (see `collectUsedUids`).
 *
 * Restored + adapted from master `repositories/form-engine/uid.ts` for the new
 * `fe_*` Prisma models:
 *   - `form_engine_workbench_form` → `fe_workbench_form`, and its field list is
 *     now the single `schema` column (was `fields`).
 *   - authoring catalogs still live on the unified `catalog` table
 *     (scope='project') with the authoring uid/options on the `fe*` columns.
 */

import { randomBytes } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

// ─── UID generation ───────────────────────────────────────────────────────────

// UID scheme (REQUIREMENTS R13, greenfield): full 8-hex = 32 bits of randomness.
// The previous scheme spent the 8th nibble on an XOR checksum, giving only
// 28 bits and zero real integrity value (it caught no realistic corruption).
// Greenfield = no stored UIDs to stay compatible with, so we take the full 32.
const FORM_UID_REGEX = /^[0-9a-f]{8}$/;

/** Generate an 8-char hex UID with full 32-bit randomness (no checksum). */
export function generateFormUid(): string {
  return randomBytes(4).toString('hex');
}

/** True if uid is exactly 8 lowercase hex chars. */
export function validateFormUid(uid: unknown): boolean {
  return typeof uid === 'string' && FORM_UID_REGEX.test(uid);
}

/** Generate a row id of the form `<prefix>_<hex(now)>`. */
export function nextRowId(prefix: string): string {
  return `${prefix}_${Math.floor(Date.now()).toString(16)}`;
}

// ─── Cross-table UID dedup ────────────────────────────────────────────────────

/**
 * Collect every UID currently in use across all Form Engine tables so a
 * freshly generated UID can be checked for cross-table collisions. Scans:
 *   - `fe_workbench_form`: row uid + every leaf field uid in `schema` +
 *     inline `choiceLists` option uids + `choiceListMeta` entry uids;
 *   - `catalog` (scope='project'): `feUid` + `feOptions` option uids.
 */
export async function collectUsedUids(tx: Tx): Promise<Set<string>> {
  const used = new Set<string>();

  const formRows = await (tx as PrismaClient).fe_workbench_form.findMany({
    select: { uid: true, schema: true, choiceLists: true, choiceListMeta: true },
  });

  for (const r of formRows) {
    if (r.uid) used.add(r.uid);
    const fields = r.schema as unknown;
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

  // Authoring catalogs live on the unified `catalog` table (scope='project')
  // with the authoring uid/options on the `fe*` columns.
  const catRows = await (tx as PrismaClient).catalog.findMany({
    where: { scope: 'project' },
    select: { feUid: true, feOptions: true },
  });

  for (const r of catRows) {
    if (r.feUid) used.add(r.feUid);
    const opts = r.feOptions as unknown;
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
 * Mint a UID guaranteed not to collide with anything in the supplied `used`
 * set. Mutates `used` to include the new UID. Returns null after 30 failed
 * attempts (effectively never at our cardinality).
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

const CONTAINER_TYPES_FOR_UID: ReadonlySet<string> = new Set([
  'row',
  'column',
  'accordion',
  'tabs',
  'wizard',
]);

/** The nested child-element arrays of an authoring container. */
function containerChildSlots(c: Record<string, unknown>): unknown[][] {
  switch (c.type) {
    case 'row':
      return Array.isArray(c.fields) ? [c.fields] : [];
    case 'column':
      return Array.isArray(c.columns)
        ? (c.columns as Array<Record<string, unknown>>).map((s) => s.fields as unknown[])
        : [];
    case 'accordion':
      return Array.isArray(c.items)
        ? (c.items as Array<Record<string, unknown>>).map((s) => s.fields as unknown[])
        : [];
    case 'tabs':
      return Array.isArray(c.tabs)
        ? (c.tabs as Array<Record<string, unknown>>).map((s) => s.fields as unknown[])
        : [];
    case 'wizard':
      return Array.isArray(c.steps)
        ? (c.steps as Array<Record<string, unknown>>).map((s) => s.fields as unknown[])
        : [];
    default:
      return [];
  }
}

/**
 * Stamp a UID on every leaf field that lacks one. Mutates `fields`. Section
 * sentinels (`type:'title'`) and layout CONTAINERS carry no value identity, so
 * they are NOT stamped — but containers are RECURSED into so their nested leaves
 * still get a stable uid (R11).
 */
export function ensureFieldUids(fields: unknown, used: Set<string>): void {
  if (!Array.isArray(fields)) return;
  for (const f of fields) {
    if (f && typeof f === 'object' && !Array.isArray(f)) {
      const fld = f as Record<string, unknown>;
      if (fld.type === 'title') continue;
      if (typeof fld.type === 'string' && CONTAINER_TYPES_FOR_UID.has(fld.type)) {
        for (const slot of containerChildSlots(fld)) ensureFieldUids(slot, used);
        continue;
      }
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
export function ensureCatalogOptionUids(options: unknown, used: Set<string>): void {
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
