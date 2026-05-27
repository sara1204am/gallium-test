/**
 * POST /api/translations/import
 *
 * Multipart upload — one file per language, named `<lang>.json`. The server
 * flattens each file and returns the diff payload that powers the Step 2 of
 * the ImportWizard (no DB writes yet — confirmation is a separate call).
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { ImportService, type ImportFilePayload } from '@/server/services/translations/import.service';
import type { NestedMessages } from '@/lib/utils/flatten-keys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    let files: ImportFilePayload[] = [];
    const contentType = req.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      for (const entry of form.entries()) {
        const [name, value] = entry;
        if (!(value instanceof File)) continue;
        const lang = name.replace(/\.json$/i, '');
        const text = await value.text();
        try {
          const parsed = JSON.parse(text) as NestedMessages;
          files.push({ lang, json: parsed });
        } catch {
          return error(400, 'invalid_json', { file: value.name });
        }
      }
    } else {
      const body = (await req.json().catch(() => null)) as { files?: ImportFilePayload[] } | null;
      if (!body || !Array.isArray(body.files)) {
        return error(400, 'invalid_body');
      }
      files = body.files;
    }
    if (files.length === 0) return error(400, 'no_files_uploaded');
    const analysis = await new ImportService(ctx).analyze(files);
    return json(analysis);
  },
  { roles: ['admin', 'developer'] },
);
