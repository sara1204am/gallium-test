// Reports module seeders: global settings (singleton) + 4 example templates
// (ficha, roster, constancia, demo-public) + generated reports + PKI certs +
// subscriptions + broadcasting + document import. Drives /admin/reports + the
// public /public-reports demo page.

import bcrypt from 'bcryptjs';
import { ADMIN_USER_ID, HQ_OFFICE_ID, UR, type InputJsonValue, type Prisma, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

// Reports module global settings (singleton). Seeds the current env-driven values
// as the editable defaults so behavior is unchanged until an admin edits the card.
// Idempotent: a fixed id + upsert. `update` only touches updatedAt so re-seeding
// never clobbers values an admin already changed in the UI.
const REPORT_SETTINGS_ID = 'seed-report-settings-0000000000';

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
}

export async function seedReportSettings(): Promise<void> {
  await prisma.reportSettings.upsert({
    where: { id: REPORT_SETTINGS_ID },
    update: {},
    create: {
      id: REPORT_SETTINGS_ID,
      pkiOrgName: process.env.PKI_ORG_NAME?.trim() || 'Gallium-10',
      pkiCountry: (process.env.PKI_COUNTRY?.trim() || 'BO').toUpperCase().slice(0, 2),
      signerNameMode: 'locked',
      defaultSignReason: null,
      cacheTtlSeconds: envInt('REPORT_CACHE_TTL', 300),
      jobTimeoutMs: envInt('REPORT_JOB_TIMEOUT_MS', 120000),
      maxJobRetries: envInt('MAX_JOB_RETRIES', 3),
      retentionDays: 0,
    },
  });
}

