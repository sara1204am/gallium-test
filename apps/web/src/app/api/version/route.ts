// GET /api/version — the platform version, public and unauthenticated (like
// /api/health). The version is fixed per deploy, so this is force-static: the
// value is baked at build from the generated constant (prebuild regenerates it
// from root version.txt). No filesystem read at request time.
import { NextResponse } from 'next/server';
import { APP_VERSION } from '@/lib/version.generated';

export const runtime = 'nodejs';
export const dynamic = 'force-static';

export function GET() {
  return NextResponse.json({ version: APP_VERSION });
}
