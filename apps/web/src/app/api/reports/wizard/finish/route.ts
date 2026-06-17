// [WIZ-EPIC] Wizard finish — creates the ReportTemplate from wizard data.
// This is a genuine mutation (creates a DB record), so CSRF is enforced (P1-8).
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { createWizardTemplate } from '@/server/services/report-template.service';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  name: z.string().min(1).max(50),
  description: z.string().max(200).optional(),
  canvasJson: z.record(z.unknown()).optional(),
  datasource: z.record(z.unknown()).optional(),
});

const BLANK_CANVAS = {
  schemaVersion: 1,
  pages: [{ id: 'page-1', size: 'A4', orientation: 'portrait', margins: { top: 36, right: 36, bottom: 36, left: 36 }, elements: [] }],
  selectedPageId: 'page-1',
  selectedElementIds: [],
};

export const POST = withAuth(async ({ req, claims }) => {
  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await req.json());
  } catch {
    return error(400, 'invalid_body');
  }

  const template = await createWizardTemplate(claims.sub, {
    name: body.name,
    description: body.description,
    canvasJson: body.canvasJson,
    datasource: body.datasource,
    blankCanvas: BLANK_CANVAS,
  });

  return json(template, 201);
}, { csrf: true, roles: [] });
