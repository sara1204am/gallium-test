import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { NotFoundError, ForbiddenError, ConflictError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { z } from 'zod';
import { isReportPublisher } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ isPublished: z.boolean() });

export const PATCH = withAuth<{ id: string }>(async ({ req, params, claims }) => {
  const { id } = await params;

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return error(400, 'invalid_body');
  }

  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, ownerId: true, canvasJson: true, version: true, lifecycleStatus: true },
  });
  if (!template) throw new NotFoundError(`Template ${id}`);

  // P1-3: admin-override sourced from Casbin (report:publish write) instead of a
  // hardcoded role-name comparison, so user-level grants/denies are honored.
  const isAdmin = await isReportPublisher({ userId: claims.sub, roles: claims.roles });
  if (!isAdmin && template.ownerId !== claims.sub) {
    throw new ForbiddenError('not_your_template');
  }

  // D4: while a template is in_review it must go through approve/reject — no
  // direct-publish bypass of the review it was submitted to.
  if (body.isPublished && template.lifecycleStatus === 'in_review') {
    throw new ConflictError('use_approval_flow');
  }

  await prisma.reportTemplate.update({
    where: { id },
    // Keep lifecycleStatus in sync with isPublished (BL-03) so templates
    // published from the list still surface in the marketplace catalog.
    data: {
      isPublished: body.isPublished,
      lifecycleStatus: body.isPublished ? 'published' : 'draft',
      updatedAt: Date.now() / 1000,
    },
  });

  // Create audit version snapshot when publishing
  if (body.isPublished) {
    await prisma.reportTemplateVersion.create({
      data: {
        id: crypto.randomUUID(),
        templateId: id,
        version: template.version,
        canvasJson: template.canvasJson as Parameters<typeof prisma.reportTemplateVersion.create>[0]['data']['canvasJson'],
        changelog: 'Published from templates list',
        createdBy: claims.sub,
      },
    });
  }

  return json({ ok: true, isPublished: body.isPublished });
}, { csrf: true });
