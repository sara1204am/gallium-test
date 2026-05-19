// `ga10 mail tail [n]` — print the latest emails captured by mailpit.
const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8026';

interface MailpitMessage {
  ID: string;
  From: { Address: string };
  To: { Address: string }[];
  Subject: string;
  Created: string;
}

export async function run(args: string[]): Promise<void> {
  const [sub, nArg] = args;
  if (sub !== 'tail') {
    console.error('Usage: ga10 mail tail [n]');
    process.exitCode = 2;
    return;
  }
  const n = Math.max(1, Math.min(50, Number(nArg ?? 10) || 10));
  let res: Response;
  try {
    res = await fetch(`${MAILPIT}/api/v1/messages?limit=${n}`);
  } catch (_e) {
    console.error(`Cannot reach mailpit at ${MAILPIT}.`);
    console.error(`  Start it: docker compose up -d mailpit`);
    process.exitCode = 1;
    return;
  }
  if (!res.ok) {
    console.error(`Mailpit returned HTTP ${res.status}.`);
    process.exitCode = 1;
    return;
  }
  const body = (await res.json()) as { messages?: MailpitMessage[] };
  const messages = body.messages ?? [];
  if (messages.length === 0) {
    console.log('(no messages)');
    return;
  }
  console.log(`${messages.length} latest message${messages.length === 1 ? '' : 's'} from ${MAILPIT}:`);
  for (const m of messages) {
    const to = m.To.map((t) => t.Address).join(',');
    console.log(`  ${m.Created}  ${m.From.Address} → ${to}`);
    console.log(`    ${m.Subject}`);
  }
}
