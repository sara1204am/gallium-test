# users — Admin user form bodies

Chrome-agnostic form bodies for the `admin/users` module. Each renders only fields + a submit row (no page header, no dialog chrome), so the same component backs both the `@modal` interceptor and the full-page fallback.

## Files

- `InviteUserForm.tsx` — invite-by-email form. RHF + Zod (`inviteSchema`). Calls `sendInvitation` / `listRoles` from `@/lib/api/admin-user`; maps `ApiError` codes (`email_already_registered`, `role_not_found`) to translated messages.
- `UserEditForm.tsx` — edit an existing user's identity (first/last name, email). Loads via `getAdminUser(id)`, saves via `updateAdminUser`.
- `*.test.tsx` — co-located unit tests for each form.

## Consumers

`app/(dashboard)/admin/users/invite/page.tsx`, `.../@modal/(.)admin/users/invite/page.tsx`, and `.../@modal/(.)admin/users/[id]/page.tsx`.

## Notes

- Both expose `onDone` (success) and `onDirtyChange` so the host modal can wire its dirty-guard.
- i18n namespace: `admin.users` (next-intl).
- Styling is inline `React.CSSProperties` (the `S` const), not PrimeReact.
