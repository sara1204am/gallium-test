import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ALLOWED_MODELS } from '@/server/reports/prisma-query';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async () => {
  const models = Object.entries(ALLOWED_MODELS).map(([key, meta]) => ({
    key,
    label: meta.label,
    fields: meta.fields,
  }));
  return json({ models });
});
