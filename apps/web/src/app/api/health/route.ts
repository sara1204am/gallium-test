// UX-004 — liveness/readiness probe.
//
// GET returns a JSON body with per-dependency status; HEAD is the lightweight
// variant the client connectivity probe (`lib/sync/connectivity.ts`) hits every
// 60 s. Both share the same status computation. Unauthenticated by design
// (it must answer even when the session is gone) and never cached.
import { NextResponse } from 'next/server';
import { pingDb, pingRedis } from '@/server/services/health.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const [db, redis] = await Promise.all([pingDb(), pingRedis()]);
  const ok = db === 'up' && redis === 'up';
  return NextResponse.json(
    {
      status: ok ? 'ok' : 'degraded',
      db,
      redis,
      version: process.env.APP_VERSION ?? 'dev',
    },
    { status: ok ? 200 : 503 },
  );
}

export async function HEAD() {
  const [db, redis] = await Promise.all([pingDb(), pingRedis()]);
  const ok = db === 'up' && redis === 'up';
  return new NextResponse(null, { status: ok ? 200 : 503 });
}
