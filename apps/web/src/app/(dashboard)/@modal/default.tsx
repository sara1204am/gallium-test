// Default render for the `@modal` parallel-route slot.
//
// Returns `null` so the slot is empty when no modal route is active. Required
// by Next.js to avoid a 404 in the slot on hard navigation / refresh.

export default function ModalDefault(): null {
  return null;
}
