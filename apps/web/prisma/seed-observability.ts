// Observability / /admin/logs example data. Idempotent cleanup + 24 rows per
// source across 12 log tables. Also seeds 10 monitoring address_book contacts
// (seed-contact-0..9) that other domain files can safely reference.

import { faker } from '@faker-js/faker';
import { type InputJsonValue, type Prisma, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

const SEED_LOGS_ACTOR_ID = 'seed-user-admin-0000000000000000';

export async function seedMonitoringLogs(): Promise<void> {
  const actorId = SEED_LOGS_ACTOR_ID;

  // Resolve the real admin user id (the constant above assumes the seed ran,
  // but a fresh DB may not have created the row yet — fall back to the first user).
  const realAdmin = await prisma.user.findUnique({ where: { id: actorId }, select: { id: true } });
  const resolvedActor = realAdmin?.id ?? (await prisma.user.findFirst({ select: { id: true } }))?.id ?? null;
  if (!resolvedActor) {
    console.log('  ⚠ skip monitoring logs (no actor)');
    return;
  }

  const now = new Date();

  // Deterministic faker stream so re-runs produce identical example data.
  faker.seed(20260616);

  const N = 24; // ≥20 rows per source.

  // Reusable id pools. `pickUser` always resolves to a valid user id (FK-safe).
  const users = await prisma.user.findMany({ select: { id: true }, take: 40 });
  const userIds = users.map((u) => u.id);
  if (userIds.length === 0) {
    console.log('  ⚠ skip monitoring logs (no users)');
    return;
  }
  const pickUser = () => userIds[faker.number.int({ min: 0, max: userIds.length - 1 })] ?? resolvedActor;
  const libs = await prisma.library.findMany({ select: { id: true }, take: 40 });
  const libIds = libs.map((l) => l.id);
  const bens = await prisma.beneficiary.findMany({ select: { id: true }, take: 40 });
  const benIds = bens.map((b) => b.id);

  const spread = () =>
    new Date(now.getTime() - faker.number.int({ min: 0, max: 14 * 24 }) * 3600 * 1000);
  const pick = <T>(arr: readonly T[]): T => arr[faker.number.int({ min: 0, max: arr.length - 1 })]!;

  // ── Idempotent cleanup (children before parents) ──────────────────────────
  await prisma.comms_log.deleteMany({ where: { id: { startsWith: 'seed-commslog-' } } });
  await prisma.address_book.deleteMany({ where: { id: { startsWith: 'seed-contact-' } } });
  await prisma.retention_audit_log.deleteMany({ where: { id: { startsWith: 'seed-retlog-' } } });
  await prisma.retention_policy.deleteMany({ where: { id: { startsWith: 'seed-retpol-' } } });
  await prisma.session.deleteMany({ where: { id: { startsWith: 'seed-sess-' } } });
  await prisma.system_log.deleteMany({ where: { id: { startsWith: 'seed-syslog-' } } });
  await prisma.unified_application_log.deleteMany({ where: { id: { startsWith: 'seed-applog-' } } });
  await prisma.audit_access_log.deleteMany({ where: { id: { startsWith: 'seed-auditlog-' } } });
  await prisma.user_login_log.deleteMany({ where: { id: { startsWith: 'seed-authlog-' } } });
  await prisma.entity_audit_log.deleteMany({ where: { id: { startsWith: 'seed-entlog-' } } });
  await prisma.dms_log.deleteMany({ where: { id: { startsWith: 'seed-dmslog-' } } });
  await prisma.library_log.deleteMany({ where: { id: { startsWith: 'seed-liblog-' } } });
  await prisma.ai_prompt_log.deleteMany({ where: { id: { startsWith: 'seed-ailog-' } } });
  await prisma.anonymizer_log.deleteMany({ where: { id: { startsWith: 'seed-anonlog-' } } });

  // 1. system_log ─────────────────────────────────────────────────────────────
  const methods = ['GET', 'POST', 'PUT', 'DELETE'] as const;
  const statuses = [200, 201, 204, 400, 401, 403, 404, 500] as const;
  const sysRows: Prisma.system_logCreateManyInput[] = Array.from({ length: N }, (_, i) => {
    const statusCode = pick(statuses);
    return {
      id: `seed-syslog-${i}`,
      method: pick(methods),
      endpoint: `/api/${faker.helpers.slugify(faker.system.directoryPath().replace(/^\//, '')) || faker.word.noun()}`,
      statusCode,
      responseTime: faker.number.int({ min: 5, max: 900 }),
      userId: pickUser(),
      ipAddress: faker.internet.ipv4(),
      actionType: 'API_REQUEST',
      errorMessage: statusCode >= 500 ? faker.lorem.sentence() : null,
      createdAt: spread(),
    };
  });
  await prisma.system_log.createMany({ data: sysRows });

  // 2. unified_application_log ──────────────────────────────────────────────────
  const appLevels = ['info', 'warn', 'error', 'debug'] as const;
  const appModules = ['auth', 'sync', 'export', 'ai', 'worker', 'import', 'portal'] as const;
  const appRows: Prisma.unified_application_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-applog-${i}`,
    level: pick(appLevels),
    module: pick(appModules),
    actionType: `${faker.hacker.verb()}.${faker.hacker.noun()}`,
    metadata: {
      durationMs: faker.number.int({ min: 1, max: 9000 }),
      attempt: faker.number.int({ min: 1, max: 5 }),
      ref: faker.string.alphanumeric(8),
    } as InputJsonValue,
    userId: pickUser(),
    ipAddress: faker.internet.ipv4(),
    createdAt: spread(),
  }));
  await prisma.unified_application_log.createMany({ data: appRows });

  // 3. audit_access_log ─────────────────────────────────────────────────────────
  const auditTypes = ['beneficiary.search', 'export.run', 'report.view', 'audit.access'] as const;
  const auditRows: Prisma.audit_access_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-auditlog-${i}`,
    adminUserId: pickUser(),
    logType: pick(auditTypes),
    searchCriteria: {
      query: faker.word.words({ count: { min: 1, max: 3 } }),
      status: faker.helpers.arrayElement(['active', 'inactive', 'all']),
    } as InputJsonValue,
    resultCount: faker.number.int({ min: 0, max: 200 }),
    ipAddress: faker.internet.ipv4(),
    createdAt: spread(),
  }));
  await prisma.audit_access_log.createMany({ data: auditRows });

  // 4. user_login_log (auth tab) ────────────────────────────────────────────────
  const authTypes = ['password', 'passkey', 'recovery'] as const;
  const authActions = ['LOGIN', 'LOGOUT'] as const;
  const authRows: Prisma.user_login_logCreateManyInput[] = Array.from({ length: N }, (_, i) => {
    const status = faker.helpers.arrayElement(['ACTIVE', 'ENDED'] as const);
    return {
      id: `seed-authlog-${i}`,
      userId: pickUser()!,
      ip: faker.internet.ipv4(),
      hostInfo: faker.internet.domainName(),
      authType: pick(authTypes),
      platform: `${faker.helpers.arrayElement(['Windows', 'macOS', 'Linux', 'iOS', 'Android'])} / ${faker.helpers.arrayElement(['Chrome', 'Firefox', 'Safari', 'Edge'])}`,
      location: `${faker.location.city()}, ${faker.location.country()}`,
      status,
      actionType: pick(authActions),
      sessionEnd: status === 'ENDED' ? faker.date.recent({ days: 14, refDate: now }) : null,
      createdAt: spread(),
    };
  });
  await prisma.user_login_log.createMany({ data: authRows });

  // 5. entity_audit_log (entity tab) ────────────────────────────────────────────
  const entModels = ['beneficiary', 'address_book', 'dms', 'alert', 'user'] as const;
  const entOps = ['create', 'update', 'delete'] as const;
  const entRows: Prisma.entity_audit_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-entlog-${i}`,
    model: pick(entModels),
    entityId: faker.string.uuid(),
    operation: pick(entOps),
    userId: pickUser(),
    diffJson: {
      data: { name: faker.person.fullName(), status: faker.helpers.arrayElement(['active', 'inactive']) },
      before: { status: faker.helpers.arrayElement(['active', 'inactive', 'pending']) },
    } as InputJsonValue,
    createdAt: spread(),
  }));
  await prisma.entity_audit_log.createMany({ data: entRows });

  // 6. session (sessions tab) ───────────────────────────────────────────────────
  const sessRows: Prisma.sessionCreateManyInput[] = Array.from({ length: N }, (_, i) => {
    const usePortal = benIds.length > 0 && i % 5 === 0;
    return {
      id: `seed-sess-${i}`,
      familyId: `seed-sess-fam-${i}`,
      userId: usePortal ? null : pickUser(),
      beneficiaryId: usePortal ? pick(benIds) : null,
      kind: usePortal ? ('PORTAL' as const) : ('STAFF' as const),
      userAgent: faker.internet.userAgent(),
      ipHash: faker.string.alphanumeric(64),
      createdAt: spread(),
      lastSeenAt: faker.date.recent({ days: 2, refDate: now }),
      expiresAt: new Date(now.getTime() + 30 * 24 * 3600 * 1000),
      revokedAt: null,
      revokedReason: null,
    };
  });
  await prisma.session.createMany({ data: sessRows });

  // 7. dms_log ──────────────────────────────────────────────────────────────────
  const dmsActions = ['VIEW', 'DOWNLOAD', 'UPLOAD', 'DELETE', 'PREVIEW'] as const;
  const dmsModels = ['beneficiary', 'address_book'] as const;
  const dmsRows: Prisma.dms_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-dmslog-${i}`,
    userId: pickUser()!,
    ipAddress: faker.internet.ipv4(),
    documentId: faker.string.uuid(),
    actionType: pick(dmsActions),
    model: pick(dmsModels),
    modelId: faker.string.uuid(),
    fileName: faker.system.fileName(),
    success: faker.datatype.boolean(0.85),
    createdAt: spread(),
  }));
  await prisma.dms_log.createMany({ data: dmsRows });

  // 8. library_log (requires a real library FK) ─────────────────────────────────
  let libLogCount = 0;
  if (libIds.length === 0) {
    console.warn('  ⚠ skip library logs (no libraries to reference)');
  } else {
    const libActions = ['VIEW', 'DOWNLOAD', 'SEARCH'] as const;
    const libRows: Prisma.library_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
      id: `seed-liblog-${i}`,
      libraryId: pick(libIds),
      userId: pickUser(),
      ipAddress: faker.internet.ipv4(),
      actionType: pick(libActions),
      metadata: { query: faker.word.words(2), results: faker.number.int({ min: 0, max: 50 }) } as InputJsonValue,
      createdAt: spread(),
    }));
    await prisma.library_log.createMany({ data: libRows });
    libLogCount = libRows.length;
  }

  // 9. comms_log (create address_book contacts first) ───────────────────────────
  const CONTACTS = 10;
  const contactRows: Prisma.address_bookCreateManyInput[] = Array.from({ length: CONTACTS }, (_, i) => ({
    id: `seed-contact-${i}`,
    firstName: faker.person.firstName(),
    lastName: faker.person.lastName(),
    email: faker.internet.email(),
    createdBy: resolvedActor,
    status: true,
    emails: [] as InputJsonValue,
    phones: [] as InputJsonValue,
    tags: [] as InputJsonValue,
    updatedAt: 0,
  }));
  await prisma.address_book.createMany({ data: contactRows });
  const contactIds = contactRows.map((c) => c.id!);

  const commsActions = ['email', 'sms', 'call', 'whatsapp'] as const;
  const commsDir = ['in', 'out'] as const;
  const commsRows: Prisma.comms_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-commslog-${i}`,
    contactId: pick(contactIds),
    userId: pickUser()!,
    actionType: pick(commsActions),
    direction: pick(commsDir),
    subject: faker.lorem.sentence({ min: 3, max: 6 }),
    body: faker.lorem.paragraph(),
    createdAt: spread(),
  }));
  await prisma.comms_log.createMany({ data: commsRows });

  // 10. ai_prompt_log (ai-usage tab) ────────────────────────────────────────────
  const aiFeatures = ['assistant', 'styling', 'summary', 'extract'] as const;
  const aiSurfaces = ['web', 'mcp-runtime', 'portal'] as const;
  const aiModels = ['claude-opus-4-8', 'claude-haiku-4-5'] as const;
  const aiStatuses = ['ok', 'error', 'timeout'] as const;
  const aiRows: Prisma.ai_prompt_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-ailog-${i}`,
    userId: pickUser(),
    officeId: null,
    feature: pick(aiFeatures),
    surface: pick(aiSurfaces),
    model: pick(aiModels),
    inputTokens: faker.number.int({ min: 50, max: 8000 }),
    outputTokens: faker.number.int({ min: 20, max: 4000 }),
    durationMs: faker.number.int({ min: 100, max: 8000 }),
    status: pick(aiStatuses),
    createdAt: spread(),
  }));
  await prisma.ai_prompt_log.createMany({ data: aiRows });

  // 11. anonymizer_log ──────────────────────────────────────────────────────────
  const anonEntities = ['beneficiary', 'address_book'] as const;
  const anonStatuses = ['PENDING', 'DONE', 'FAILED'] as const;
  const anonFields = ['name', 'email', 'phone', 'address', 'dob'] as const;
  const anonRows: Prisma.anonymizer_logCreateManyInput[] = Array.from({ length: N }, (_, i) => {
    const status = pick(anonStatuses);
    return {
      id: `seed-anonlog-${i}`,
      entityType: pick(anonEntities),
      entityId: faker.string.uuid(),
      requestedBy: pickUser()!,
      fieldsRedacted: faker.helpers.arrayElements(anonFields, { min: 1, max: anonFields.length }),
      status,
      error: status === 'FAILED' ? faker.lorem.sentence() : null,
      jobId: faker.string.uuid(),
      createdAt: spread(),
      completedAt: status === 'DONE' ? faker.date.recent({ days: 7, refDate: now }) : null,
    };
  });
  await prisma.anonymizer_log.createMany({ data: anonRows });

  // 12. retention_audit_log (create retention_policy first) ─────────────────────
  const retModels = ['beneficiary', 'dms', 'audit_access_log', 'system_log'] as const;
  const policyRows: Prisma.retention_policyCreateManyInput[] = Array.from({ length: 4 }, (_, i) => ({
    id: `seed-retpol-${i}`,
    model: retModels[i]!,
    label: `${faker.commerce.productAdjective()} retention`,
    days: faker.number.int({ min: 30, max: 3650 }),
    action: 'delete',
    enabled: true,
    createdBy: resolvedActor,
    updatedAt: 0,
  }));
  await prisma.retention_policy.createMany({ data: policyRows });
  const policyIds = policyRows.map((p) => p.id!);

  const retRows: Prisma.retention_audit_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-retlog-${i}`,
    policyId: pick(policyIds),
    deletedCount: faker.number.int({ min: 0, max: 500 }),
    thresholdAt: faker.date.past({ years: 1, refDate: now }),
    ranAt: spread(),
  }));
  await prisma.retention_audit_log.createMany({ data: retRows });

  console.log('  ✓ Seeded /admin/logs example rows:');
  console.log(`      system_log:              ${sysRows.length}`);
  console.log(`      unified_application_log: ${appRows.length}`);
  console.log(`      audit_access_log:        ${auditRows.length}`);
  console.log(`      user_login_log:          ${authRows.length}`);
  console.log(`      entity_audit_log:        ${entRows.length}`);
  console.log(`      session:                 ${sessRows.length}`);
  console.log(`      dms_log:                 ${dmsRows.length}`);
  console.log(`      library_log:             ${libLogCount}`);
  console.log(`      comms_log:               ${commsRows.length} (+${contactRows.length} contacts)`);
  console.log(`      ai_prompt_log:           ${aiRows.length}`);
  console.log(`      anonymizer_log:          ${anonRows.length}`);
  console.log(`      retention_audit_log:     ${retRows.length} (+${policyRows.length} policies)`);
}
