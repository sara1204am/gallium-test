import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

/**
 * Draft → publish versioning (integer scheme: v1, v2, v3 …).
 *
 * A template's own `canvasJson`/`datasources`/`parameters` are the editable DRAFT.
 * Publishing takes a full snapshot into `ReportTemplateVersion` and points the
 * template's `publishedVersionId` at it. End-user generation reads that snapshot
 * (see `load-generation-source.ts`), so saved-but-unpublished draft edits never
 * reach end users until the next publish.
 */

/** Next integer version = max existing numeric version + 1 (first publish → "1"). */
export function nextIntegerVersion(existing: string[]): string {
  const max = existing.reduce((m, v) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return String(max + 1);
}

/**
 * Snapshot the current draft into a new published version, bump the integer
 * version, flip `isPublished`/`lifecycleStatus`, and repoint `publishedVersionId`.
 * Idempotent in effect: every call produces a fresh immutable version row.
 * Throws if the template does not exist.
 */
export async function publishTemplateVersion(
  prisma: PrismaClient,
  opts: { templateId: string; userId: string; changelog?: string },
): Promise<{ versionId: string; version: string }> {
  const t = await prisma.reportTemplate.findUniqueOrThrow({
    where: { id: opts.templateId },
    select: {
      canvasJson: true,
      datasources: true,
      parameters: true,
      engine: true,
      requiresSignature: true,
      requiresDocusealSignature: true,
      signatureReason: true,
      verifyMode: true,
      versions: { select: { version: true } },
    },
  });

  const version = nextIntegerVersion(t.versions.map((v) => v.version));
  const versionId = crypto.randomUUID();

  await prisma.$transaction([
    prisma.reportTemplateVersion.create({
      data: {
        id: versionId,
        templateId: opts.templateId,
        version,
        canvasJson: t.canvasJson as never,
        datasources: t.datasources as never,
        parameters: t.parameters as never,
        engine: t.engine,
        requiresSignature: t.requiresSignature,
        requiresDocusealSignature: t.requiresDocusealSignature,
        signatureReason: t.signatureReason ?? undefined,
        verifyMode: t.verifyMode,
        changelog: opts.changelog ?? `Published v${version}`,
        createdBy: opts.userId,
      },
    }),
    prisma.reportTemplate.update({
      where: { id: opts.templateId },
      // Keep lifecycleStatus in sync with isPublished (BL-03).
      data: {
        isPublished: true,
        lifecycleStatus: 'published',
        version,
        publishedVersionId: versionId,
        updatedAt: Date.now() / 1000,
      },
    }),
  ]);

  return { versionId, version };
}
