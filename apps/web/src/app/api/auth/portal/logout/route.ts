import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { clearPortalCookies } from '@/server/auth/portal-cookies';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Logout is unauthenticated by design (PUBLIC_PATH at the edge). We clear
// the two portal cookies and return success. CSRF is not required because
// the worst case is "logging out a session that's already gone."
export async function POST(_req: NextRequest) {
  const res = json({ ok: true });
  for (const c of clearPortalCookies()) res.cookies.set(c);
  return res;
}
