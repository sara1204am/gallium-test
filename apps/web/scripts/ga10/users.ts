// `ga10 users list` — list active users + their roles and office count.
import { prisma } from '../../src/server/prisma';

export async function run(args: string[]): Promise<void> {
  const [sub] = args;
  if (sub !== 'list') {
    console.error('Usage: ga10 users list');
    process.exitCode = 2;
    return;
  }
  const users = await prisma.user.findMany({
    where: { softDelete: false },
    select: {
      id: true,
      email: true,
      username: true,
      status: true,
      roleMapping: { where: { softDelete: false }, select: { role: { select: { name: true } } } },
      userOffice: { where: { softDelete: false }, select: { officeId: true } },
    },
    orderBy: { email: 'asc' },
  });
  const rows = users.map((u) => ({
    id: u.id.slice(0, 16) + (u.id.length > 16 ? '…' : ''),
    email: u.email ?? '(none)',
    username: u.username ?? '(none)',
    status: u.status ?? '(none)',
    roles: u.roleMapping.map((rm) => rm.role?.name).filter(Boolean).join(',') || '(none)',
    offices: String(u.userOffice.length),
  }));
  printTable(['id', 'email', 'username', 'status', 'roles', 'offices'], rows);
}

function printTable<T extends Record<string, string>>(columns: (keyof T & string)[], rows: T[]) {
  if (rows.length === 0) {
    console.log('(no rows)');
    return;
  }
  const widths = columns.map((c) =>
    Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length)),
  );
  const sep = '  ';
  // biome-ignore lint/style/noNonNullAssertion: widths and columns have the same length; i is always within bounds
  console.log(columns.map((c, i) => c.padEnd(widths[i]!)).join(sep));
  console.log(widths.map((w) => '─'.repeat(w)).join(sep));
  for (const row of rows) {
    // biome-ignore lint/style/noNonNullAssertion: widths and columns have the same length; i is always within bounds
    console.log(columns.map((c, i) => String(row[c] ?? '').padEnd(widths[i]!)).join(sep));
  }
}
