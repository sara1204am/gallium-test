// Portal v2 seeders: shared catalogs (DOCUMENT_CATEGORY, FAQ_CATEGORY,
// TICKET_CATEGORY, LIBRARY_TYPE, CERTIFICATE_TYPE, EVENT_TYPE) + portal
// content rows (portal_library_item, portal_faq). Drives the beneficiary
// portal at /portal.

import { HQ_OFFICE_ID, type InputJsonValue, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

const PORTAL_CATALOGS: Array<{
  id: string;
  code: string;
  name: string;
  description: string;
  items: Array<{ code: string; en: string; es: string }>;
}> = [
  {
    id: 'seed-cat-document-category-00000',
    code: 'DOCUMENT_CATEGORY',
    name: 'Document category',
    description: 'Portal DMS document categories.',
    items: [
      { code: 'identity', en: 'Identity', es: 'Identidad' },
      { code: 'housing', en: 'Housing', es: 'Vivienda' },
      { code: 'financial', en: 'Financial', es: 'Financiero' },
      { code: 'health', en: 'Health', es: 'Salud' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-faq-category-0000000000',
    code: 'FAQ_CATEGORY',
    name: 'FAQ category',
    description: 'Help-center FAQ groupings.',
    items: [
      { code: 'account', en: 'Account', es: 'Cuenta' },
      { code: 'documents', en: 'Documents', es: 'Documentos' },
      { code: 'forms', en: 'Forms', es: 'Formularios' },
      { code: 'privacy', en: 'Privacy', es: 'Privacidad' },
    ],
  },
  {
    id: 'seed-cat-ticket-category-0000000',
    code: 'TICKET_CATEGORY',
    name: 'Ticket category',
    description: 'Support-ticket categories.',
    items: [
      { code: 'documents', en: 'Documents', es: 'Documentos' },
      { code: 'forms', en: 'Forms', es: 'Formularios' },
      { code: 'profile', en: 'Profile', es: 'Perfil' },
      { code: 'technical', en: 'Technical', es: 'Técnico' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-library-type-0000000000',
    code: 'LIBRARY_TYPE',
    name: 'Library type',
    description: 'Resource-library item types.',
    items: [
      { code: 'pdf', en: 'PDF', es: 'PDF' },
      { code: 'link', en: 'Link', es: 'Enlace' },
      { code: 'video', en: 'Video', es: 'Vídeo' },
      { code: 'image', en: 'Image', es: 'Imagen' },
    ],
  },
  {
    id: 'seed-cat-certificate-type-000000',
    code: 'CERTIFICATE_TYPE',
    name: 'Certificate type',
    description: 'Certificate / letter / constancy types.',
    items: [
      { code: 'certificate', en: 'Certificate', es: 'Certificado' },
      { code: 'letter', en: 'Letter', es: 'Carta' },
      { code: 'constancy', en: 'Constancy', es: 'Constancia' },
    ],
  },
  {
    id: 'seed-cat-event-type-00000000000',
    code: 'EVENT_TYPE',
    name: 'Event type',
    description: 'Calendar event types.',
    items: [
      { code: 'appointment', en: 'Appointment', es: 'Cita' },
      { code: 'deadline', en: 'Deadline', es: 'Fecha límite' },
      { code: 'event', en: 'Event', es: 'Evento' },
    ],
  },
];

export async function seedPortalCatalogs(): Promise<void> {
  for (const cat of PORTAL_CATALOGS) {
    await prisma.catalog.upsert({
      where: { id: cat.id },
      update: { name: cat.name, description: cat.description, updatedAt: Date.now() },
      create: {
        id: cat.id,
        code: cat.code,
        name: cat.name,
        description: cat.description,
        scope: 'global',
        feEditable: false,
        updatedAt: Date.now(),
      },
    });
    for (let i = 0; i < cat.items.length; i++) {
      const opt = cat.items[i];
      if (!opt) continue;
      const labelTranslations: InputJsonValue = { en: opt.en, es: opt.es };
      await prisma.catalog_item.upsert({
        where: { catalogId_code: { catalogId: cat.id, code: opt.code } },
        update: { label: opt.en, labelTranslations, sortOrder: i, active: true, updatedAt: Date.now() },
        create: {
          id: `seed-ci-${cat.code}-${opt.code}`.padEnd(34, '0').slice(0, 34),
          catalogId: cat.id,
          code: opt.code,
          label: opt.en,
          labelTranslations,
          sortOrder: i,
          active: true,
          updatedAt: Date.now(),
        },
      });
    }
  }
  console.log(`  ✓ portal catalogs (${PORTAL_CATALOGS.length})`);
}

export async function seedPortalContent(): Promise<void> {
  // portal_library_item (10): spread across LIBRARY_TYPE codes (pdf, link, video, image).
  const libItems = [
    { name: 'Welcome guide (PDF)',    type: 'pdf',  categoryCt: 'onboarding',   description: 'Get started with the beneficiary portal.',                 url: 'https://example.com/welcome.pdf' },
    { name: 'Scholarship handbook',   type: 'pdf',  categoryCt: 'scholarship',  description: 'Detailed scholarship application process.',               url: 'https://example.com/scholarship.pdf' },
    { name: 'Consent FAQ',            type: 'pdf',  categoryCt: 'consent',      description: 'Answers to the most common consent questions.',            url: 'https://example.com/consent-faq.pdf' },
    { name: 'How to upload documents',type: 'video',categoryCt: 'onboarding',   description: '5-minute screencast on document upload.',                  url: 'https://example.com/upload.mp4' },
    { name: 'Calendar walkthrough',   type: 'video',categoryCt: 'calendar',     description: 'How to read your personalized calendar.',                  url: 'https://example.com/calendar.mp4' },
    { name: 'Notification settings',  type: 'video',categoryCt: 'notifications',description: 'Choose what notifications you receive.',                  url: 'https://example.com/notifications.mp4' },
    { name: 'Local support hotline',  type: 'link', categoryCt: 'support',      description: 'Find your nearest local office and contact details.',      url: 'https://example.com/support' },
    { name: 'Mental health resources',type: 'link', categoryCt: 'health',       description: 'Curated list of community mental health resources.',       url: 'https://example.com/health' },
    { name: 'Volunteer opportunities',type: 'link', categoryCt: 'community',    description: 'Open volunteer slots near you.',                           url: 'https://example.com/volunteer' },
    { name: 'Office map',             type: 'image',categoryCt: 'onboarding',   description: 'Map of the HQ office (floor 3, north wing).',               url: 'https://example.com/office-map.png' },
  ];
  for (let i = 0; i < libItems.length; i++) {
    const it = libItems[i]!;
    const id = `seed-pli-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.portal_library_item.upsert({
      where: { id },
      update: { name: it.name, type: it.type, categoryCt: it.categoryCt, description: it.description, url: it.url, officeId: HQ_OFFICE_ID, publishedAt: new Date(), updatedAt: Date.now() / 1000 },
      create: {
        id, name: it.name, type: it.type, categoryCt: it.categoryCt, description: it.description,
        url: it.url, visibility: 'all_beneficiaries', officeId: HQ_OFFICE_ID,
        publishedAt: new Date(), updatedAt: Date.now() / 1000,
      },
    });
  }

  // portal_faq (5): one per FAQ_CATEGORY code seeded (account, documents, forms, privacy) + 1 more.
  const faqs = [
    { categoryCt: 'account',   question: 'How do I reset my password?',                answer: 'On the login page, click "Forgot password" and follow the email link. The link expires in 30 minutes.' },
    { categoryCt: 'account',   question: 'Can I share my account with family?',       answer: 'No. Each beneficiary gets their own account to keep your records private and secure.' },
    { categoryCt: 'documents', question: 'Which documents are required?',             answer: 'See the Documents tab in your profile. Required docs are marked with a red dot.' },
    { categoryCt: 'forms',     question: 'I cannot submit a form — what should I do?', answer: 'Check that all required fields are filled, then try again. If the problem persists, contact support.' },
    { categoryCt: 'privacy',   question: 'Who can see my information?',               answer: 'Only your assigned caseworker and the program admin. You can audit access in your History tab.' },
  ];
  for (let i = 0; i < faqs.length; i++) {
    const f = faqs[i]!;
    const id = `seed-pfaq-${i.toString().padStart(2, '0')}-0000000000000000000`.slice(0, 50);
    await prisma.portal_faq.upsert({
      where: { id },
      update: { question: f.question, answer: f.answer, categoryCt: f.categoryCt, sortOrder: (i + 1) * 10, updatedAt: Date.now() / 1000 },
      create: {
        id, categoryCt: f.categoryCt, question: f.question, answer: f.answer,
        sortOrder: (i + 1) * 10, active: true, updatedAt: Date.now() / 1000,
      },
    });
  }
}
