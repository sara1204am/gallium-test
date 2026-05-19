import type { NextRequest } from 'next/server';
import { requireAuth } from '@/server/http/with-auth';
import { redis } from '@/server/redis';
import { AI_SETTINGS_CHANNEL } from '../route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// SSE stream: each AI settings change publishes to Redis; this endpoint fans
// it out to admin clients so they can revalidate without polling.
export async function GET(req: NextRequest) {
  try {
    const claims = await requireAuth(req);
    if (!claims.roles.includes('admin') && !claims.roles.includes('super_admin')) {
      return new Response('Forbidden', { status: 403 });
    }
  } catch {
    return new Response('Unauthorized', { status: 401 });
  }

  const encoder = new TextEncoder();
  const sub = redis.duplicate();

  const stream = new ReadableStream({
    async start(controller) {
      // Keepalive every 25 s to prevent proxies from closing idle connections.
      const keepalive = setInterval(() => {
        try { controller.enqueue(encoder.encode(': keepalive\n\n')); } catch { /* closed */ }
      }, 25_000);

      sub.subscribe(AI_SETTINGS_CHANNEL, (err) => {
        if (err) { clearInterval(keepalive); controller.close(); }
      });

      sub.on('message', (_channel: string, message: string) => {
        try {
          controller.enqueue(encoder.encode(`event: ai_settings_updated\ndata: ${message}\n\n`));
        } catch { /* client disconnected */ }
      });

      // Clean up when client disconnects.
      req.signal.addEventListener('abort', () => {
        clearInterval(keepalive);
        sub.unsubscribe().then(() => sub.quit()).catch(() => {});
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    },
  });
}
