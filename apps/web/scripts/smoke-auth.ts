// End-of-Day-3 smoke: drive auth.service against the real database + sign +
// verify JWTs, then exercise the Casbin enforcer for the seeded admin role.
// Run: `pnpm smoke:auth` (from apps/web).
import { login, me, refresh } from '../src/server/services/auth.service';
import { buildContext } from '../src/server/http/context';
import { verifyAccessToken, verifyRefreshToken } from '../src/server/auth/jwt';
import { enforce } from '../src/server/auth/acl';
import { prisma } from '../src/server/prisma';
import { redis } from '../src/server/redis';

async function main() {
  const ctx = buildContext({ ip: '127.0.0.1' });

  // 1. Login.
  const result = await login(ctx, {
    email: 'admin@ga10.local',
    password: 'Admin123!Admin',
  });
  console.log(`login OK — user=${result.user.email} roles=${result.user.roles.join(',')} officeIds=${result.user.officeIds.join(',')}`);

  // 2. Verify the issued access + refresh JWTs round-trip.
  const accessClaims = await verifyAccessToken(result.tokens.access);
  console.log(`access JWT verified — sub=${accessClaims.sub} roles=${accessClaims.roles.join(',')}`);
  const refreshClaims = await verifyRefreshToken(result.tokens.refresh);
  console.log(`refresh JWT verified — sub=${refreshClaims.sub}`);

  // 3. Refresh round-trip — should issue new tokens.
  const refreshed = await refresh(ctx, result.tokens.refresh);
  console.log(`refresh round-trip OK — new access starts ${refreshed.tokens.access.slice(0, 24)}…`);

  // 4. /me service.
  const meDto = await me(ctx, accessClaims.sub);
  console.log(`me OK — ${meDto.email} (${meDto.roles.join(',')})`);

  // 5. Casbin enforce — admin should be allowed to read beneficiary; viewer
  //    role (which the admin user doesn't have) would be denied for write.
  const adminCanReadBeneficiary = await enforce(['admin'], 'beneficiary:123', 'read');
  const adminCanDeleteOffice = await enforce(['admin'], 'office:hq', 'delete');
  const editorCannotManageTheme = await enforce(['editor'], 'theme:manage', 'admin');
  console.log(`enforce admin → beneficiary:123 read = ${adminCanReadBeneficiary}`);
  console.log(`enforce admin → office:hq delete = ${adminCanDeleteOffice}`);
  console.log(`enforce editor → theme:manage admin = ${editorCannotManageTheme}`);

  if (!adminCanReadBeneficiary) throw new Error('Casbin: admin should have read on beneficiary');
  if (editorCannotManageTheme) throw new Error('Casbin: editor should NOT have admin on theme:manage');

  console.log('OK — Day 3 smoke complete.');
}

main()
  .then(() => process.exit(0))  // force-exit; the Casbin acl module keeps a
  // duplicated Redis subscriber open for `acl:reload` pub/sub, which is
  // correct for the long-running app but blocks script termination.
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });
