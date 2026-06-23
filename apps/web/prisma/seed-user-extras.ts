// Per-user preferences + cross-user consent + address book extras.
// Drives /admin/anonymizer (user prefs gate) + the consent audit trail + the
// address book "smart lists" / relationship graph.

import { HQ_OFFICE_ID, UR, type InputJsonValue, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

// ─── User prefs: theme preference + user configuration ────────────────────────
export async function seedUserPrefs(): Promise<void> {
  const canonicalUsers = [UR.superAdmin, UR.admin, UR.editor, UR.viewer, UR.beneficiary];
  for (let i = 0; i < canonicalUsers.length; i++) {
    const userId = canonicalUsers[i]!;
    await prisma.user_theme_preference.upsert({
      where: { userId },
      update: { mode: i % 2 === 0 ? 'system' : 'light', officeId: HQ_OFFICE_ID },
      create: { userId, mode: i % 2 === 0 ? 'system' : 'light', officeId: HQ_OFFICE_ID },
    });
    const id = `seed-ucfg-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.user_configuration.upsert({
      where: { id },
      update: { type: 'locale', paramA: 'en', objectField: { dateFormat: 'YYYY-MM-DD' } as InputJsonValue },
      create: {
        id, userId, type: 'locale', paramA: 'en',
        objectField: { dateFormat: 'YYYY-MM-DD' } as InputJsonValue,
      },
    });
  }
}

// ─── Consent acceptances (one per canonical user) ────────────────────────────
export async function seedConsentAcceptances(): Promise<void> {
  const agreement = await prisma.consent_agreement.findUnique({
    where: { versionId: 'staff-1.0' }, select: { id: true },
  });
  const translation = await prisma.consent_translation.findUnique({
    where: { agreementId_lang: { agreementId: agreement?.id ?? '', lang: 'en' } }, select: { id: true },
  });
  if (!agreement || !translation) {
    console.log('  ⚠ skip consent acceptances (no agreement/translation)');
    return;
  }
  const users = [UR.superAdmin, UR.admin, UR.editor, UR.viewer, UR.auditor, UR.developer];
  for (let i = 0; i < users.length; i++) {
    const subjectId = users[i]!;
    const id = `seed-cons-acc-${i.toString().padStart(2, '0')}-0000000000000000`.slice(0, 50);
    // Idempotent on the NATURAL identity, not the seed `id`: a pre-existing
    // acceptance (app-created or an older seed) has a different uuid, so keying
    // on `id` would miss it and CREATE would hit consent_acceptance_identity_uq
    // (P2002). The compound-unique accessor is the field names joined by `_`.
    await prisma.consent_acceptance.upsert({
      where: {
        subjectType_subjectId_agreementId_translationId: {
          subjectType: 'user', subjectId,
          agreementId: agreement.id, translationId: translation.id,
        },
      },
      update: {},
      create: {
        id, agreementId: agreement.id, translationId: translation.id,
        subjectType: 'user', subjectId,
        acceptedAt: new Date(Date.now() - (i + 1) * 7 * 86_400_000),
        ip: `10.0.0.${i + 1}`,
      },
    });
  }
}

// ─── Address Book extras: relationships + saved searches ────────────────────
// NOTE: the 50 v2 demo contacts (seed-contact-v2-*) from seedCompleteDemoData
// are wiped by seedMonitoringLogs' deleteMany (`startsWith: 'seed-contact-'`),
// so we only reference the 10 monitoring rows here.
export async function seedAddressBookExtras(): Promise<void> {
  const contacts = Array.from({ length: 10 }, (_, i) => `seed-contact-${i}`);

  for (let i = 0; i < 5; i++) {
    const fromId = contacts[i]!;
    const toId   = contacts[(i + 1) % 10]!;
    const id = `seed-abrel-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.address_book_relationship.upsert({
      where: { id },
      update: {},
      create: { id, fromId, toId, relationshipType: 'colleague' },
    });
  }

  const searches = [
    { name: 'Active contacts',      filters: { status: true } },
    { name: 'International leads',  filters: { tags: { contains: 'internacional' } } },
    { name: 'Overdue follow-ups',   filters: { overdue: true } },
  ];
  for (let i = 0; i < searches.length; i++) {
    const s = searches[i]!;
    const id = `seed-abss-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.address_book_saved_search.upsert({
      where: { id },
      update: { name: s.name, filters: s.filters as InputJsonValue },
      create: {
        id, userId: UR.admin, officeId: HQ_OFFICE_ID, name: s.name, filters: s.filters as InputJsonValue,
      },
    });
  }
}
