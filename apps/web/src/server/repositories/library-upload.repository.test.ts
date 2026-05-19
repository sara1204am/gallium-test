/**
 * Unit tests for the library repository extensions added by LU-1.
 *
 * All Prisma calls are mocked — no real DB connection required.
 * Tests focus on the function contracts, not Prisma internals.
 *
 * Covered functions (LU-1):
 *   - createFileVersion  (version increment, race-safety path via tx)
 *   - createUploadSession / findUploadSession / setUploadSessionStatus /
 *     findExpiredUploadSessions
 *   - swapLibraryFile    (bumps fileVersion, resets scanStatus = 'PENDING')
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PrismaClient } from '@prisma/client';

// ─── Mocks ────────────────────────────────────────────────────────────────────
// We build typed mock objects that mirror the Prisma API surface used by each
// repository function. Using `as unknown as PrismaClient` keeps the types honest
// without requiring a full Prisma mock library.

const mockFileVersionCreate = vi.fn();
const mockLibraryUpdate = vi.fn();
const mockSessionCreate = vi.fn();
const mockSessionFindUnique = vi.fn();
const mockSessionUpdate = vi.fn();
const mockSessionFindMany = vi.fn();

/** A minimal Prisma transaction client mock. */
function makeTxMock(fileVersionValue?: number) {
  return {
    library: {
      update: mockLibraryUpdate.mockResolvedValue({ fileVersion: fileVersionValue ?? 1 }),
    },
    library_file_version: {
      create: mockFileVersionCreate,
    },
  } as unknown as PrismaClient;
}

/** A minimal PrismaClient mock for non-transactional calls. */
const prisma = {
  library_upload_session: {
    create: mockSessionCreate,
    findUnique: mockSessionFindUnique,
    update: mockSessionUpdate,
    findMany: mockSessionFindMany,
  },
} as unknown as PrismaClient;

// ─── Import under test ────────────────────────────────────────────────────────

import {
  createFileVersion,
  createUploadSession,
  findUploadSession,
  setUploadSessionStatus,
  findExpiredUploadSessions,
  swapLibraryFile,
} from './library.repository';

// ─── Setup ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── createFileVersion ────────────────────────────────────────────────────────

describe('createFileVersion (LU-1)', () => {
  it('locks parent row and records the current fileVersion as the snapshot version', async () => {
    const tx = makeTxMock(3); // fileVersion = 3 on the parent
    mockFileVersionCreate.mockResolvedValueOnce({ id: 'ver-1', version: 3 });

    const result = await createFileVersion(tx, {
      libraryId: 'lib-1',
      fileKey: 'library/image/lib-1/old-file.png',
      fileName: 'old-file.png',
      fileSize: 2048,
      fileMime: 'image/png',
      scanStatus: 'CLEAN',
      replacedBy: 'user-1',
    });

    // Should have updated the parent (acquires row lock):
    expect(mockLibraryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'lib-1' },
      }),
    );

    // Should create the version snapshot with version = 3 (current fileVersion):
    expect(mockFileVersionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          libraryId: 'lib-1',
          version: 3,
          fileKey: 'library/image/lib-1/old-file.png',
          fileName: 'old-file.png',
          fileSize: 2048,
          fileMime: 'image/png',
          scanStatus: 'CLEAN',
          replacedBy: 'user-1',
        }),
      }),
    );

    expect(result.version).toBe(3);
    expect(result.id).toBe('ver-1');
  });

  it('works with fileVersion = 1 (first snapshot)', async () => {
    const tx = makeTxMock(1);
    mockFileVersionCreate.mockResolvedValueOnce({ id: 'ver-first', version: 1 });

    const result = await createFileVersion(tx, {
      libraryId: 'lib-2',
      fileKey: 'library/document/lib-2/first.pdf',
      fileName: 'first.pdf',
      fileSize: 512,
      fileMime: 'application/pdf',
      scanStatus: 'PENDING',
      replacedBy: 'user-2',
    });

    expect(result.version).toBe(1);
  });
});

// ─── createUploadSession ──────────────────────────────────────────────────────

