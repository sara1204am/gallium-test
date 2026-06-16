// Shared actor resolver for log/audit feeds. Resolves a batch of userIds to a
// display-name DTO ({ id, name, email }) in a single query, so any log source
// (auth/dms/ai-usage/comms/library/anonymizer/entity/system/audit) can enrich
// its rows with the actor that produced them. Promoted from the private
// `resolveActors` that used to live in beneficiary-history.service.
import type { PrismaClient } from '@prisma/client';

export type LogActor = { id: string; name: string; email: string | null };

export async function resolveLogActors(
  prisma: PrismaClient,
  ids: Array<string | null | undefined>,
): Promise<Map<string, LogActor>> {
  const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  const map = new Map<string, LogActor>();
  if (unique.length === 0) return map;
  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, firstName: true, lastName: true, username: true, email: true },
  });
  for (const u of users) {
    const name =
      [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || u.email || u.id;
    map.set(u.id, { id: u.id, name, email: u.email ?? null });
  }
  return map;
}
