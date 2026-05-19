// Casbin enforcer. Policies are loaded from the `casbin_rule` Postgres table
// (seeded by `apps/web/prisma/seed.ts`).
// The Redis `acl:reload` pub/sub channel triggers a re-load; legacy can
// PUBLISH there during coexistence.
import { newEnforcer, newModelFromString, type Enforcer } from 'casbin';
import { prisma } from '../prisma';
import { redis } from '../redis';
import { logger } from '../logger';

// Subject syntax: `role:<name>`. Object syntax: free-form (`beneficiary:*`,
// `office:<id>`, `user:self`, …). Action: `read | write | delete | admin | *`.
// An `admin` or `*` policy action matches any request action.
// `keyMatch` treats `*` as a regex wildcard — the right fit for our colon-
// separated patterns (`beneficiary:*`). `keyMatch2` does NOT match `*` the
// same way (it's for `/path/:param` parameterized URLs).
const MODEL = `
[request_definition]
r = sub, obj, act
[policy_definition]
p = sub, obj, act
[policy_effect]
e = some(where (p.eft == allow))
[matchers]
m = r.sub == p.sub && keyMatch(r.obj, p.obj) && (r.act == p.act || p.act == "admin" || p.act == "*")
`;

let enforcer: Enforcer | null = null;
let initPromise: Promise<Enforcer> | null = null;

async function loadPolicy(e: Enforcer): Promise<void> {
  const rules = await prisma.casbin_rule.findMany({ where: { ptype: 'p' } });
  await e.clearPolicy();
  for (const r of rules) {
    if (r.v0 && r.v1 && r.v2) await e.addPolicy(r.v0, r.v1, r.v2);
  }
  logger.info({ count: rules.length }, 'casbin policy loaded');
}

async function init(): Promise<Enforcer> {
  const model = newModelFromString(MODEL);
  const e = await newEnforcer(model);
  await loadPolicy(e);

  // Redis pub/sub for cache invalidation. Use a dedicated subscriber.
  const sub = redis.duplicate();
  await sub.subscribe('acl:reload');
  sub.on('message', (channel) => {
    if (channel !== 'acl:reload') return;
    loadPolicy(e).catch((err) => logger.error({ err }, 'acl reload failed'));
  });

  return e;
}

async function getEnforcer(): Promise<Enforcer> {
  if (enforcer) return enforcer;
  if (!initPromise) initPromise = init().then((e) => (enforcer = e));
  return initPromise;
}

// Allow if ANY of the user's roles has a matching policy for (obj, act).
export async function enforce(roles: string[], obj: string, act: string): Promise<boolean> {
  if (roles.length === 0) return false;
  const e = await getEnforcer();
  for (const role of roles) {
    if (await e.enforce(`role:${role}`, obj, act)) return true;
  }
  return false;
}

// Per-user permission check that layers user-level grants and denies on top of
// role-based policies. Resolution order (deny always wins):
//   1. Check p_deny rows for `user:{id}` — if any match → false (hard deny).
//   2. Check p (grant) rows for `user:{id}` — if any match → true (user grant).
//   3. Fall through to role-based enforce() above.
//
// Requires a PrismaClient to query p_deny / user-grant rows directly because
// Casbin's in-memory model only loads ptype='p' rows (see loadPolicy).
export async function enforceForUser(
  prisma: import('@prisma/client').PrismaClient,
  userId: string,
  roles: string[],
  obj: string,
  act: string,
): Promise<boolean> {
  const sub = `user:${userId}`;

  // 1. User-level hard deny — query DB directly (p_deny not in Casbin model).
  const deny = await prisma.casbin_rule.findFirst({
    where: {
      ptype: 'p_deny',
      v0: sub,
      v1: obj,
      v2: act,
    },
  });
  if (deny) return false;

  // 2. User-level grant.
  const grant = await prisma.casbin_rule.findFirst({
    where: { ptype: 'p', v0: sub, v1: obj, v2: act },
  });
  if (grant) return true;

  // 3. Role-based fallback.
  return enforce(roles, obj, act);
}

// For tests / admin tooling — force a reload synchronously without going via
// pub/sub. Returns the new policy count.
export async function reload(): Promise<number> {
  const e = await getEnforcer();
  await loadPolicy(e);
  return (await e.getPolicy()).length;
}
