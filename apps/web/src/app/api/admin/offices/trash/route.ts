import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listTrashService } from '@/server/services/office.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => json(await listTrashService(ctx)));
