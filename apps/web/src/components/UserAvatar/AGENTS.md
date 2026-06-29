# UserAvatar — avatar display

Single component `index.tsx` exporting `UserAvatar({ user, size? })`. Renders the user's
`profileImage` as a round image, or falls back to initials (first+last, else first letter
of first name, else email) on a primary-colored circle. `size` is `'sm' | 'md' | 'lg'`
(default `'sm'`). `user` is a `Pick<AuthUser, …>` (`firstName`, `email`, `profileImage`,
optional `lastName`).

Consumed by the AppShell chrome (`components/AppShell/Panel.tsx` footer,
`Rail.tsx`, `ProfileMenu.tsx`) and
`app/(dashboard)/settings/profile/_components/ProfilePhotoCard.tsx`.

Trivial presentational primitive — no state, no data fetching.

## Critical files

- `index.tsx` — the whole component (`SIZE_MAP` + `initialsFor` helper).
