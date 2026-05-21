// POST /api/log/client-events — ingest a batch of client-side tracking events.
//
// Wrapped by `withAuth` so `ctx.user?.id` is the JWT subject; CSRF is
// disabled for this route only because the `beforeunload` flush uses
// `navigator.sendBeacon`, which cannot attach custom headers (and therefore
// cannot include the double-submit CSRF token). The risk is bounded: the
// endpoint only writes append-only log rows attributed to the authenticated
// user, so a CSRF-induced write only pollutes that user's own activity log.
import { NextResponse } from 'next/server';
import { ClientEventsPayloadSchema } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { ValidationError } from '@/server/http/errors';
import { recordClientTrackingEvents } from '@/server/services/client-events.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const { events } = ClientEventsPayloadSchema.parse(raw);

    await recordClientTrackingEvents(ctx, events);

    return new NextResponse(null, { status: 204 });
  },
  { csrf: false },
);
