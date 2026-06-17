// Search-index backfill + per-entity indexing config (semantic search).
//
// The semantic POST is gated only by `ai:*` and filters by entityType/officeId,
// NOT per-entity ACL. To avoid leaking data we (a) only index entity types whose
// authorization can be enforced from the index (entityType ACL + office_id
// scope), and (b) the semantic service re-filters every hit by the caller's ACL
// and office scope (see search.service.ts). Reports are intentionally NOT indexed
// — they are owner-scoped and the index has no owner column to filter on.

import type { PrismaClient } from '@prisma/client';
import { embedBatch, fmtVector } from '@/server/ai/embedding';
import { upsertSearchEntry } from '@/server/repositories/search-index.repository';

export interface IndexRow {
  entityId: string;
  content: string;
  officeId: string | null;
}

export interface IndexSource {
  /** Index entityType (singular), matched by the client's semanticHref. */
  type: string;
  /** ACL resource the caller must hold (read or write) to see these hits. */
  permission: string;
  /** resolveOfficeScope resource when office-scoped, else null. */
  scopeResource: string | null;
  fetch(prisma: PrismaClient): Promise<IndexRow[]>;
}

const join = (...parts: Array<string | null | undefined>) =>
  parts.map((p) => (p ?? '').trim()).filter(Boolean).join(' · ');

export const INDEX_SOURCES: IndexSource[] = [
  {
    type: 'beneficiary',
    permission: 'beneficiary:*',
    scopeResource: 'beneficiary:*',
    async fetch(prisma) {
      const rows = await prisma.beneficiary.findMany({
        where: { softDelete: false },
        select: { id: true, firstName: true, lastName: true, email: true, username: true, officeId: true },
      });
      return rows.map((b) => ({
        entityId: b.id,
        content: join(b.firstName, b.lastName, b.email, b.username),
        officeId: b.officeId,
      }));
    },
  },
  {
    type: 'dms',
    permission: 'dms:*',
    scopeResource: 'dms:*',
    async fetch(prisma) {
      const rows = await prisma.dms.findMany({
        where: { softDelete: false, scanStatus: { not: 'PENDING' } },
        select: { id: true, name: true, description: true, fileName: true, officeId: true },
      });
      return rows.map((d) => ({
        entityId: d.id,
        content: join(d.name, d.description, d.fileName),
        officeId: d.officeId,
      }));
    },
  },
  {
    type: 'form_definition',
    permission: 'form:*',
    scopeResource: null,
    async fetch(prisma) {
      const rows = await prisma.form_definition.findMany({
        where: { softDelete: false, status: 'active' },
        select: { slug: true, name: true, description: true },
      });
      // entityId = slug so the semantic href (/admin/form-engine/editor/{slug}) works.
      return rows.map((f) => ({
        entityId: f.slug,
        content: join(f.name, f.slug, f.description),
        officeId: null,
      }));
    },
  },
  {
    type: 'office',
    permission: 'office:*',
    scopeResource: 'office:*',
    async fetch(prisma) {
      const rows = await prisma.office.findMany({
        where: { softDelete: false },
        select: { id: true, name: true, code: true, addressCity: true },
      });
      return rows.map((o) => ({
        entityId: o.id,
        content: join(o.name, o.code, o.addressCity),
        officeId: o.id, // an office is scoped by its own id
      }));
    },
  },
  {
    type: 'user',
    permission: 'user:*',
    scopeResource: null, // admin-only module; holding user:* implies seeing all
    async fetch(prisma) {
      const rows = await prisma.user.findMany({
        where: { softDelete: false },
        select: { id: true, firstName: true, lastName: true, email: true, username: true },
      });
      return rows.map((u) => ({
        entityId: u.id,
        content: join(u.firstName, u.lastName, u.email, u.username),
        officeId: null,
      }));
    },
  },
];

/** Lookup an index source's auth metadata by entityType (used by the service). */
export function indexAuthFor(type: string): IndexSource | undefined {
  return INDEX_SOURCES.find((s) => s.type === type);
}

const EMBED_BATCH = 100;

export interface BackfillResult {
  type: string;
  indexed: number;
  skippedEmpty: number;
}

/**
 * Re-embed and upsert every indexable entity into search_index. Idempotent
 * (ON CONFLICT updates). Requires AI_KEY (embeddings). `onProgress` is optional.
 */
export async function backfillSearchIndex(
  prisma: PrismaClient,
  onProgress?: (msg: string) => void,
): Promise<BackfillResult[]> {
  const results: BackfillResult[] = [];

  for (const source of INDEX_SOURCES) {
    const rows = (await source.fetch(prisma)).filter((r) => r.content.length > 0);
    const skippedEmpty = 0;
    let indexed = 0;

    for (let i = 0; i < rows.length; i += EMBED_BATCH) {
      const chunk = rows.slice(i, i + EMBED_BATCH);
      const vectors = await embedBatch(chunk.map((r) => r.content));
      for (let j = 0; j < chunk.length; j++) {
        const row = chunk[j];
        const vec = vectors[j];
        if (!row || !vec || vec.length === 0) continue;
        await upsertSearchEntry(prisma, {
          entityType: source.type,
          entityId: row.entityId,
          content: row.content,
          vectorStr: fmtVector(vec),
          officeId: row.officeId,
        });
        indexed++;
      }
      onProgress?.(`${source.type}: ${Math.min(i + EMBED_BATCH, rows.length)}/${rows.length}`);
    }

    results.push({ type: source.type, indexed, skippedEmpty });
  }

  return results;
}
