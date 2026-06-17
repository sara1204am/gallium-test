import { NextResponse } from 'next/server';
import { getRevokedSerials } from '@/server/reports/pki/revocation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Certificate Revocation List (C-5). Public — a CRL is meant to be fetched by
// any verifier. Returns the revoked serial numbers; `Content-Disposition`
// makes it downloadable as `report-crl.json`.
export async function GET() {
  const serials = await getRevokedSerials();
  return NextResponse.json(
    { revoked: serials, count: serials.length },
    { headers: { 'Content-Disposition': 'attachment; filename="report-crl.json"' } },
  );
}
