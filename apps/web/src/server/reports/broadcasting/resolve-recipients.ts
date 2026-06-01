import type { RequestContext } from '@/server/http/context';
import { ValidationError } from '@/server/http/errors';
import { listBeneficiariesService } from '@/server/services/beneficiary.service';

export interface ResolvedRecipient {
  externalId: string;
  name: string;
  email?: string;
  extraParams: Record<string, unknown>;
}

export const MAX_BROADCAST_RECIPIENTS = 10000;

// Minimal structural row shape (keeps the pure mapper testable without importing
// the full BeneficiaryRow type).
interface NameRow {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}

// Pure mapping: entity row → recipient with the per-recipient binding param set.
export function mapBeneficiaryRow(row: NameRow, bindingParam: string): ResolvedRecipient {
  const id = String(row.id);
  const name = `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim() || id;
  return {
    externalId: id,
    name,
    email: row.email ?? undefined,
    extraParams: { [bindingParam]: id },
  };
}

type Resolver = (
  ctx: RequestContext,
  filters: Record<string, unknown>,
  bindingParam: string,
) => Promise<ResolvedRecipient[]>;

// IMPORTANT (RLS): resolution goes through the SAME service the manual search uses
// (`listBeneficiariesService`), with the SAME request context. Office scope and
// permission checks are applied there, so the mass-resolved set is by construction
// identical to what the user sees in a manual search — it can never widen access.
async function resolveBeneficiaries(
  ctx: RequestContext,
  filters: Record<string, unknown>,
  bindingParam: string,
): Promise<ResolvedRecipient[]> {
  const out: ResolvedRecipient[] = [];
  let cursor: string | undefined;
  do {
    const page = await listBeneficiariesService(ctx, {
      cursor,
      limit: 100,
      filters: {
        search: typeof filters.search === 'string' ? filters.search : undefined,
        status: filters.status === 'active' || filters.status === 'inactive' ? filters.status : undefined,
        officeId: typeof filters.officeId === 'string' ? filters.officeId : undefined,
        genderCt: typeof filters.genderCt === 'string' ? filters.genderCt : undefined,
      },
    });
    for (const row of page.rows) {
      out.push(mapBeneficiaryRow(row, bindingParam));
      if (out.length >= MAX_BROADCAST_RECIPIENTS) return out;
    }
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

// Registry — add a new recipient entity source here (one entry each), mirroring the
// client-side entity-source registry. Unknown sources are rejected.
const resolvers: Record<string, Resolver> = {
  beneficiary: resolveBeneficiaries,
};

export async function resolveRecipients(
  ctx: RequestContext,
  source: string,
  filters: Record<string, unknown>,
  bindingParam: string,
): Promise<ResolvedRecipient[]> {
  const fn = resolvers[source];
  if (!fn) throw new ValidationError({ code: 'unknown_recipient_source' });
  return fn(ctx, filters, bindingParam);
}
