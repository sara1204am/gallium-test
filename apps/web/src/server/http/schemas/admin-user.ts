import { z } from 'zod';
import { passwordSchema } from '@ga10/shared';
import { createListQuerySchema } from './list-query';

// ── Feature 1: direct user creation ──────────────────────────────────────────
// Admin creates a user in one step (no invite email). Password set at creation;
// firstLoginCompletedAt stays null → triggers welcome wizard (T1-A2).
export const directUserCreateSchema = z
  .object({
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    email: z.string().email().max(254),
    password: passwordSchema,
    roleIds: z.array(z.string().uuid()).max(20).default([]),
    officeIds: z.array(z.string().uuid()).max(50).default([]),
  })
  .strict();
export type DirectUserCreateInput = z.infer<typeof directUserCreateSchema>;

// ── Feature 2: per-user custom permissions ────────────────────────────────────
// Stored as Casbin rows: ptype='p' (grant) or ptype='p_deny' (deny).
// effect='none' removes any existing row for that resource+action pair.
export const permissionEntrySchema = z.object({
  resource: z.string().min(1).max(200),
  action: z.enum(['read', 'write', 'delete', 'admin', '*']),
  effect: z.enum(['grant', 'deny', 'none']),
});
export type PermissionEntry = z.infer<typeof permissionEntrySchema>;

export const userPermissionsUpdateSchema = z
  .object({
    permissions: z.array(permissionEntrySchema).max(200),
  })
  .strict();
export type UserPermissionsUpdateInput = z.infer<typeof userPermissionsUpdateSchema>;

export const userListQuerySchema = createListQuerySchema({
  filters: {
    status: z.enum(['active', 'inactive']).optional(),
  },
});
export type UserListQuery = z.infer<typeof userListQuerySchema>;

export const userUpdateSchema = z
  .object({
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    email: z.string().email().max(100).optional(),
    status: z.enum(['active', 'inactive']).optional(),
  })
  .strict();

export const inviteSchema = z
  .object({
    email: z.string().email().max(254),
    roleId: z.string().uuid().optional(),
    officeId: z.string().uuid().optional(),
  })
  .strict();

export const addRoleSchema = z
  .object({
    roleId: z.string().uuid(),
  })
  .strict();

export const addOfficeSchema = z
  .object({
    officeId: z.string().uuid(),
  })
  .strict();

export const acceptInviteSchema = z
  .object({
    token: z.string().min(1).max(200),
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    password: passwordSchema,
  })
  .strict();

export const bulkAdminUserSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('deactivate'), ids: z.array(z.string().uuid()).min(1).max(200) }),
  z.object({ type: z.literal('activate'),   ids: z.array(z.string().uuid()).min(1).max(200) }),
]);
export type BulkAdminUserInput = z.infer<typeof bulkAdminUserSchema>;
