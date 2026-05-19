import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { getContact } from '@/server/services/address-book.service';
import { serialiseVCard, coerceVCardEmails, coerceVCardPhones } from '@/lib/vcard';
import QRCode from 'qrcode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const contact = await getContact(ctx, claims.roles, id);

  // Encode a compact vCard as the QR payload so scanning it adds the contact
  // directly to any mobile address book.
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

  // Return a PNG buffer. The `qrcode` package handles URL-safe encoding.
  const png = await QRCode.toBuffer(vcard, {
    type: 'png',
    width: 400,
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  return new NextResponse(new Uint8Array(png), {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Content-Disposition': `inline; filename="contact-${id}.png"`,
      'Cache-Control': 'private, max-age=300',
    },
  });
});