export async function seedReportTemplates(): Promise<void> {
  // ── Shared palette ──────────────────────────────────────────────────────────
  const PRIMARY = '#4f46e5';
  const PRIMARY_LIGHT = '#c7d2fe';
  const PRIMARY_BG = '#f5f3ff';
  const GRAY = '#6b7280';
  const DARK = '#1e1b4b';
  const TEXT = '#111827';
  const BORDER = '#e5e7eb';

  // ── Helper: base element fields ─────────────────────────────────────────────
  const el = (
    id: string,
    type: string,
    x: number, y: number, w: number, h: number,
    props: Record<string, unknown>,
    style: Record<string, unknown> = {},
    binding?: string,
  ) => ({ id, type, x, y, w, h, locked: false, visible: true, props, style, ...(binding ? { binding } : {}) });

  // ── Datasource objects (new format) ─────────────────────────────────────────
  const fichaDs = {
    id: 'ds-ficha-01',
    name: 'Beneficiario',
    type: 'internal',
    queryKey: 'beneficiary-detail',
    columns: [
      { key: 'firstName',  label: 'Nombre',      type: 'text', visible: true },
      { key: 'lastName',   label: 'Apellido',     type: 'text', visible: true },
      { key: 'email',      label: 'Email',        type: 'text', visible: true },
      { key: 'status',     label: 'Estado',       type: 'text', visible: true },
      { key: 'genderCt',   label: 'Género',       type: 'text', visible: true },
      { key: 'gradeLevel', label: 'Nivel',        type: 'text', visible: true },
      { key: 'cityCt',     label: 'Ciudad',       type: 'text', visible: true },
      { key: 'teacherCt',  label: 'Docente',      type: 'text', visible: true },
      { key: 'birthDate',  label: 'Nacimiento',   type: 'date', visible: true },
    ],
    sampleData: [{ firstName: 'Juan', lastName: 'Pérez', email: 'juan@ejemplo.com', status: 'active', genderCt: 'M', gradeLevel: '5to', cityCt: 'La Paz', teacherCt: 'Prof. García', birthDate: '2010-03-15' }],
  };

  const rosterDs = {
    id: 'ds-roster-01',
    name: 'Beneficiarios',
    type: 'internal',
    queryKey: 'beneficiary-list',
    columns: [
      { key: 'firstName',  label: 'Nombre',   type: 'text', visible: true },
      { key: 'lastName',   label: 'Apellido', type: 'text', visible: true },
      { key: 'email',      label: 'Email',    type: 'text', visible: true },
      { key: 'status',     label: 'Estado',   type: 'text', visible: true },
      { key: 'genderCt',   label: 'Género',   type: 'text', visible: true },
      { key: 'gradeLevel', label: 'Nivel',    type: 'text', visible: true },
      { key: 'cityCt',     label: 'Ciudad',   type: 'text', visible: true },
    ],
    sampleData: [
      { firstName: 'Ana',    lastName: 'García', email: 'ana@ejemplo.com',    status: 'active',   genderCt: 'F', gradeLevel: '4to', cityCt: 'Santa Cruz' },
      { firstName: 'Carlos', lastName: 'López',  email: 'carlos@ejemplo.com', status: 'active',   genderCt: 'M', gradeLevel: '6to', cityCt: 'Cochabamba' },
      { firstName: 'María',  lastName: 'Torres', email: 'maria@ejemplo.com',  status: 'inactive', genderCt: 'F', gradeLevel: '3ro', cityCt: 'La Paz'     },
    ],
  };

  const constanciaDs = { ...fichaDs, id: 'ds-constancia-01', name: 'Beneficiario' };

  // ── Canvas: ficha-beneficiario ───────────────────────────────────────────────
  // Self-contained SVG logo as a data URI so the ficha's `image` element always
  // renders without an external asset (C-12/§27 — ficha must use a real image).
  // font-family Helvetica (not Arial): the frontend react-pdf engine only ships
  // built-in fonts, so an SVG logo with a non-built-in family fails generation.
  const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="#ffffff"/><text x="20" y="26" font-size="15" text-anchor="middle" fill="#6d28d9" font-family="Helvetica" font-weight="bold">G10</text></svg>';
  const LOGO_DATA_URI = `data:image/svg+xml;base64,${Buffer.from(LOGO_SVG).toString('base64')}`;

  const fichaCanvas = {
    schemaVersion: 1,
    pages: [{
      id: 'page-1', size: 'A4', orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
      elements: [
        el('hdr-bg',    'shape', 0,   0,   595, 72,  {}, { backgroundColor: PRIMARY }),
        el('hdr-logo',  'image', 40,  16,  40,  40,  { url: LOGO_DATA_URI }, {}),
        el('hdr-title', 'text',  92,  18,  350, 28,  { content: 'Ficha del Beneficiario' }, { fontSize: 20, fontWeight: 'bold', color: '#ffffff' }),
        el('hdr-org',   'text',  440, 22,  115, 18,  { content: 'Gallium-10' },             { fontSize: 11, color: PRIMARY_LIGHT, textAlign: 'right' }),
        el('name-first', 'text', 40,  92,  240, 30, { content: 'Nombre', datasourceId: fichaDs.id }, { fontSize: 22, fontWeight: 'bold', color: DARK }, 'firstName'),
        el('name-last',  'text', 290, 92,  265, 30, { content: 'Apellido', datasourceId: fichaDs.id }, { fontSize: 22, fontWeight: 'bold', color: DARK }, 'lastName'),
        el('name-sep',   'shape', 40, 126, 515, 1,  {}, { backgroundColor: BORDER }),
        el('status-lbl', 'text', 40,  136, 80,  16, { content: 'Estado:' },                                    { fontSize: 10, fontWeight: 'bold', color: GRAY }),
        el('status-val', 'text', 125, 136, 200, 16, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: PRIMARY }, 'status'),
        el('email-lbl',  'text', 40,  170, 100, 14, { content: 'Email' },           { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('email-val',  'text', 40,  186, 240, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'email'),
        el('gender-lbl', 'text', 310, 170, 80,  14, { content: 'Género' },          { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('gender-val', 'text', 310, 186, 245, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'genderCt'),
        el('grade-lbl',  'text', 40,  218, 100, 14, { content: 'Nivel / Grado' },   { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('grade-val',  'text', 40,  234, 240, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'gradeLevel'),
        el('city-lbl',   'text', 310, 218, 80,  14, { content: 'Ciudad' },          { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('city-val',   'text', 310, 234, 245, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'cityCt'),
        el('birth-lbl',   'text', 40,  266, 120, 14, { content: 'Fecha de Nacimiento' }, { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('birth-val',   'text', 40,  282, 240, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'birthDate'),
        el('teacher-lbl', 'text', 310, 266, 80,  14, { content: 'Docente' },            { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('teacher-val', 'text', 310, 282, 245, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'teacherCt'),
        el('foot-sep',  'shape', 40,  790, 515, 1,  {}, { backgroundColor: BORDER }),
        el('foot-text', 'text',  40,  798, 300, 14, { content: 'Documento generado por Gallium-10' }, { fontSize: 9, color: GRAY }),
        el('foot-page', 'page-number', 460, 798, 95, 14, { prefix: 'Pág. ', suffix: '' }, { fontSize: 9, color: GRAY, textAlign: 'right' }),
      ],
    }],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  };

  // ── Canvas: roster-beneficiarios-oficina ────────────────────────────────────
  const rosterCanvas = {
    schemaVersion: 1,
    pages: [{
      id: 'page-1', size: 'A4', orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
      elements: [
        el('hdr-bg',    'shape', 0,  0,  595, 60, {}, { backgroundColor: PRIMARY }),
        el('hdr-title', 'text',  40, 16, 400, 28, { content: 'Nómina de Beneficiarios' }, { fontSize: 18, fontWeight: 'bold', color: '#ffffff' }),
        el('hdr-org',   'text',  440, 20, 115, 18, { content: 'Gallium-10' },             { fontSize: 11, color: PRIMARY_LIGHT, textAlign: 'right' }),
        el('table', 'table', 40, 76, 515, 694, {
          datasourceId: rosterDs.id,
          showHeader: true,
          striped: true,
          columns: [
            { field: 'firstName',  header: 'Nombre',   width: 90,  format: 'text', visible: true },
            { field: 'lastName',   header: 'Apellido', width: 90,  format: 'text', visible: true },
            { field: 'email',      header: 'Email',    width: 150, format: 'text', visible: true },
            { field: 'status',     header: 'Estado',   width: 55,  format: 'text', visible: true },
            { field: 'cityCt',     header: 'Ciudad',   width: 75,  format: 'text', visible: true },
            { field: 'gradeLevel', header: 'Nivel',    width: 55,  format: 'text', visible: true },
          ],
        }, { fontSize: 10 }),
        el('foot-sep',  'shape', 40,  790, 515, 1,  {}, { backgroundColor: BORDER }),
        el('foot-text', 'text',  40,  798, 300, 14, { content: 'Documento generado por Gallium-10' }, { fontSize: 9, color: GRAY }),
        el('foot-page', 'page-number', 460, 798, 95, 14, { prefix: 'Pág. ', suffix: '' }, { fontSize: 9, color: GRAY, textAlign: 'right' }),
      ],
    }],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  };

  // ── Canvas: constancia-beneficiario ─────────────────────────────────────────
  const constanciaCanvas = {
    schemaVersion: 1,
    pages: [{
      id: 'page-1', size: 'A4', orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
      elements: [
        el('top-bar',    'shape', 0, 0,   595, 14, {}, { backgroundColor: PRIMARY }),
        el('bottom-bar', 'shape', 0, 828, 595, 14, {}, { backgroundColor: PRIMARY }),
        el('org-name', 'text', 40, 30, 515, 22, { content: 'GALLIUM-10' }, { fontSize: 13, fontWeight: 'bold', color: PRIMARY, textAlign: 'center' }),
        el('cert-title', 'text', 40, 75, 515, 50, { content: 'CONSTANCIA DE INSCRIPCIÓN' }, { fontSize: 26, fontWeight: 'bold', color: DARK, textAlign: 'center' }),
        el('title-line', 'shape', 160, 128, 275, 2, {}, { backgroundColor: PRIMARY }),
        el('intro', 'text', 80, 150, 435, 30, { content: 'Por medio de la presente se hace constar que:' }, { fontSize: 13, color: '#374151', textAlign: 'center' }),
        el('name-first', 'text', 80,  205, 195, 34, { content: 'Nombre',   datasourceId: constanciaDs.id }, { fontSize: 24, fontWeight: 'bold', color: DARK, textAlign: 'right'  }, 'firstName'),
        el('name-space', 'text', 278, 205, 40,  34, { content: ' '  },                                     { fontSize: 24, fontWeight: 'bold', color: DARK, textAlign: 'center' }),
        el('name-last',  'text', 320, 205, 195, 34, { content: 'Apellido', datasourceId: constanciaDs.id }, { fontSize: 24, fontWeight: 'bold', color: DARK, textAlign: 'left'   }, 'lastName'),
        el('name-line',  'shape', 80, 242, 435, 2,  {}, { backgroundColor: PRIMARY }),
        el('body', 'text', 80, 260, 435, 55, { content: 'se encuentra debidamente inscrito/a y activo/a en nuestro programa educativo, habiendo cumplido con todos los requisitos establecidos.' }, { fontSize: 13, color: '#374151', textAlign: 'center' }),
        el('details-bg', 'shape', 80, 335, 355, 90, {}, { backgroundColor: PRIMARY_BG, borderWidth: 1, borderColor: '#c4b5fd', borderRadius: 6 }),
        el('grade-lbl',  'text', 100, 350, 110, 14, { content: 'Nivel / Grado:' }, { fontSize: 10, fontWeight: 'bold', color: GRAY }),
        el('grade-val',  'text', 215, 350, 200, 14, { content: '—', datasourceId: constanciaDs.id }, { fontSize: 11, color: DARK }, 'gradeLevel'),
        el('city-lbl',   'text', 100, 374, 110, 14, { content: 'Ciudad:' },        { fontSize: 10, fontWeight: 'bold', color: GRAY }),
        el('city-val',   'text', 215, 374, 200, 14, { content: '—', datasourceId: constanciaDs.id }, { fontSize: 11, color: DARK }, 'cityCt'),
        el('status-lbl', 'text', 100, 398, 110, 14, { content: 'Estado:' },        { fontSize: 10, fontWeight: 'bold', color: GRAY }),
        el('status-val', 'text', 215, 398, 200, 14, { content: '—', datasourceId: constanciaDs.id }, { fontSize: 11, color: DARK }, 'status'),
        el('qr', 'qr', 452, 340, 65, 65, { value: '{{verifyUrl}}' }, {}),
        el('sig-line',  'shape', 80,  670, 195, 1,  {}, { backgroundColor: '#374151' }),
        el('sig-label', 'text',  80,  676, 195, 14, { content: 'Autorizado por' }, { fontSize: 9,  color: GRAY,     textAlign: 'center' }),
        el('sig-org',   'text',  80,  690, 195, 16, { content: 'Gallium-10' },     { fontSize: 10, color: '#374151', fontWeight: 'bold', textAlign: 'center' }),
        el('foot-sep',  'shape', 40,  760, 515, 1,  {}, { backgroundColor: BORDER }),
        el('foot-text', 'text',  40,  768, 515, 14, { content: 'Este documento tiene validez oficial. Para verificar su autenticidad, escanee el código QR.' }, { fontSize: 9, color: GRAY, textAlign: 'center' }),
      ],
    }],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  };

  // ── Parameters (new format — lowercase types) ────────────────────────────────
  const idParam    = [{ name: 'id', type: 'string', required: true, label: 'Beneficiario', widget: 'entity', source: 'beneficiary', perRecipient: true }] as InputJsonValue;
  const rosterParams = [
    { name: 'officeId', type: 'string', required: false, label: 'ID de oficina (vacío = mis oficinas)' },
    { name: 'status',   type: 'string', required: false, label: 'Estado (active / inactive)' },
  ] as InputJsonValue;

  // ── Public demo report (C-12/§27): no PII, static data, reachable without a
  //    session at /public-reports/demo-public. Showcases showTotals + currentDate.
  const demoPublicDs = {
    id: 'ds-demo-public-01',
    name: 'Demostración',
    type: 'static',
    columns: [
      { key: 'mes',   label: 'Mes',   type: 'text',   visible: true },
      { key: 'total', label: 'Total', type: 'number', visible: true },
    ],
    data: [
      { mes: 'Enero',   total: 120 },
      { mes: 'Febrero', total: 145 },
      { mes: 'Marzo',   total: 98 },
    ],
  };
  const demoPublicCanvas = {
    schemaVersion: 1,
    pages: [{
      id: 'page-1', size: 'A4', orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
      elements: [
        el('hdr', 'text', 40, 30, 515, 28, { content: 'Reporte Público de Demostración' }, { fontSize: 18, fontWeight: 'bold', color: DARK }),
        el('sub', 'text', 40, 62, 515, 16, { content: 'Generado el {{currentDate}}' }, { fontSize: 10, color: GRAY }),
        el('tbl', 'table', 40, 100, 515, 300, {
          datasourceId: demoPublicDs.id,
          showHeader: true, striped: true, showTotals: true,
          columns: [
            { field: 'mes',   header: 'Mes',   width: 250, format: 'text',   visible: true },
            { field: 'total', header: 'Total', width: 250, format: 'number', visible: true },
          ],
        }, { fontSize: 11 }),
      ],
    }],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  };

  const templates = [
    {
      id:          'seed-rpt-ficha-beneficiario-00000',
      name:        'Ficha del Beneficiario',
      slug:        'ficha-beneficiario',
      description: 'Ficha individual con datos personales e información de inscripción.',
      category:    'beneficiary',
      engine:      'frontend',
      requiresSignature: false,
      signatureReason: null as string | null,
      isPublic:    false,
      publicConfig: null as InputJsonValue | null,
      parameters:  idParam,
      datasources: [fichaDs] as InputJsonValue,
      canvasJson:  fichaCanvas as unknown as InputJsonValue,
    },
    {
      id:          'seed-rpt-roster-beneficiarios-000',
      name:        'Nómina de Beneficiarios',
      slug:        'roster-beneficiarios-oficina',
      description: 'Listado completo de beneficiarios de la oficina del usuario.',
      category:    'beneficiary',
      engine:      'auto',
      requiresSignature: false,
      signatureReason: null as string | null,
      isPublic:    false,
      publicConfig: null as InputJsonValue | null,
      parameters:  rosterParams,
      datasources: [rosterDs] as InputJsonValue,
      canvasJson:  rosterCanvas as unknown as InputJsonValue,
    },
    {
      id:          'seed-rpt-constancia-beneficiario0',
      name:        'Constancia de Inscripción',
      slug:        'constancia-beneficiario',
      description: 'Constancia formal de inscripción con diseño de certificado y código QR.',
      category:    'certificate',
      engine:      'auto',
      requiresSignature: true,
      signatureReason: 'Constancia oficial de inscripción' as string | null,
      isPublic:    false,
      publicConfig: null as InputJsonValue | null,
      parameters:  idParam,
      datasources: [constanciaDs] as InputJsonValue,
      canvasJson:  constanciaCanvas as unknown as InputJsonValue,
    },
    {
      id:          'seed-rpt-demo-public-0000000000',
      name:        'Reporte Público de Demostración',
      slug:        'demo-public',
      description: 'Reporte público de ejemplo, accesible sin sesión.',
      category:    'public',
      engine:      'frontend',
      requiresSignature: false,
      signatureReason: null as string | null,
      isPublic:    true,
      publicConfig: { showWatermark: true, requireCaptcha: false, hiddenFields: [] } as InputJsonValue | null,
      parameters:  [] as InputJsonValue,
      datasources: [demoPublicDs] as InputJsonValue,
      canvasJson:  demoPublicCanvas as unknown as InputJsonValue,
    },
  ];

  for (const t of templates) {
    await prisma.reportTemplate.upsert({
      where: { slug: t.slug },
      update: {
        canvasJson:  t.canvasJson,
        datasources: t.datasources,
        parameters:  t.parameters,
        engine:      t.engine,
        requiresSignature: t.requiresSignature,
        signatureReason:   t.signatureReason ?? undefined,
        isPublic:          t.isPublic,
        publicConfig:      t.publicConfig ?? undefined,
        isPublished: true,
        lifecycleStatus: 'published',
        updatedAt:   Date.now() / 1000,
      },
      create: {
        id:          t.id,
        name:        t.name,
        slug:        t.slug,
        description: t.description,
        category:    t.category,
        engine:      t.engine,
        requiresSignature: t.requiresSignature,
        signatureReason:   t.signatureReason ?? undefined,
        isPublic:          t.isPublic,
        publicConfig:      t.publicConfig ?? undefined,
        parameters:  t.parameters,
        datasources: t.datasources,
        canvasJson:  t.canvasJson,
        ownerId:     ADMIN_USER_ID,
        isPublished: true,
        lifecycleStatus: 'published',
        updatedAt:   Date.now() / 1000,
      },
    });
  }
}

// Generated reports + PKI + subscriptions + broadcasting + document import.
// Drives /admin/reports execution surface.
export async function seedGeneratedReports(): Promise<void> {
  const templates = await prisma.reportTemplate.findMany({ select: { id: true, slug: true }, take: 10 });
  if (templates.length === 0) {
    console.log('  ⚠ skip generated reports (no ReportTemplate)');
    return;
  }
  const tpl = (slug: string) => templates.find((t) => t.slug === slug)?.id;

  // PKI: 1 self-signed dev certificate (placeholder PEM).
  const pkiId = 'seed-pki-dev-000000000000000000000000000000'.slice(0, 50);
  const now = new Date();
  await prisma.pkiCertificate.upsert({
    where: { id: pkiId },
    update: { status: 'ACTIVE' },
    create: {
      id: pkiId, type: 'SIGNING', commonName: 'Gallium Dev Signing CA',
      certificate: '-----BEGIN CERTIFICATE-----\nMIIDazCCAlOgAwIBAgIUPLACEHOLDERDEV0000000000000000\n-----END CERTIFICATE-----',
      encryptedPrivateKey: 'PLACEHOLDER_ENCRYPTED_PK',
      serialNumber: 'DEV-CA-0001', validFrom: now, validTo: new Date(now.getTime() + 365 * 86_400_000),
      status: 'ACTIVE',
    },
  });

  // UserCertificate: 1 mapping admin → PKI.
  const userCertId = 'seed-usercert-admin-0000000000000000000'.slice(0, 50);
  await prisma.userCertificate.upsert({
    where: { id: userCertId },
    update: { status: 'ACTIVE' },
    create: {
      id: userCertId, userId: UR.admin, certificate: '-----BEGIN CERTIFICATE-----\nMIIDazCCAlOgAwIBAgIUPLACEHOLDERUSER00000000000000\n-----END CERTIFICATE-----',
      p12Bundle: Buffer.from('PLACEHOLDER_P12_BUNDLE'),
      serialNumber: 'USR-ADMIN-0001', validFrom: now, validTo: new Date(now.getTime() + 365 * 86_400_000),
      status: 'ACTIVE',
    },
  });

  // GeneratedReport: 3 rows (one per template, with different statuses).
  const fichaId  = tpl('ficha-beneficiario');
  const rosterId = tpl('roster-beneficiarios-oficina');
  const constId  = tpl('constancia-beneficiario');
  const reports: Array<{ id: string; templateId: string; status: string; signedAt: Date | null }> = [];
  if (fichaId)  reports.push({ id: 'seed-genrep-ficha-signed-00000000000000',  templateId: fichaId,  status: 'signed',  signedAt: now });
  if (rosterId) reports.push({ id: 'seed-genrep-roster-pending-00000000000000', templateId: rosterId, status: 'pending', signedAt: null });
  if (constId)  reports.push({ id: 'seed-genrep-const-unsigned-0000000000000',  templateId: constId,  status: 'unsigned',signedAt: null });

  for (const r of reports) {
    await prisma.generatedReport.upsert({
      where: { id: r.id },
      update: { status: r.status, signedAt: r.signedAt },
      create: {
        id: r.id, templateId: r.templateId, status: r.status,
        params: { officeId: HQ_OFFICE_ID } as InputJsonValue,
        output: 'pdf', engine: 'react-pdf',
        filePath: `default/reports/${r.id}.pdf`, fileSize: 120_000, pageCount: 1,
        hash: `devhash-${r.id.replace(/[^a-z0-9]/gi, '').slice(0, 24).padEnd(24, '0')}`,
        signedAt: r.signedAt, signerUserId: r.signedAt ? UR.admin : null,
        requestedBy: UR.admin, isLocal: true, expiresAt: new Date(now.getTime() + 30 * 86_400_000),
      },
    });
  }

  // ReportSignature: 1 for the signed report.
  const signedRep = reports.find((r) => r.status === 'signed');
  if (signedRep) {
    const sigId = 'seed-repsig-ficha-000000000000000000000000'.slice(0, 50);
    await prisma.reportSignature.upsert({
      where: { id: sigId },
      update: { status: 'completed' },
      create: {
        id: sigId, generatedReportId: signedRep.id, templateId: signedRep.templateId,
        provider: 'native', signerUserId: UR.admin, submissionId: 'DEV-SUB-0001',
        submitterEmail: 'admin@ga10.local', submitterName: 'Admin Local',
        status: 'completed', signedFilePath: `default/reports/${signedRep.id}.signed.pdf`,
        auditLogPath: `default/reports/${signedRep.id}.audit.json`,
        signedHash: `devsig-${signedRep.id.slice(-12)}`,
        createdBy: UR.admin, completedAt: now,
      },
    });

    await prisma.signatureAuditLog.create({
      data: {
        id: `seed-sigal-ficha-${Date.now().toString().padStart(8, '0')}-00000000`.slice(0, 50),
        userId: UR.admin, generatedReportId: signedRep.id,
        documentHash: `devhash-${signedRep.id.replace(/[^a-z0-9]/gi, '').slice(0, 24).padEnd(24, '0')}`,
        certificateSerial: 'USR-ADMIN-0001',
        signedAt: now, reason: 'Dev demo signature',
      },
    });
  }

  // ReportApiKey: 1 dev key for admin. The full key below is a KNOWN dev secret so
  // the seeded "Report as API" key actually authenticates: verifyApiKey looks up by
  // prefix = key.slice(0, PREFIX_LENGTH=10) and bcrypt-compares the full key, so the
  // stored prefix MUST be the first 10 chars and keyHash the bcrypt of the full key.
  // Use it (dev only) as:  x-api-key: sk_dev_reportapikey_for_local_testing_only_0001
  const apiKeyId = 'seed-repkey-admin-0000000000000000000000'.slice(0, 50);
  const DEV_API_KEY = 'sk_dev_reportapikey_for_local_testing_only_0001';
  const devApiKeyHash = await bcrypt.hash(DEV_API_KEY, 12);
  await prisma.reportApiKey.upsert({
    where: { id: apiKeyId },
    update: { keyHash: devApiKeyHash, prefix: DEV_API_KEY.slice(0, 10) },
    create: {
      id: apiKeyId, name: 'Admin dev key',
      keyHash: devApiKeyHash, prefix: DEV_API_KEY.slice(0, 10),
      allowedSlugs: ['ficha-beneficiario', 'roster-beneficiarios-oficina'],
      rateLimit: 120, ownerId: UR.admin, expiresAt: new Date(now.getTime() + 90 * 86_400_000),
    },
  });

  // ReportSubscription: 1 weekly roster subscription.
  if (rosterId) {
    const subId = 'seed-repsub-weekly-roster-000000000000000'.slice(0, 50);
    await prisma.reportSubscription.upsert({
      where: { id: subId },
      update: { status: 'ACTIVE' },
      create: {
        id: subId, name: 'Weekly roster (NORTH)', templateId: rosterId, userId: UR.admin,
        cronExpr: '0 8 * * 1', timezone: 'America/New_York',
        params: { officeId: 'seed-office-north-00000000000000' } as InputJsonValue,
        delivery: { email: ['admin@ga10.local'] } as InputJsonValue,
        status: 'ACTIVE', runAsService: true, nextRunAt: new Date(now.getTime() + 7 * 86_400_000),
      },
    });

    const execId = 'seed-subexec-1-000000000000000000000000000'.slice(0, 50);
    await prisma.subscriptionExecution.upsert({
      where: { id: execId },
      update: {},
      create: {
        id: execId, subscriptionId: subId, status: 'COMPLETED',
        generatedId: 'seed-genrep-roster-pending-00000000000000',
        executedAt: new Date(now.getTime() - 7 * 86_400_000),
      },
    });
  }

  // Broadcasting: 1 with 2 recipients (admin + editor).
  if (constId) {
    const bcId = 'seed-bc-const-2026-000000000000000000000'.slice(0, 50);
    await prisma.broadcasting.upsert({
      where: { id: bcId },
      update: { status: 'completed' },
      create: {
        id: bcId, name: 'Q1 Constancia broadcast', templateId: constId, requestedBy: UR.admin,
        sharedParams: {} as InputJsonValue,
        delivery: { email: ['batch@example.com'] } as InputJsonValue,
        status: 'completed', totalCount: 2, sentCount: 2, failedCount: 0,
        startedAt: new Date(now.getTime() - 3_600_000), completedAt: new Date(now.getTime() - 3_500_000),
      },
    });
    // Look up real beneficiary ids so the broadcast recipient FKs resolve.
    const bens = await prisma.beneficiary.findMany({ select: { id: true }, take: 2, orderBy: { id: 'asc' } });
    for (let i = 0; i < 2; i++) {
      const rId = `seed-bcrec-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
      await prisma.broadcastRecipient.upsert({
        where: { id: rId },
        update: {},
        create: {
          id: rId, broadcastingId: bcId,
          externalId: bens[i]?.id ?? `seed-bc-ext-${i}`,
          name: bens[i] ? `Beneficiary ${i + 1}` : `Recipient ${i + 1}`,
          email: `student${(i + 1).toString().padStart(2, '0')}@ga10.com`,
          status: 'completed', generatedId: `seed-genrep-const-unsigned-0000000000000`,
          processedAt: new Date(now.getTime() - 3_550_000),
        },
      });
    }
  }

  // ReportDocumentImport: 1 demo docx import.
  const repimpId = 'seed-repimp-demo-000000000000000000000000'.slice(0, 50);
  await prisma.reportDocumentImport.upsert({
    where: { id: repimpId },
    update: { updatedAt: Date.now() / 1000 },
    create: {
      id: repimpId, ownerId: UR.admin, status: 'converted', format: 'docx',
      sourceKey: 'default/reports/imports/demo-source.docx',
      pdfKey: 'default/reports/imports/demo-source.pdf',
      jobId: 'DEV-JOB-IMPORT-0001', specJson: { pages: 1, sections: 1 } as InputJsonValue,
      updatedAt: Date.now() / 1000,
    } as Prisma.ReportDocumentImportUncheckedCreateInput,
  });
}
