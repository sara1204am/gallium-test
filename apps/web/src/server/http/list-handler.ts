import type { ZodType } from 'zod';
import { withAuth } from './with-auth';
import { json } from './response';
import type { RequestContext } from './context';

// Thin route-handler wrapper for list GET endpoints: auth → parse+validate query
// (Zod) → call the list service → JSON. `withAuth` maps a ZodError to a 400.
//
//   export const GET = withListHandler(beneficiaryListQuerySchema, listBeneficiariesService);

export function withListHandler<Q>(
  schema: ZodType<Q>,
  service: (ctx: RequestContext, query: Q) => Promise<unknown>,
  opts: { csrf?: boolean } = {},
) {
  return withAuth(async ({ req, ctx }) => {
    const raw = Object.fromEntries(req.nextUrl.searchParams);
    const query = schema.parse(raw);
    const result = await service(ctx, query);
    return json(result);
  }, { csrf: opts.csrf ?? false });
}
