// Shared constants and helpers used by every domain seed file. Keeps the
// orchestrator (`seed.ts`) and the domain files in lockstep on identity
// values + role ids without going through a circular import.

import { type Prisma, PrismaClient } from '@prisma/client';
import type { InputJsonValue } from '@prisma/client/runtime/library';

export const ADMIN_USER_ID = 'seed-user-admin-0000000000000000';
export const HQ_OFFICE_ID = 'seed-office-hq-00000000000000000';
export const DMS_DEF_GENERAL_ID = 'seed-dmsdef-general-0000000000000';
export const ADMIN_ROLE_ID = 'seed-role-admin-0000000000000000';
export const VIEWER_ROLE_ID = 'seed-role-viewer-000000000000000';

// Canonical user ids from seed-users-roles.ts (`userId(role)` shape).
export const UR = {
  superAdmin: 'seed-ur-super_admin',
  admin: 'seed-ur-admin',
  editor: 'seed-ur-editor',
  viewer: 'seed-ur-viewer',
  beneficiary: 'seed-ur-beneficiary',
  auditor: 'seed-ur-auditor',
  developer: 'seed-ur-developer',
} as const;

// Re-export commonly used Prisma types so each domain file has a single import.
export { PrismaClient, type Prisma, type InputJsonValue };
