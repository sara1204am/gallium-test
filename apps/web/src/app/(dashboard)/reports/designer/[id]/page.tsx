import { notFound, redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { verifyAccessToken, type AccessClaims } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { prisma } from '@/server/prisma';
import { enforceForUser } from '@/server/auth/acl';
import { ForbiddenError } from '@/server/http/errors';
import type { CanvasState } from '@ga10/shared';
import { DesignerWorkspace } from '@/components/reports/designer/DesignerWorkspace';

const DEFAULT_CANVAS: CanvasState = {
  schemaVersion: 1,
  pages: [
    {
      id: 'page-1',
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 36, right: 36, bottom: 36, left: 36 },
      elements: [],
    },
  ],
  selectedPageId: 'page-1',
  selectedElementIds: [],
};

export default async function DesignerPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;

  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAMES.access)?.value ?? '';
  let claims: AccessClaims;
  try {
    claims = await verifyAccessToken(token);
  } catch {
    throw new Error('unauthorized');
  }
  if (!claims) throw new Error('unauthorized');

  // Fine-grained ACL: report:template:write required to open the designer
  const allowed = await enforceForUser(prisma, claims.sub, claims.roles, 'report:template', 'write');
  if (!allowed) throw new ForbiddenError('report:template:write');

  const canPublish = await enforceForUser(prisma, claims.sub, claims.roles, 'report:template', 'publish');

  // ── "New template" mode — auto-create and redirect immediately ───────────
  if (id === 'new') {
    const newId = crypto.randomUUID();
    await prisma.reportTemplate.create({
      data: {
        id: newId,
        name: 'Nueva plantilla',
        slug: `template-${newId}`,
        category: 'general',
        tags: [],
        version: '1.0',
        engine: 'auto',
        canvasJson: DEFAULT_CANVAS as unknown as Parameters<typeof prisma.reportTemplate.create>[0]['data']['canvasJson'],
        datasources: [],
        parameters: [],
        ownerId: claims.sub,
        updatedAt: Date.now() / 1000,
      },
    });
    redirect(`/reports/designer/${newId}`);
  }

  // ── Existing template ─────────────────────────────────────────────────────
  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, name: true, version: true, canvasJson: true, datasources: true, isPublished: true },
  });

  if (!template) notFound();

  async function saveCanvas(state: CanvasState, datasources: unknown[]): Promise<void> {
    'use server';
    await prisma.reportTemplate.update({
      where: { id },
      data: {
        canvasJson:  state as unknown as Parameters<typeof prisma.reportTemplate.update>[0]['data']['canvasJson'],
        datasources: datasources as unknown as Parameters<typeof prisma.reportTemplate.update>[0]['data']['datasources'],
        updatedAt:   Date.now() / 1000,
      },
    });
  }

  async function publishTemplate(): Promise<void> {
    'use server';
    const t = await prisma.reportTemplate.findUnique({
      where: { id },
      select: {
        version: true, canvasJson: true, name: true, slug: true,
        category: true, tags: true, datasources: true, parameters: true,
        engine: true, ownerId: true,
      },
    });
    if (!t) return;

    const draftId = crypto.randomUUID();

    await prisma.$transaction([
      // 1. Mark the current template as published
      prisma.reportTemplate.update({
        where: { id },
        data: { isPublished: true, updatedAt: Date.now() / 1000 },
      }),
      // 2. Snapshot the published canvas as a version
      prisma.reportTemplateVersion.create({
        data: {
          id: crypto.randomUUID(),
          templateId: id,
          version: t.version,
          canvasJson: t.canvasJson as unknown as Parameters<typeof prisma.reportTemplateVersion.create>[0]['data']['canvasJson'],
          changelog: 'Published from designer',
          createdBy: claims?.sub ?? 'system',
        },
      }),
      // 3. Create a fresh draft copy for continued editing
      prisma.reportTemplate.create({
        data: {
          id: draftId,
          name: t.name,
          slug: `${t.slug}-draft-${draftId.slice(0, 8)}`,
          category: t.category ?? 'general',
          tags: t.tags as string[],
          version: t.version,
          engine: t.engine as 'auto' | 'frontend' | 'backend',
          canvasJson: t.canvasJson as unknown as Parameters<typeof prisma.reportTemplate.create>[0]['data']['canvasJson'],
          datasources: t.datasources as unknown as Parameters<typeof prisma.reportTemplate.create>[0]['data']['datasources'],
          parameters: t.parameters as unknown as Parameters<typeof prisma.reportTemplate.create>[0]['data']['parameters'],
          ownerId: t.ownerId,
          isPublished: false,
          updatedAt: Date.now() / 1000,
        },
      }),
    ]);
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <DesignerWorkspace
        templateId={template.id}
        templateName={template.name}
        templateVersion={template.version}
        initialCanvasState={(template.canvasJson as unknown as CanvasState) ?? DEFAULT_CANVAS}
        initialDatasources={(template.datasources as unknown as import('@ga10/shared').Datasource[]) ?? []}
        canPublish={canPublish}
        onSaveCanvas={saveCanvas}
        onPublish={publishTemplate}
      />
    </div>
  );
}
