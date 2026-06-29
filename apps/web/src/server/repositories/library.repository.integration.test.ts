import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './library.repository';

// `library.createdBy`/`officeId`/`userId` columns are loose VarChar (no FK to
// user/office), so no parent rows are needed — only `libraryId` is a real FK.
// Short, distinct values keep us clear of unique constraints (quickLink) across
// concurrently-running test files. Each test rolls back, so nothing persists.

const CB = 'lib-cb-user';

describeIntegration('library.repository (integration)', () => {
  it('createItem → findItemById round-trip (draft, file fields)', async () => {
    await withRollback(async (tx) => {
      const item = await repo.createItem(tx as never, {
        name: 'LibAlphaUniq',
        description: 'desc',
        type: 'document',
        createdBy: CB,
        fileKey: 'lib/alpha/file.pdf',
        fileName: 'file.pdf',
        fileSize: 123,
        fileMime: 'application/pdf',
        tags: ['t1', 't2'],
      });
      expect(item.id).toBeTruthy();
      expect(item.status).toBe('draft');
      expect(item.scanStatus).toBe('PENDING'); // fileKey present ⇒ PENDING

      const found = await repo.findItemById(tx as never, item.id);
      expect(found).toMatchObject({ name: 'LibAlphaUniq', type: 'document', fileKey: 'lib/alpha/file.pdf' });
    });
  });

  // NOTE: `findAllItems` is intentionally NOT covered here — it internally calls
  // `prisma.$transaction([count, findMany])` (the array/batch form), which is not
  // available on the interactive `Prisma.TransactionClient` the rollback harness
  // provides (`$transaction is not a function`). Its where-building, enrichment
  // (lastAccessed/favorited) and cursor logic are exercised indirectly via
  // countLibrary/findTop/logAccess/addFavorite below; covering it directly would
  // require either a non-rollback harness or a source change (out of scope).

  it('updateItem merges fields and bumps updatedAt', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'UpdMeUniq', type: 'document', createdBy: CB });
      const updated = await repo.updateItem(tx as never, it.id, {
        name: 'UpdatedNameUniq',
        description: 'new desc',
        tags: ['x'],
        updatedBy: CB,
      });
      expect(updated).toMatchObject({ name: 'UpdatedNameUniq', description: 'new desc', updatedBy: CB });
      expect(updated.tags).toEqual(['x']);
    });
  });

  it('countLibrary + findTop are office-scoped and exclude soft-deleted', async () => {
    await withRollback(async (tx) => {
      const o1 = 'lib-off-1';
      const a = await repo.createItem(tx as never, { name: 'CntAUniq', type: 'document', createdBy: CB, officeId: o1 });
      const b = await repo.createItem(tx as never, { name: 'CntBUniq', type: 'document', createdBy: CB, officeId: o1 });
      const del = await repo.createItem(tx as never, { name: 'CntDelUniq', type: 'document', createdBy: CB, officeId: o1 });
      await repo.setStatus(tx as never, a.id, 'published', CB);
      await repo.setStatus(tx as never, b.id, 'published', CB);
      await repo.incrementView(tx as never, a.id);
      await repo.incrementView(tx as never, a.id);
      await repo.incrementView(tx as never, b.id);
      await repo.softDeleteItem(tx as never, del.id);

      expect(await repo.countLibrary(tx as never, { officeIds: [o1] })).toBe(2);
      expect(await repo.countLibrary(tx as never, { officeIds: ['lib-off-other'] })).toBe(0);

      const top = await repo.findTop(tx as never, { officeIds: [o1], orderBy: 'viewCount', limit: 5 });
      expect(top.map((r) => r.id)).toEqual([a.id, b.id]); // a (2 views) before b (1 view)
    });
  });

  it('favorites: add (idempotent) / isFavorited / listFavoriteIds / remove', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'FavUniq', type: 'document', createdBy: CB });
      await repo.addFavorite(tx as never, CB, it.id);
      await repo.addFavorite(tx as never, CB, it.id); // idempotent upsert
      expect(await repo.isFavorited(tx as never, CB, it.id)).toBe(true);
      expect(await repo.listFavoriteIds(tx as never, CB)).toContain(it.id);

      await repo.removeFavorite(tx as never, CB, it.id);
      expect(await repo.isFavorited(tx as never, CB, it.id)).toBe(false);
    });
  });

  it('access log: logAccess / lastAccessedAt / listAccessLogs / dailyAccessCounts', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'LogUniq', type: 'document', createdBy: CB });
      await repo.logAccess(tx as never, { libraryId: it.id, actionType: 'view', userId: CB });
      await repo.logAccess(tx as never, { libraryId: it.id, actionType: 'download', userId: CB });
      await repo.logAccess(tx as never, { libraryId: it.id, actionType: 'quick_link' });

      expect(await repo.lastAccessedAt(tx as never, it.id)).toBeInstanceOf(Date);

      const logs = await repo.listAccessLogs(tx as never, it.id, undefined, 20);
      expect(logs.items).toHaveLength(3);

      const daily = await repo.dailyAccessCounts(tx as never, it.id, 30);
      const totals = daily.reduce((acc, d) => ({ views: acc.views + d.views, downloads: acc.downloads + d.downloads }), { views: 0, downloads: 0 });
      expect(totals.views).toBe(2); // view + quick_link
      expect(totals.downloads).toBe(1);
    });
  });

  it('quick-link: setQuickLink + findItemByQuickLink (published only)', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'QlUniq', type: 'link', createdBy: CB, url: 'https://x' });
      await repo.setQuickLink(tx as never, it.id, 'ql-slug-uniq');

      // not published yet ⇒ not resolvable
      expect(await repo.findItemByQuickLink(tx as never, 'ql-slug-uniq')).toBeNull();

      await repo.setStatus(tx as never, it.id, 'published', CB);
      const found = await repo.findItemByQuickLink(tx as never, 'ql-slug-uniq');
      expect(found?.id).toBe(it.id);
    });
  });

  it('findExpiredItems returns only published, past-expiry, non-deleted items', async () => {
    await withRollback(async (tx) => {
      const past = new Date(Date.now() - 60_000);
      const future = new Date(Date.now() + 60_000);
      const expired = await repo.createItem(tx as never, { name: 'ExpUniq', type: 'document', createdBy: CB, expiresAt: past });
      const fresh = await repo.createItem(tx as never, { name: 'FreshUniq', type: 'document', createdBy: CB, expiresAt: future });
      await repo.setStatus(tx as never, expired.id, 'published', CB);
      await repo.setStatus(tx as never, fresh.id, 'published', CB);

      const ids = (await repo.findExpiredItems(tx as never)).map((r) => r.id);
      expect(ids).toContain(expired.id);
      expect(ids).not.toContain(fresh.id);
    });
  });

  it('confirmUploadFile sets scanStatus', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'ScanUniq', type: 'document', createdBy: CB, fileKey: 'k' });
      await repo.confirmUploadFile(tx as never, it.id, 'CLEAN');
      const found = await repo.findItemById(tx as never, it.id);
      expect(found?.scanStatus).toBe('CLEAN');
    });
  });

  it('softDeleteItem hides the item from findItemById', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'DelUniq', type: 'document', createdBy: CB });
      await repo.softDeleteItem(tx as never, it.id);
      expect(await repo.findItemById(tx as never, it.id)).toBeNull();
    });
  });

  it('attachments: attach / findAttachmentsByEntity / detach', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'AttUniq', type: 'document', createdBy: CB });
      const att = await repo.attachItem(tx as never, {
        libraryId: it.id,
        entityType: 'beneficiary',
        entityId: 'ben-1',
        note: 'see this',
        createdBy: CB,
      });
      const list = await repo.findAttachmentsByEntity(tx as never, 'beneficiary', 'ben-1');
      expect(list.map((a) => a.id)).toEqual([att.id]);
      expect(list[0]?.note).toBe('see this');

      await repo.detachItem(tx as never, att.id);
      expect(await repo.findAttachmentsByEntity(tx as never, 'beneficiary', 'ben-1')).toHaveLength(0);
    });
  });

  it('progress: upsertProgress (insert then update) / findProgress', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'ProgUniq', type: 'video', createdBy: CB });
      await repo.upsertProgress(tx as never, it.id, CB, 25, { sec: 10 });
      expect(await repo.findProgress(tx as never, it.id, CB)).toMatchObject({ progressPct: 25 });

      await repo.upsertProgress(tx as never, it.id, CB, 80, { sec: 99 });
      const p = await repo.findProgress(tx as never, it.id, CB);
      expect(p?.progressPct).toBe(80);
      expect(p?.lastPosition).toMatchObject({ sec: 99 });
    });
  });

  it('file versions + swap: createFileVersion snapshots current, swapLibraryFile bumps version', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, {
        name: 'VerUniq',
        type: 'document',
        createdBy: CB,
        fileKey: 'v1/key',
        fileName: 'v1.pdf',
        fileSize: 10,
        fileMime: 'application/pdf',
      });
      // Snapshot the current (version 1) file, then swap in the new one.
      const snap = await repo.createFileVersion(tx, {
        libraryId: it.id,
        fileKey: 'v1/key',
        fileName: 'v1.pdf',
        fileSize: 10,
        fileMime: 'application/pdf',
        scanStatus: 'CLEAN',
        replacedBy: CB,
      });
      expect(snap.version).toBe(1);
      await repo.swapLibraryFile(tx, it.id, { fileKey: 'v2/key', fileName: 'v2.pdf', fileSize: 20, fileMime: 'application/pdf' });

      const after = await repo.findItemById(tx as never, it.id);
      expect(after?.fileKey).toBe('v2/key');
      expect(after?.scanStatus).toBe('PENDING'); // reset on swap

      const versions = await repo.listFileVersions(tx as never, it.id);
      expect(versions.map((v) => v.version)).toEqual([1]);
      expect(versions[0]?.fileKey).toBe('v1/key');
    });
  });

  it('upload sessions: create / find / setStatus / findExpiredUploadSessions', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'UpSessUniq', type: 'document', createdBy: CB });
      const past = new Date(Date.now() - 60_000);
      const future = new Date(Date.now() + 60_000);

      const active = await repo.createUploadSession(tx as never, {
        libraryId: it.id, uploadId: 'up-1', fileKey: 'k1', fileMime: 'application/pdf',
        fileSize: 100, partSize: 50, totalParts: 2, kind: 'create', createdBy: CB, expiresAt: future,
      });
      expect(active.status).toBe('active');
      expect(await repo.findUploadSession(tx as never, active.id)).toMatchObject({ uploadId: 'up-1' });

      const expiredSess = await repo.createUploadSession(tx as never, {
        libraryId: it.id, uploadId: 'up-2', fileKey: 'k2', fileMime: 'application/pdf',
        fileSize: 100, partSize: 50, totalParts: 2, kind: 'replace', createdBy: CB, expiresAt: past,
      });
      const expired = await repo.findExpiredUploadSessions(tx as never, new Date());
      expect(expired.map((s) => s.id)).toContain(expiredSess.id);
      expect(expired.map((s) => s.id)).not.toContain(active.id);

      await repo.setUploadSessionStatus(tx as never, active.id, 'completed');
      expect(await repo.findUploadSession(tx as never, active.id)).toMatchObject({ status: 'completed' });
    });
  });

  it('AI helpers: setLibraryAiSummary / setLibraryAiTranscript / mergeLibraryTags / findItemForEmbed', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'AiUniq', type: 'document', createdBy: CB, tags: ['a', 'b'] });
      await repo.setLibraryAiSummary(tx as never, it.id, 'a summary');
      await repo.setLibraryAiTranscript(tx as never, it.id, 'a transcript');
      await repo.mergeLibraryTags(tx as never, it.id, ['b', 'c']);

      const found = await repo.findItemById(tx as never, it.id);
      expect(found?.aiSummary).toBe('a summary');
      expect(found?.aiTranscript).toBe('a transcript');
      expect(new Set(found?.tags as string[])).toEqual(new Set(['a', 'b', 'c']));

      const forEmbed = await repo.findItemForEmbed(tx as never, it.id);
      expect(forEmbed).toMatchObject({ id: it.id, name: 'AiUniq', type: 'document' });
    });
  });

  it('semantic search: setLibraryEmbedding then findItemsByEmbedding (cosine) finds the item', async () => {
    await withRollback(async (tx) => {
      const it = await repo.createItem(tx as never, { name: 'EmbUniq', type: 'document', createdBy: CB, officeId: 'lib-off-emb' });
      await repo.setStatus(tx as never, it.id, 'published', CB);
      // 1536-dim unit-ish vector: first component 1, rest 0.
      const vec = `[${['1', ...Array(1535).fill('0')].join(',')}]`;
      await repo.setLibraryEmbedding(tx as never, it.id, vec);

      const all = await repo.findItemsByEmbedding(tx as never, { vectorStr: vec, limit: 5 });
      expect(all.map((r) => r.id)).toContain(it.id);

      const scoped = await repo.findItemsByEmbedding(tx as never, { vectorStr: vec, limit: 5, officeIds: ['lib-off-emb'] });
      expect(scoped.map((r) => r.id)).toContain(it.id);

      const otherOffice = await repo.findItemsByEmbedding(tx as never, { vectorStr: vec, limit: 5, officeIds: ['lib-off-none'] });
      expect(otherOffice.map((r) => r.id)).not.toContain(it.id);
    });
  });
});
