import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { verifyAccessToken, type AccessClaims } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { prisma } from '@/server/prisma';
import { enforceForUser } from '@/server/auth/acl';
import { ForbiddenError } from '@/server/http/errors';
import type { CanvasState, Datasource, ParameterDef } from '@ga10/shared';
import { hasSignatureField } from '@ga10/shared';
import { effectiveTemplateParameters } from '@/server/reports/template-parameters';
import { publishTemplateVersion } from '@/server/reports/publish-template';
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

export default async function DesignerPage(props: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ setup?: string }>;
}) {
  const { id } = await props.params;
  const { setup } = (await props.searchParams) ?? {};
  const showDatasourceSetup = setup === 'datasources';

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
    select: { id: true, name: true, version: true, canvasJson: true, datasources: true, isPublished: true, parameters: true, publishedVersionId: true },
  });

  if (!template) notFound();

  // The snapshot currently served to end users — the workspace compares the live
  // draft against it to show the "Publish changes" state when they diverge.
  const publishedVersion = template.publishedVersionId
    ? await prisma.reportTemplateVersion.findUnique({
        where: { id: template.publishedVersionId },
        select: { canvasJson: true, datasources: true, version: true },
      })
    : null;

  async function saveCanvas(state: CanvasState, datasources: unknown[]): Promise<void> {
    'use server';
    // The presence of the interactive signature field on the canvas is the single
    // source of truth for requiresInteractiveSignature — derive it here so the flag
    // can never drift from what the user actually placed.
    //
    // Likewise, template.parameters is derived from each datasource's declared
    // params (merged with any manual params) so the generation prompt stays in
    // sync with what the queries' {{tokens}} need.
    const current = await prisma.reportTemplate.findUnique({
      where: { id },
      select: { parameters: true },
    });
    const parameters = effectiveTemplateParameters(
      datasources as Datasource[],
      (current?.parameters as unknown as ParameterDef[]) ?? [],
    );
    await prisma.reportTemplate.update({
      where: { id },
      data: {
        canvasJson:  state as unknown as Parameters<typeof prisma.reportTemplate.update>[0]['data']['canvasJson'],
        datasources: datasources as unknown as Parameters<typeof prisma.reportTemplate.update>[0]['data']['datasources'],
        parameters:  parameters as unknown as Parameters<typeof prisma.reportTemplate.update>[0]['data']['parameters'],
        requiresInteractiveSignature: hasSignatureField(state),
        updatedAt:   Date.now() / 1000,
      },
    });
  }

  async function publishTemplate(): Promise<string> {
    'use server';
    // Snapshots the current draft into a new integer version (v1, v2 …), bumps
    // the version, and repoints publishedVersionId — end-user generation reads
    // that snapshot, not the live draft. Shared with the templates-list PATCH.
    // Returns the new version string so the designer can update its label without
    // a full reload.
    const { version } = await publishTemplateVersion(prisma, { templateId: id, userId: claims?.sub ?? 'system', changelog: 'Published from designer' });
    return version;
  }

  async function unpublishTemplate(): Promise<void> {
    'use server';
    await prisma.reportTemplate.update({
      where: { id },
      data: { isPublished: false, lifecycleStatus: 'draft', updatedAt: Date.now() / 1000 },
    });
  }

  const tMarket = await getTranslations('reports.marketplace');

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {showDatasourceSetup && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 16px',
            background: 'var(--color-warning-bg, #fff7ed)',
            borderBottom: '1px solid var(--color-border)',
            color: 'var(--color-warning-fg, #9a3412)',
            fontSize: 13,
          }}
        >
          <i className="pi pi-exclamation-triangle" />
          <span>{tMarket('datasourceSetupNotice')}</span>
        </div>
      )}
      <DesignerWorkspace
        templateId={template.id}
        templateName={template.name}
        templateVersion={template.version}
        isPublished={template.isPublished}
        initialCanvasState={(template.canvasJson as unknown as CanvasState) ?? DEFAULT_CANVAS}
        initialDatasources={(template.datasources as unknown as import('@ga10/shared').Datasource[]) ?? []}
        publishedCanvasState={(publishedVersion?.canvasJson as unknown as CanvasState) ?? null}
        publishedDatasources={(publishedVersion?.datasources as unknown as import('@ga10/shared').Datasource[]) ?? null}
        canPublish={canPublish}
        onSaveCanvas={saveCanvas}
        onPublish={publishTemplate}
        onUnpublish={unpublishTemplate}
      />
    </div>
  );
}