describe('createUploadSession (LU-1)', () => {
  const sessionInput = {
    libraryId: 'lib-1',
    uploadId: 's3-upload-id-abc',
    fileKey: 'library/document/lib-1/uuid-file.pdf',
    fileMime: 'application/pdf',
    fileSize: 10_000_000,
    partSize: 8_388_608,
    totalParts: 2,
    kind: 'create' as const,
    createdBy: 'user-1',
    expiresAt: new Date(Date.now() + 86400_000),
  };

  const expectedSession = {
    id: 'session-1',
    ...sessionInput,
    status: 'active',
    createdAt: new Date(),
  };

  it('creates a session with status=active', async () => {
    mockSessionCreate.mockResolvedValueOnce(expectedSession);

    const result = await createUploadSession(prisma, sessionInput);

    expect(mockSessionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          libraryId: 'lib-1',
          uploadId: 's3-upload-id-abc',
          status: 'active',
          kind: 'create',
          createdBy: 'user-1',
        }),
      }),
    );
    expect(result.id).toBe('session-1');
    expect(result.status).toBe('active');
  });

  it('creates a replace-kind session', async () => {
    const replaceSession = { ...expectedSession, id: 'session-2', kind: 'replace' };
    mockSessionCreate.mockResolvedValueOnce(replaceSession);

    const result = await createUploadSession(prisma, { ...sessionInput, kind: 'replace' });
    expect(result.kind).toBe('replace');
  });
});

// ─── findUploadSession ────────────────────────────────────────────────────────

describe('findUploadSession (LU-1)', () => {
  it('returns the session when found', async () => {
    const session = {
      id: 'session-1',
      libraryId: 'lib-1',
      uploadId: 's3-upload-id',
      fileKey: 'library/document/lib-1/file.pdf',
      fileMime: 'application/pdf',
      fileSize: 1000,
      partSize: 8388608,
      totalParts: 1,
      status: 'active',
      kind: 'create',
      createdBy: 'user-1',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 86400_000),
    };
    mockSessionFindUnique.mockResolvedValueOnce(session);

    const result = await findUploadSession(prisma, 'session-1');
    expect(result).not.toBeNull();
    expect(result?.id).toBe('session-1');
    expect(result?.status).toBe('active');
  });

  it('returns null when not found', async () => {
    mockSessionFindUnique.mockResolvedValueOnce(null);
    const result = await findUploadSession(prisma, 'non-existent');
    expect(result).toBeNull();
  });
});

// ─── setUploadSessionStatus ───────────────────────────────────────────────────

describe('setUploadSessionStatus (LU-1)', () => {
  it.each([
    ['completed' as const],
    ['aborted' as const],
    ['expired' as const],
  ])('transitions session to status=%s', async (status) => {
    mockSessionUpdate.mockResolvedValueOnce({});

    await setUploadSessionStatus(prisma, 'session-1', status);

    expect(mockSessionUpdate).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: { status },
    });
  });
});

// ─── findExpiredUploadSessions ────────────────────────────────────────────────

describe('findExpiredUploadSessions (LU-1)', () => {
  it('queries sessions with status=active and expiresAt < now', async () => {
    const now = new Date();
    const expired = [
      { id: 's1', libraryId: 'l1', uploadId: 'uid1', fileKey: 'k1', expiresAt: new Date(now.getTime() - 1000) },
      { id: 's2', libraryId: 'l2', uploadId: 'uid2', fileKey: 'k2', expiresAt: new Date(now.getTime() - 2000) },
    ];
    mockSessionFindMany.mockResolvedValueOnce(expired);

    const result = await findExpiredUploadSessions(prisma, now);

    expect(mockSessionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'active',
          expiresAt: { lt: now },
        }),
      }),
    );
    expect(result).toHaveLength(2);
    expect(result[0]?.id).toBe('s1');
  });

  it('returns empty array when no expired sessions', async () => {
    mockSessionFindMany.mockResolvedValueOnce([]);
    const result = await findExpiredUploadSessions(prisma, new Date());
    expect(result).toHaveLength(0);
  });
});

// ─── swapLibraryFile ──────────────────────────────────────────────────────────

describe('swapLibraryFile (LU-1)', () => {
  it('bumps fileVersion, resets scanStatus to PENDING, and updates file columns', async () => {
    // swapLibraryFile calls tx.library.update — reuse the tx mock
    const tx = makeTxMock();

    await swapLibraryFile(tx, 'lib-1', {
      fileKey: 'library/image/lib-1/new-file.png',
      fileName: 'new-file.png',
      fileSize: 99_000,
      fileMime: 'image/png',
    });

    expect(mockLibraryUpdate).toHaveBeenCalledWith({
      where: { id: 'lib-1' },
      data: expect.objectContaining({
        fileKey: 'library/image/lib-1/new-file.png',
        fileName: 'new-file.png',
        fileSize: 99_000,
        fileMime: 'image/png',
        fileVersion: { increment: 1 },
        scanStatus: 'PENDING',
      }),
    });
  });
});
