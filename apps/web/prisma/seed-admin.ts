// Admin support surfaces: bug reports + inbox + anonymizer presets + dashboards
// + browser presets + saved queries + address book relationships + saved searches.
// Drives /admin/bug-reports, /admin/anonymizer, /admin/dashboards, /inbox.

import { randomUUID } from 'node:crypto';
import { HQ_OFFICE_ID, UR, type InputJsonValue, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

// Canonical Dashboard Builder shapes (see packages/shared dashboard types):
// `config` is a DashboardConfig and `layout` is a WidgetInstance[] (NOT the
// legacy react-grid-layout `{ columns, rows: [...] }`). Re-minted per upsert
// so both the create and update paths write a valid array.
const DEFAULT_DASHBOARD_CONFIG = { columns: 3, density: 'comfortable' } as const;
function defaultDashboardLayout(): InputJsonValue {
  return [
    { type: 'kpi.beneficiaries', size: 'S' },
    { type: 'kpi.documents', size: 'S' },
    { type: 'kpi.notifications', size: 'S' },
    { type: 'chart.beneficiariesByOffice', size: 'M' },
    { type: 'list.recentDocuments', size: 'M' },
    { type: 'feed.activity', size: 'M' },
  ].map((w) => ({ id: randomUUID(), type: w.type, title: '', size: w.size, config: {} })) as InputJsonValue;
}

// Casper Sub-project E: a pre-built case-management + outcomes dashboard.
function caseManagementLayout(): InputJsonValue {
  return [
    { type: 'kpi.casesActive', size: 'S' },
    { type: 'kpi.enrollmentsActive', size: 'S' },
    { type: 'kpi.formsPendingValidation', size: 'S' },
    { type: 'kpi.avgOutcomeImprovement', size: 'S' },
    { type: 'chart.casesByStatus', size: 'M' },
    { type: 'chart.riskDistribution', size: 'M' },
    { type: 'chart.enrollmentsByService', size: 'M' },
    { type: 'chart.outcomeChangeByIndicator', size: 'L' },
    { type: 'chart.riskTrend', size: 'M' },
    { type: 'chart.newIntakesTrend', size: 'L' },
  ].map((w) => ({ id: randomUUID(), type: w.type, title: '', size: w.size, config: {} })) as InputJsonValue;
}

// ─── Bug reports (4 child models) ─────────────────────────────────────────────
export async function seedBugReports(): Promise<void> {
  await prisma.bug_report.deleteMany({ where: { id: { startsWith: 'seed-bug-' } } });

  const severities = ['low', 'medium', 'high', 'critical'] as const;
  const statuses = ['open', 'in_progress', 'resolved', 'closed'] as const;
  const priorities = ['low', 'medium', 'high'] as const;
  const titles = [
    'Beneficiary export to CSV truncates Unicode names',
    'Address book tag filter ignores empty values',
    'AI assistant refuses to summarize document over 10MB',
    'Translation Manager: missing key after publish',
    'Form Engine: section delimiter visible in print preview',
    'Library upload: progress bar stuck at 100% on failure',
    'PWA: offline mode loses draft after page reload',
    'Reports: signature audit log missing on PKI renewal',
    'DMS: download presign URL expires before fetch',
    'Consent gate: EN translation missing for v1.0',
  ];
  const pages = ['/beneficiaries', '/address-book', '/ai', '/admin/translations', '/form-engine', '/library', '/portal', '/reports', '/dms', '/consent'];

  const userIds = [UR.admin, UR.editor, UR.viewer, UR.auditor];
  let idx = 0;
  for (let i = 0; i < titles.length; i++) {
    const bugId = `seed-bug-${i.toString().padStart(3, '0')}-00000000000000000000`.slice(0, 50);
    const status = statuses[i % statuses.length]!;
    const severity = severities[i % severities.length]!;
    const priority = priorities[i % priorities.length]!;
    const userId = userIds[i % userIds.length]!;
    const createdAt = new Date(Date.now() - (10 - i) * 86_400_000);

    await prisma.bug_report.create({
      data: {
        id: bugId, userId, title: titles[i]!,
        description: `Reproducible steps provided. Impact: ${severity}. Affected: ${pages[i]!}.`,
        steps: '1. Open affected page.\n2. Trigger the listed action.\n3. Observe defect.',
        severity, pageUrl: pages[i]!,
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        answers: [] as InputJsonValue, recentActions: [] as InputJsonValue, consoleErrors: [] as InputJsonValue,
        status, priority, createdAt, updatedAt: createdAt,
      },
    });

    const commentCount = i % 2 === 0 ? 2 : 1;
    for (let c = 0; c < commentCount; c++) {
      const cid = `seed-bugc-${idx.toString().padStart(4, '0')}-0000000000000000000`.slice(0, 50);
      idx += 1;
      await prisma.bug_report_comment.create({
        data: {
          id: cid, bugReportId: bugId, userId: UR.admin,
          content: c === 0 ? 'Reproduced. Investigating root cause.' : 'Deployed fix in v1.4.2 — please verify.',
          createdAt: new Date(createdAt.getTime() + (c + 1) * 3_600_000),
        },
      });
    }

    if (status !== 'open') {
      const hid = `seed-bugh-${i.toString().padStart(3, '0')}-00000000000000000000`.slice(0, 50);
      await prisma.bug_report_history.create({
        data: {
          id: hid, bugReportId: bugId, userId: UR.admin,
          fromStatus: 'open', toStatus: 'in_progress',
          createdAt: new Date(createdAt.getTime() + 1_800_000),
        },
      });
    }

    if (status !== 'closed') {
      const aid = `seed-buga-${i.toString().padStart(3, '0')}-00000000000000000000`.slice(0, 50);
      await prisma.bug_report_assignment.create({
        data: {
          id: aid, bugReportId: bugId,
          assigneeEmail: 'admin@ga10.local', assigneeName: 'Admin Local',
          assignedById: UR.admin,
          assignedAt: new Date(createdAt.getTime() + 600_000),
        },
      });
    }
  }
}

// ─── Internal inbox messages ───────────────────────────────────────────────────
export async function seedInbox(): Promise<void> {
  await prisma.internal_message.deleteMany({ where: { id: { startsWith: 'seed-im-' } } });

  const messages = [
    { from: UR.admin,   to: UR.editor,  subject: 'Q3 caseload review next Tuesday',     body: 'Hi — quick reminder that the quarterly case review is on the calendar. Please bring your top-3 open cases.',                          readAt: null },
    { from: UR.editor,  to: UR.admin,   subject: 'Re: Mentoring pairs Q3',              body: 'Pairs are confirmed. Sending the full spreadsheet by EOD Friday.',                                                                    readAt: new Date(Date.now() - 86_400_000) },
    { from: UR.admin,   to: UR.viewer,  subject: 'Read-only access to dashboards',      body: 'You now have access to the new dashboard. Let me know if you want a walkthrough.',                                                  readAt: null },
    { from: UR.auditor, to: UR.admin,   subject: 'Audit log review for May',            body: 'Spot checks are clean across the org. Only finding: a few inactive sessions on staff accounts. Action: revoke on next login.',      readAt: new Date(Date.now() - 2 * 86_400_000) },
    { from: UR.admin,   to: UR.editor,  subject: 'New scholarship fund opens Monday',   body: 'The scholarship fund is opening Monday. Please flag any candidates before EOD Sunday.',                                                readAt: new Date(Date.now() - 3 * 86_400_000) },
    { from: UR.editor,  to: UR.admin,   subject: 'Volunteer background checks',         body: 'All three new volunteers have cleared background checks. Ready to onboard.',                                                          readAt: null },
    { from: UR.admin,   to: UR.auditor, subject: 'Quarterly compliance report',         body: 'Draft attached. Please review sections 3 + 4 before Tuesday\'s board meeting.',                                                       readAt: new Date(Date.now() - 5 * 86_400_000) },
    { from: UR.auditor, to: UR.editor,  subject: 'Reminder: log personal data access',  body: 'Friendly reminder: any time you open a beneficiary record outside of an active case, log it via the audit trail button.',           readAt: null },
  ];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i]!;
    const id = `seed-im-${i.toString().padStart(3, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.internal_message.create({
      data: {
        id, fromUserId: m.from, toUserId: m.to,
        subject: m.subject, body: m.body, readAt: m.readAt,
        favorite: i === 0, archived: false,
        createdAt: new Date(Date.now() - (i + 1) * 6 * 3_600_000),
      },
    });
  }
}

// ─── Dashboards, browser presets, saved queries ────────────────────────────────
export async function seedDashboards(): Promise<void> {
  const presetUserIds = [UR.superAdmin, UR.admin, UR.editor, UR.viewer, UR.beneficiary];

  for (let i = 0; i < presetUserIds.length; i++) {
    const userId = presetUserIds[i]!;
    const id = `seed-dash-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.dashboard.upsert({
      where: { id },
      // Also rewrite config/layout on update so re-seeding heals rows that
      // still carry the legacy react-grid-layout shape.
      update: {
        name: 'Default dashboard', sortOrder: 10,
        config: DEFAULT_DASHBOARD_CONFIG as unknown as InputJsonValue,
        layout: defaultDashboardLayout(),
      },
      create: {
        id, userId, name: 'Default dashboard', icon: 'pi pi-th-large', isDefault: true, sortOrder: 10,
        config: DEFAULT_DASHBOARD_CONFIG as unknown as InputJsonValue,
        layout: defaultDashboardLayout(),
        updatedAt: Date.now() / 1000,
      },
    });
  }

  // Casper Sub-project E: seed a pre-built "Case management" dashboard for the
  // staff roles that work cases (admin + editor).
  const caseDashUserIds = [UR.admin, UR.editor];
  for (let i = 0; i < caseDashUserIds.length; i++) {
    const userId = caseDashUserIds[i]!;
    const id = `seed-dash-case-${i.toString().padStart(2, '0')}-000000000000`.slice(0, 50);
    await prisma.dashboard.upsert({
      where: { id },
      update: {
        name: 'Case management', sortOrder: 20,
        config: DEFAULT_DASHBOARD_CONFIG as unknown as InputJsonValue,
        layout: caseManagementLayout(),
      },
      create: {
        id, userId, name: 'Case management', icon: 'pi pi-briefcase', isDefault: false, sortOrder: 20,
        config: DEFAULT_DASHBOARD_CONFIG as unknown as InputJsonValue,
        layout: caseManagementLayout(),
        updatedAt: Date.now() / 1000,
      },
    });
  }

  for (let i = 0; i < presetUserIds.length; i++) {
    const userId = presetUserIds[i]!;
    const id = `seed-bp-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.user_browser_preset.upsert({
      where: { id },
      update: { isDefault: true },
      create: {
        id, userId, moduleId: 'beneficiaries',
        name: 'Active students', isDefault: true,
        filters: { status: 'active' } as InputJsonValue,
        sort: { field: 'lastName', dir: 'asc' } as InputJsonValue,
        hiddenColumns: [] as InputJsonValue,
        density: 'comfortable', viewMode: 'table', scrollMode: 'infinite', autoRefresh: 'off', pageSize: 25,
      },
    });
  }

  const queries = [
    { name: 'Active students in NORTH',  filters: { status: 'active', officeId: 'seed-office-north-00000000000000' } },
    { name: 'High-risk beneficiaries',   filters: { 'objectField.riskLevel': 'high' } },
    { name: 'Scholarship candidates',    filters: { tags: { contains: 'scholarship' } } },
  ];
  for (let i = 0; i < queries.length; i++) {
    const q = queries[i]!;
    const id = `seed-cq-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.custom_query_definition.upsert({
      where: { id },
      update: { name: q.name, description: `Saved query — ${q.name}.` },
      create: {
        id, name: q.name, description: `Saved query — ${q.name}.`, createdBy: UR.admin,
        models: ['beneficiary'] as InputJsonValue,
        relations: [] as InputJsonValue,
        columns: ['firstName', 'lastName', 'email', 'status', 'cityCt', 'gradeLevel'] as InputJsonValue,
        filters: q.filters as InputJsonValue,
      },
    });
  }
}

