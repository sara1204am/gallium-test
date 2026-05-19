// `ga10 db <subcmd>` — thin wrappers around prisma migrate / db seed.
// `reset` is destructive and prompts for confirmation.
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

function pnpm(...args: string[]): number {
  const r = spawnSync('pnpm', ['--filter', '@ga10/web', ...args], { stdio: 'inherit' });
  return r.status ?? 1;
}

async function confirm(prompt: string): Promise<boolean> {
  const rl = createInterface({ input: stdin, output: stdout });
  const answer = (await rl.question(`${prompt} (yes/no) `)).trim().toLowerCase();
  rl.close();
  return answer === 'yes' || answer === 'y';
}

export async function run(args: string[]): Promise<void> {
  const [sub] = args;
  switch (sub) {
    case 'seed':
      process.exitCode = pnpm('db:seed');
      return;
    case 'migrate':
      process.exitCode = pnpm('prisma:migrate');
      return;
    case 'reset': {
      const ok = await confirm(
        'This wipes the dev database and re-runs every migration + seed. Continue?',
      );
      if (!ok) {
        console.log('aborted.');
        return;
      }
      process.exitCode = pnpm('db:reset');
      return;
    }
    default:
      console.error('Usage: ga10 db reset | ga10 db migrate | ga10 db seed');
      process.exitCode = 2;
  }
}
