import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { getContact } from '@/server/services/address-book.service';
import { coerceVCardEmails, coerceVCardPhones, serialiseVCard } from '@/lib/vcard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sanitizeFilename(s: string): string {
  // ASCII-only, replace anything non-[A-Za-z0-9._-] with '_'. Used in the
  // Content-Disposition filename; browsers vary in how they parse non-ASCII.
  return s
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'contact';
}

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;

  const contact = await getContact(ctx, claims.roles, id);

  const vcard = serialiseVCard({
    id: contact.id,
    firstName: contact.firstName,
    lastName: contact.lastName,
    organization: contact.organization,
    address: contact.address,
    notes: contact.notes,
    emails: coerceVCardEmails(contact.emails, contact.email),
    phones: coerceVCardPhones(contact.phones, contact.phone),
    gravatarHash: contact.gravatarHash,
    latitude: contact.latitude,
    longitude: contact.longitude,
  });

  const filename = `${sanitizeFilename(`${contact.firstName}_${contact.lastName}`)}.vcf`;

  return new NextResponse(vcard, {
    status: 200,
    headers: {
      'Content-Type': 'text/vcard; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      // vCard contents are personally identifying; never expose them to
      // intermediate caches.
      'Cache-Control': 'private, no-store',
    },
  });
});
