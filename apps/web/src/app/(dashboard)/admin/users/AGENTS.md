# Admin users module (`/admin/users`)

Manage **back-office (admin) users** — the staff accounts, distinct from beneficiary `person_account` portal logins. List/search/filter + inline edit via DataBrowser, bulk activate/deactivate, invite a new user, and a per-user detail page with Profile / Roles / Offices tabs.

## Structure

```
users/
├── page.tsx                     # RSC shell: header + "Invite user" link + <AdminUserListClient/>
├── admin-user-list-client.tsx   # 'use client' — <DataBrowser moduleId="admin-users">: fetch via listAdminUsers,
│                                 #   inline edit (email/status) via updateAdminUser, row actions (edit/deactivate),
│                                 #   bulk actions (activate/deactivate via /api/admin/users/bulk). table view only.
├── _browser-schema.tsx          # ADMIN_USER_COLUMNS for DataBrowser (name/email/username/roles/offices/status/joined).
├── [id]/page.tsx                # detail (client): tabs Profile / Roles / Offices (add/remove role + office).
└── invite/page.tsx              # full-page fallback for the invite form (FormPageShell + <InviteUserForm/>).
```

## Modal pattern — intercepting routes (NOT inline AppDialog here)

- The invite + detail screens open as **route modals** via the intercepting-route slot at
  `src/app/(dashboard)/@modal/(.)admin/users/invite/page.tsx` and `.../[id]/page.tsx`.
- Those slot pages render `RouteModal` (`src/components/modal/RouteModal.tsx`), which **does** use `AppDialog` (`@/components/ui/AppDialog`) + a PrimeReact `ConfirmDialog` for the dirty-discard guard.
- `users/invite/page.tsx` and `users/[id]/page.tsx` in this dir are the **full-page fallbacks** (deep-link / hard-refresh / no-JS); the modal slot is the normal in-app path. Edit `InviteUserForm` (`src/components/users/InviteUserForm.tsx`) once — both paths reuse it.

## Backend

- Client API wrapper: `src/lib/api/admin-user.ts` (`listAdminUsers`/`getAdminUser`/`updateAdminUser`/`deactivateAdminUser`/`addUserRole`/`removeUserRole`/`addUserOffice`/`removeUserOffice`/`listRoles`, types `AdminUserRow`/`RoleRow`).
- Routes (`src/app/api/admin/users/`): `GET`/`POST` (list / direct create), `[id]` (get/update/deactivate), `[id]/roles`(+`[roleId]`), `[id]/offices`(+`[officeId]`), `[id]/permissions`, `bulk`, `invite`.
- Services: `src/server/services/admin-user.service.ts` (`listUsersService`/`createUserDirectService`/…) + `src/server/services/invite.service.ts` (`sendInvitationService`). Repo `src/server/repositories/admin-user.repository.ts`. Zod `src/server/http/schemas/admin-user.ts`.
- Prisma: `user` with `role`/`office` join models. Self-deactivation is blocked (`cannot_deactivate_self`). Mutations send CSRF (`ga10_csrf`); list GET is `csrf:false`.

## Conventions

- **i18n:** `useTranslations('adminPages')`, keys under `users.*` (`actions.*`/`detail.tabs.*`/`detail.profile.*`/`detail.roles.*`/`detail.offices.*`/`detail.errors.*`/`invite.*`).
- DataBrowser `_browser-schema.tsx` column headers are currently hardcoded English strings (not yet `useTranslations`) — a known gap.
