# address-book — Contact form + modal shell

The create/edit contact form and the modal shell that hosts it for the `address-book` route.

## Files

- `ContactForm.tsx` — 5-step contact form (basic data, contact, tags, notes, preferences) with a live completeness bar (`computeCompleteness` from `@/lib/contact-completeness`) and a GDPR consent block. Uses raw `useState` (not RHF) with hand-rolled dirty tracking. Saves via `createContact` / `updateContact` (`@/lib/api/address-book`); on success calls `onSave` or routes to `/address-book/[id]`.
- `ContactFormModal.tsx` — modal shell (wraps `@/components/ui/AppDialog`) that hosts the form body via a render-prop, mirroring `<RouteModal>`'s discard-changes guard (PrimeReact `ConfirmDialog` when dirty).
- `ContactFormModal.test.tsx` — co-located unit test.

## Consumers

`address-book/new/page.tsx`, `address-book/[id]/edit/page.tsx`, the `@modal` interceptors for both, `address-book-client.tsx`, and `settings/profile` (reuses `ContactForm`).

## Notes

- i18n namespaces: `contactForm` (form), root namespace `modal.discard.*` (shell).
- `ContactForm` exposes `onDirtyChange` so the shell can wire the guard.
