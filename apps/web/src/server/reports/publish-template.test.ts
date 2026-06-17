import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { publishTemplateVersion, nextIntegerVersion } from './publish-template';
import type { CanvasState } from '@ga10/shared';

function canvasWith(x: number): CanvasState {
  return {
    schemaVersion: 1,
    selectedPageId: null,
    selectedElementIds: [],
    pages: [
      {
        id: 'p1', size: 'A4', orientation: 'portrait',
        margins: { top: 20, right: 20, bottom: 20, left: 20 },
        elements: [{ id: 'e1', type: 'text', x, y: 20, w: 100, h: 30, locked: false, visible: true, props: {} }],
      },
    ],
  };
}

function fakePrisma(canvasJson: CanvasState) {
  const create = vi.fn(async () => ({}));
  const update = vi.fn(async () => ({}));
  const prisma = {
    reportTemplate: {
      findUniqueOrThrow: vi.fn(async () => ({
        canvasJson, datasources: [], parameters: {}, engine: 'frontend',
        requiresSignature: false, signatureReason: null, verifyMode: 'qr', versions: [],
      })),
      update,
    },
    reportTemplateVersion: { create },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  } as unknown as PrismaClient;
  return { prisma, create, update };
}

describe('nextIntegerVersion', () => {
  it('starts at 1 and increments the max', () => {
    expect(nextIntegerVersion([])).toBe('1');
    expect(nextIntegerVersion(['1', '2', '5'])).toBe('6');
  });
});

describe('publishTemplateVersion lint gate (#3 / 2C)', () => {
  it('rejects with 422 when the draft has lint errors', async () => {
    const { prisma, create } = fakePrisma(canvasWith(9000)); // off-page element → error
    await expect(
      publishTemplateVersion(prisma, { templateId: 't1', userId: 'u1' }),
    ).rejects.toMatchObject({ status: 422, code: 'template_lint_failed' });
    expect(create).not.toHaveBeenCalled();
  });

  it('publishes a clean draft and returns the next version', async () => {
    const { prisma, create } = fakePrisma(canvasWith(40)); // well inside the page
    const res = await publishTemplateVersion(prisma, { templateId: 't1', userId: 'u1' });
    expect(res.version).toBe('1');
    expect(create).toHaveBeenCalledOnce();
  });
});
