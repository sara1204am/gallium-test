import { z } from 'zod';
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import {
  listBeneficiaryDocuments,
  uploadDocument,
} from '@/server/services/portal-documents.service';
import { documentUploadMetaSchema } from '@ga10/shared/schemas/portal';
import { ValidationError } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  category: z.string().optional(),
});

export const GET = withPortalAuth(async ({ req, claims }) => {
  const { searchParams } = new URL(req.url);
  const query = listQuerySchema.parse({
    page: searchParams.get('page') ?? undefined,
    limit: searchParams.get('limit') ?? undefined,
    category: searchParams.get('category') ?? undefined,
  });
  const result = await listBeneficiaryDocuments(claims.beneficiaryId, query);
  return json(result);
}, { csrf: false });

const uploadBodySchema = documentUploadMetaSchema.extend({
  mimeType: z.string().min(1),
  sizeBytes: z.coerce.number().int().min(1),
  storagePath: z.string().optional(),
});

export const POST = withPortalAuth(async ({ req, claims, ctx }) => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ValidationError('invalid_json');
  }
  const parsed = uploadBodySchema.safeParse(body);
  if (!parsed.success) throw new ValidationError(parsed.error.flatten());

  // Use the portal user's subject id as the dms.userId FK.
  // Phase 7 will resolve the proper system-user linkage.
  const userId = ctx.user?.id ?? claims.sub;

  const doc = await uploadDocument(claims.beneficiaryId, {
    name: parsed.data.name,
    categoryCt: parsed.data.categoryCt,
    mimeType: parsed.data.mimeType,
    sizeBytes: parsed.data.sizeBytes,
    storagePath: parsed.data.storagePath,
    userId,
  });
  return json(doc, 201);
}, { csrf: true });
