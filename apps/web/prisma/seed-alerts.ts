// Alerts demo data: 4 templates, 8 staff users, 4 recipient roles, role/office
// memberships, 100 random alerts with recipients and read receipts. Drives
// /admin/alerts. Idempotent: re-runs wipe seed-alert-* before re-inserting.

import { faker } from '@faker-js/faker';
import bcrypt from 'bcryptjs';
import { ADMIN_ROLE_ID, ADMIN_USER_ID, HQ_OFFICE_ID, VIEWER_ROLE_ID, type Prisma, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

const pad = (s: string) => s.padEnd(50, '0').slice(0, 50);

const ALERT_TEMPLATES: Array<{ id: string; name: string; title: string; content: string; type: number; priority: number }> = [
  { id: pad('seed-alert-tpl-maint'), name: 'Maintenance Notice', title: 'Scheduled Maintenance', type: 3, priority: 2,
    content: 'The system will undergo scheduled maintenance on [DATE] from [START] to [END].\n\nPlease save your work and log out before the maintenance window begins. Services will be unavailable during this period.' },
  { id: pad('seed-alert-tpl-deadline'), name: 'Deadline Reminder', title: 'Upcoming Deadline', type: 2, priority: 2,
    content: 'This is a reminder that the deadline for [TASK] is approaching on [DATE].\n\nPlease ensure all required materials are submitted before the cut-off. Contact your office manager with any questions.' },
  { id: pad('seed-alert-tpl-urgent'), name: 'Urgent Action Required', title: 'Urgent: Action Required', type: 4, priority: 3,
    content: 'Immediate action is required regarding [ISSUE].\n\nPlease review and respond within [TIMEFRAME]. Failure to act may result in service interruption.' },
  { id: pad('seed-alert-tpl-policy'), name: 'Policy Update', title: 'Policy Update', type: 1, priority: 1,
    content: 'Please be advised of the following policy change effective [DATE]: [DETAILS].\n\nReview the updated policy document in the Library for full details.' },
];

// Staff roster (admin already seeded). Keys = short handles used by the alerts below.
const ALERT_USERS: Array<{ key: string; id: string; firstName: string; lastName: string; email: string }> = [
  { key: 'sofia',  id: pad('seed-alert-user-sofia'),  firstName: 'Sofia',  lastName: 'Marchetti', email: 's.marchetti@gallium.io' },
  { key: 'james',  id: pad('seed-alert-user-james'),  firstName: 'James',  lastName: 'Okafor',    email: 'j.okafor@gallium.io' },
  { key: 'lena',   id: pad('seed-alert-user-lena'),   firstName: 'Lena',   lastName: 'Hoffmann',  email: 'l.hoffmann@gallium.io' },
  { key: 'marcus', id: pad('seed-alert-user-marcus'), firstName: 'Marcus', lastName: 'Reyes',     email: 'm.reyes@gallium.io' },
  { key: 'priya',  id: pad('seed-alert-user-priya'),  firstName: 'Priya',  lastName: 'Nair',      email: 'p.nair@gallium.io' },
  { key: 'tomas',  id: pad('seed-alert-user-tomas'),  firstName: 'Tomas',  lastName: 'Bauer',     email: 't.bauer@gallium.io' },
  { key: 'aisha',  id: pad('seed-alert-user-aisha'),  firstName: 'Aisha',  lastName: 'Khan',      email: 'a.khan@gallium.io' },
  { key: 'carmen', id: pad('seed-alert-user-carmen'), firstName: 'Carmen', lastName: 'Delgado',   email: 'c.delgado@gallium.io' },
];

const ALERT_ROLES: Array<{ key: string; id: string; name: string }> = [
  { key: 'managers',  id: pad('seed-alert-role-managers'),  name: 'Office Managers' },
  { key: 'auditors',  id: pad('seed-alert-role-auditors'),  name: 'Auditors' },
  { key: 'operators', id: pad('seed-alert-role-operators'), name: 'Operators' },
  { key: 'support',   id: pad('seed-alert-role-support'),   name: 'Support Desk' },
];

export async function seedAlerts(): Promise<void> {
  // 1. Templates.
  for (const t of ALERT_TEMPLATES) {
    await prisma.alert_template.upsert({
      where: { id: t.id },
      update: { name: t.name, title: t.title, content: t.content, type: t.type, priority: t.priority },
      create: { id: t.id, name: t.name, title: t.title, content: t.content, type: t.type, priority: t.priority },
    });
  }

  // 2. Staff users (idempotent; shared password hash — demo only).
  const demoHash = await bcrypt.hash('Demo123!Demo', 12);
  for (const u of ALERT_USERS) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: { firstName: u.firstName, lastName: u.lastName, status: 'active', updatedAt: Date.now() },
      create: {
        id: u.id, email: u.email, username: u.email.split('@')[0] ?? u.key, password: demoHash,
        firstName: u.firstName, lastName: u.lastName, emailVerified: true, status: 'active', updatedAt: Date.now(),
      },
    });
  }

  // 3. Recipient roles.
  for (const r of ALERT_ROLES) {
    await prisma.role.upsert({
      where: { id: r.id },
      update: { name: r.name, status: true, updatedAt: Date.now() },
      create: { id: r.id, name: r.name, status: true, updatedAt: Date.now() },
    });
  }

  // 4. Memberships: spread staff across roles + offices so role/office fan-out resolves.
  const NORTH = 'seed-office-north-00000000000000';
  const SOUTH = 'seed-office-south-00000000000000';
  const roleByKey = Object.fromEntries(ALERT_ROLES.map((r) => [r.key, r.id]));
  const membership: Array<{ user: string; role: string; office: string }> = [
    { user: ALERT_USERS[0]!.id, role: roleByKey.managers!,  office: HQ_OFFICE_ID },
    { user: ALERT_USERS[1]!.id, role: roleByKey.operators!, office: SOUTH },
    { user: ALERT_USERS[2]!.id, role: roleByKey.managers!,  office: NORTH },
    { user: ALERT_USERS[3]!.id, role: roleByKey.operators!, office: SOUTH },
    { user: ALERT_USERS[4]!.id, role: roleByKey.auditors!,  office: HQ_OFFICE_ID },
    { user: ALERT_USERS[5]!.id, role: roleByKey.support!,   office: NORTH },
    { user: ALERT_USERS[6]!.id, role: roleByKey.support!,   office: SOUTH },
    { user: ALERT_USERS[7]!.id, role: roleByKey.auditors!,  office: HQ_OFFICE_ID },
  ];
  for (let i = 0; i < membership.length; i++) {
    const m = membership[i]!;
    await prisma.role_mapping.upsert({
      where: { id: pad(`seed-alert-rm-${i}`) },
      update: { roleId: m.role, userId: m.user, status: true, updatedAt: Date.now() },
      create: { id: pad(`seed-alert-rm-${i}`), roleId: m.role, userId: m.user, status: true, updatedAt: Date.now() },
    });
    await prisma.user_office.upsert({
      where: { id: pad(`seed-alert-uo-${i}`) },
      update: { officeId: m.office, userId: m.user, status: true, updatedAt: Date.now() },
      create: { id: pad(`seed-alert-uo-${i}`), officeId: m.office, userId: m.user, status: true, updatedAt: Date.now() },
    });
  }

  // 5. Alerts — 100 random alerts via faker. Stable ids (seed-alert-NNN) so a
  //    re-run replaces the same set; content / recipients / receipts are random.
  await prisma.alert.deleteMany({ where: { id: { startsWith: 'seed-alert-' } } });

  const userPool = [ADMIN_USER_ID, ...ALERT_USERS.map((u) => u.id)];
  const rolePool = [...ALERT_ROLES.map((r) => r.id), ADMIN_ROLE_ID, VIEWER_ROLE_ID];
  const officeRows = await prisma.office.findMany({ where: { softDelete: false }, select: { id: true }, take: 30 });
  const officePool = officeRows.length ? officeRows.map((o) => o.id) : [HQ_OFFICE_ID, NORTH, SOUTH];

  const COUNT = 100;
  const alertRows: Prisma.alertCreateManyInput[] = [];
  const recipientRows: Prisma.alert_recipientCreateManyInput[] = [];
  const alertUserRows: Prisma.alert_userCreateManyInput[] = [];

  for (let i = 0; i < COUNT; i++) {
    const id = pad(`seed-alert-${String(i + 1).padStart(3, '0')}`);
    const state = faker.helpers.weightedArrayElement([
      { weight: 6, value: 'sent' as const },
      { weight: 2, value: 'scheduled' as const },
      { weight: 2, value: 'draft' as const },
    ]);
    const createdAt = faker.date.recent({ days: 30 });

    alertRows.push({
      id,
      title: faker.lorem.sentence({ min: 4, max: 9 }).slice(0, 100),
      content: faker.lorem.paragraphs({ min: 1, max: 3 }, '\n\n').slice(0, 9000),
      type: faker.helpers.arrayElement([1, 2, 3, 4]),
      priority: faker.helpers.arrayElement([1, 2, 3]),
      sent: state === 'sent',
      scheduledAt: state === 'scheduled' ? faker.date.soon({ days: 14 }) : null,
      createdAt,
      userId: faker.helpers.arrayElement(userPool),
      softDelete: false,
    });

    // Recipients: ~20% broadcast, else 1-3 specific (role/office/user, deduped).
    if (faker.datatype.boolean(0.2)) {
      recipientRows.push({ alertId: id, recipientType: 'all', recipientId: null });
    } else {
      const seen = new Set<string>();
      const n = faker.number.int({ min: 1, max: 3 });
      for (let k = 0; k < n; k++) {
        const kind = faker.helpers.arrayElement(['role', 'office', 'user'] as const);
        const recipientId =
          kind === 'role'
            ? faker.helpers.arrayElement(rolePool)
            : kind === 'office'
              ? faker.helpers.arrayElement(officePool)
              : faker.helpers.arrayElement(userPool);
        const key = `${kind}:${recipientId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        recipientRows.push({ alertId: id, recipientType: kind, recipientId });
      }
    }

    // Read receipts only for sent alerts: a random subset of the user pool.
    if (state === 'sent') {
      for (const uid of faker.helpers.arrayElements(userPool, { min: 0, max: userPool.length })) {
        alertUserRows.push({
          alertId: id,
          userId: uid,
          readAt: faker.datatype.boolean(0.6) ? faker.date.between({ from: createdAt, to: new Date() }) : null,
        });
      }
    }
  }

  await prisma.alert.createMany({ data: alertRows });
  if (recipientRows.length) await prisma.alert_recipient.createMany({ data: recipientRows, skipDuplicates: true });
  if (alertUserRows.length) await prisma.alert_user.createMany({ data: alertUserRows, skipDuplicates: true });

  console.log(`  ✓ Seeded ${ALERT_TEMPLATES.length} alert templates, ${ALERT_USERS.length} staff, ${COUNT} random alerts`);
}
