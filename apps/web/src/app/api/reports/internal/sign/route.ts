import { type NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { env } from '@/server/env';
import { signPdfReport } from '@/server/reports/pki/signer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function secretOk(provided: string | null): boolean {
  const expected = env.INTERNAL_API_SECRET;
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!secretOk(req.headers.get('x-internal-secret'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const userId = req.headers.get('x-user-id');
  const generatedReportId = req.headers.get('x-generated-report-id');
  const reason = req.headers.get('x-reason') || 'Report certification';

  if (!userId || !generatedReportId) {
    return NextResponse.json({ error: 'Missing metadata headers' }, { status: 400 });
  }

  const arrayBuffer = await req.arrayBuffer();
  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    return NextResponse.json({ error: 'Empty body' }, { status: 400 });
  }

  try {
    const pdfBuffer = Buffer.from(arrayBuffer);
    const { signedPdf, hash } = await signPdfReport(pdfBuffer, {
      userId,
      generatedReportId,
      reason,
    });

    const response = new NextResponse(new Uint8Array(signedPdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'x-signature-hash': hash,
      },
    });

    return response;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Signing failed' },
      { status: 500 }
    );
  }
}
