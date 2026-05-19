// `ga10 acl <subcmd>` — Casbin tooling.
//
//   ga10 acl reload                — publish acl:reload so live enforcers refresh.
//   ga10 acl test <role> <obj> <act> — evaluate a single policy decision.
import { redis } from '../../src/server/redis';
import { enforce } from '../../src/server/auth/acl';

export async function run(args: string[]): Promise<void> {
  const [sub, ...rest] = args;
  switch (sub) {
    case 'reload': {
      const n = await redis.publish('acl:reload', 'cli');
      console.log(`acl:reload published — ${n} subscriber(s) notified.`);
      return;
    }
    case 'test': {
      const [role, obj, act] = rest;
      if (!role || !obj || !act) {
        console.error('Usage: ga10 acl test <role> <obj> <act>');
        process.exitCode = 2;
        return;
      }
      const allowed = await enforce([role], obj, act);
      console.log(`enforce([${role}], ${obj}, ${act}) = ${allowed}`);
      return;
    }
    default:
      console.error('Usage: ga10 acl reload | ga10 acl test <role> <obj> <act>');
      process.exitCode = 2;
  }
}
