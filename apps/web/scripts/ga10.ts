// `pnpm ga10 <command>` — developer CLI for the Gallium stack.
//
// Thin dispatcher; each subcommand lives in `scripts/ga10/<name>.ts` and
// exports `run(args: string[]): Promise<void>`. Loaded via dotenv-cli
// (`dotenv -e ../../.env --`) so root .env is in process.env before any
// module imports `env.ts`.
import { prisma } from '../src/server/prisma';
import { redis } from '../src/server/redis';

import * as acl from './ga10/acl';
import * as users from './ga10/users';
import * as dms from './ga10/dms';
import * as storage from './ga10/storage';
import * as mail from './ga10/mail';
import * as db from './ga10/db';

const COMMANDS: Record<string, { run: (args: string[]) => Promise<void>; help: string }> = {
  acl: { run: acl.run, help: 'reload | test <role> <obj> <act>' },
  users: { run: users.run, help: 'list' },
  dms: { run: dms.run, help: 'list | summary' },
  storage: { run: storage.run, help: 'ls' },
  mail: { run: mail.run, help: 'tail [n]' },
  db: { run: db.run, help: 'reset | migrate | seed' },
};

function printHelp(): void {
  console.log('Usage: pnpm ga10 <command> [args]');
  console.log('');
  console.log('Commands:');
  for (const [name, c] of Object.entries(COMMANDS)) {
    console.log(`  ${name.padEnd(8)}  ${c.help}`);
  }
  console.log('  help      this message');
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help') {
    printHelp();
    return;
  }
  const handler = COMMANDS[cmd];
  if (!handler) {
    console.error(`Unknown command: ${cmd}\n`);
    printHelp();
    process.exitCode = 2;
    return;
  }
  await handler.run(args);
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => undefined);
    redis.disconnect();
  });
