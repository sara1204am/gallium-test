import { NextResponse } from 'next/server';
import { verifyDocumentByHash } from '@/server/reports/pki/verifier';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public document verification by content hash (C-5). Returns the signature
// validity + signer info. No auth: anyone holding the hash (e.g. from a report
// QR code) can verify authenticity. The hash is non-guessing-feasible (sha256).
export async function GET(_req: Request, ctx: { params: Promise<{ hash: string }> }) {
  const { hash } = await ctx.params;
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
    return NextResponse.json({ valid: false, reason: 'Invalid hash' }, { status: 400 });
  }
  const result = await verifyDocumentByHash(hash);
  return NextResponse.json(result);
}
