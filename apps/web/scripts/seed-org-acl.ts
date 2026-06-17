/**
 * One-off idempotent inserter for the organizational-model Casbin policies
 * (center / service / activity). Adds only the rows that are missing — never
 * deletes. The canonical source remains prisma/seed.ts; this exists so the
 * policies can be applied to a shared dev DB without a full re-seed.
 *
 * Run: dotenv -e ../../.env -- tsx scripts/seed-org-acl.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const POLICIES: Array<[string, string, string]> = [
  ['role:admin', 'center:*', 'admin'],
  ['role:admin', 'center:*', 'write'],
  ['role:admin', 'center:*', 'read'],
  ['role:admin', 'service:*', 'admin'],
  ['role:admin', 'service:*', 'write'],
  ['role:admin', 'service:*', 'read'],
  ['role:admin', 'activity:*', 'admin'],
  ['role:admin', 'activity:*', 'write'],
  ['role:admin', 'activity:*', 'read'],
  ['role:editor', 'center:*', 'read'],
  ['role:editor', 'service:*', 'read'],
  ['role:editor', 'activity:*', 'read'],
  ['role:admin', 'pathway:*', 'admin'],
  ['role:admin', 'pathway:*', 'write'],
  ['role:admin', 'pathway:*', 'read'],
  ['role:editor', 'pathway:*', 'read'],
  ['role:admin', 'donation:*', 'admin'],
  ['role:admin', 'donation:*', 'write'],
  ['role:admin', 'donation:*', 'read'],
  ['role:editor', 'donation:*', 'write'],
  ['role:editor', 'donation:*', 'read'],
];

async function main() {
  let added = 0;
  for (const [v0, v1, v2] of POLICIES) {
    const exists = await prisma.casbin_rule.findFirst({ where: { ptype: 'p', v0, v1, v2 } });
    if (exists) continue;
    await prisma.casbin_rule.create({ data: { ptype: 'p', v0, v1, v2 } });
    added += 1;
    console.log(`+ ${v0} ${v1} ${v2}`);
  }
  console.log(`Done. Added ${added} of ${POLICIES.length} org policies (rest already present).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
