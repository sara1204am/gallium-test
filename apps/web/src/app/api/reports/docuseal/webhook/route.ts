import { type NextRequest, NextResponse } from 'next/server';
import { env } from '@/server/env';
import { verifyDocusealSignature } from '@/server/reports/docuseal/webhook-verify';
import { handleWebhook } from '@/server/reports/docuseal/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest | Request): Promise<NextResponse> {
  const raw = await req.text();
  const signature = req.headers.get('x-docuseal-signature');
  if (!verifyDocusealSignature(raw, signature, env.DOCUSEAL_WEBHOOK_SECRET ?? '')) {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  try {
    await handleWebhook(payload);
    return NextResponse.json({ ok: true });
  } catch {
    // Webhook delivery must not retry-storm on internal mapping errors; ack 200.
    return NextResponse.json({ ok: true });
  }
}
