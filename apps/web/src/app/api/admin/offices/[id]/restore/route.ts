import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { restoreOfficeService } from '@/server/services/office.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, params }) => json(await restoreOfficeService(ctx, params.id)));