// ─── Anonymizer presets ───────────────────────────────────────────────────────
export async function seedAnonymizerPresets(): Promise<void> {
  const presets = [
    { id: 'seed-ano-low-0000000000000000000000000000', name: 'Light redaction', description: 'Redact direct identifiers only (name, email, phone).',           rule: 'pi pi-shield',   icon: 'pi pi-shield' },
    { id: 'seed-ano-med-0000000000000000000000000000', name: 'Standard redaction', description: 'Redact direct + financial + sensitive health fields.',     rule: 'pi pi-lock',     icon: 'pi pi-lock' },
    { id: 'seed-ano-high-000000000000000000000000000', name: 'Full anonymization', description: 'Replace all PII with synthetic placeholders.',            rule: 'pi pi-eye-slash',icon: 'pi pi-eye-slash' },
  ];
  for (const p of presets) {
    await prisma.anonymizer_preset.upsert({
      where: { id: p.id },
      update: { name: p.name, description: p.description, rule: p.rule, icon: p.icon },
      create: { id: p.id, name: p.name, description: p.description, rule: p.rule, icon: p.icon, createdBy: UR.admin },
    });
  }
}

// ─── AI settings: office + user + ai_eval ──────────────────────────────────────
export async function seedAiSettings(): Promise<void> {
  const caps = ['ai.command-palette', 'ai.form-suggestions', 'ai.translator', 'ai.semantic-search'];
  for (let i = 0; i < caps.length; i++) {
    const cap = caps[i]!;
    const id = `seed-oai-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.office_ai_settings.upsert({
      where: { id },
      update: { enabled: true },
      create: { id, officeId: HQ_OFFICE_ID, capKey: cap, enabled: true, updatedBy: UR.admin },
    });
  }

  const uaiId = 'seed-uai-admin-00000000000000000000000000'.slice(0, 50);
  await prisma.user_ai_settings.upsert({
    where: { id: uaiId },
    update: {},
    create: {
      id: uaiId, userId: UR.admin, model: 'claude-haiku-4-5', embeddingModel: 'text-embedding-3-small',
      featuresEnabled: { 'ai.command-palette': true, 'ai.semantic-search': true, 'ai.form-suggestions': true } as InputJsonValue,
      feedbackOptIn: true, memoryOptIn: false, historyOptIn: true,
    },
  });

  const evals = [
    { id: 'eval-cmd-palette-translate', surface: 'web', description: 'Command palette translates "open settings"',  passed: true  },
    { id: 'eval-form-suggest-city',     surface: 'web', description: 'Form suggests city from address line 1',      passed: true  },
    { id: 'eval-translator-batch',      surface: 'web', description: 'Translator preserves placeholders in batch',  passed: false },
  ];
  const lastRunAt = new Date();
  for (const e of evals) {
    await prisma.ai_eval.upsert({
      where: { id: e.id },
      update: { passed: e.passed, lastRunAt },
      create: {
        id: e.id, surface: e.surface, description: e.description, passed: e.passed,
        input: { sample: 'demo input' } as InputJsonValue,
        expected: 'demo expected',
        actual: e.passed ? 'demo expected' : 'demo got something else',
        lastPassed: e.passed ? lastRunAt : null, lastRunAt,
        updatedAt: Date.now() / 1000,
      },
    });
  }
}
