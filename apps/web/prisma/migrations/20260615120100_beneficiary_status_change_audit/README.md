CRIT-2: status-change audit columns on `beneficiary`.

Adds three nullable columns so the existing rows continue to read fine:

- `soft_deleted_at TIMESTAMP(0)` — was missing; `soft_delete` is the existing
  boolean, but no timestamp. `setBeneficiaryStatus({ softDelete: true })` now
  stamps both atomically.
- `last_status_change_at TIMESTAMP(0)` — when the status last changed.
- `last_status_change_reason VARCHAR(500)` — free-text reason (capped to
  prevent abuse). NULL means "no reason recorded" for legacy rows.

These columns are populated exclusively by `setBeneficiaryStatus`
(`apps/web/src/server/services/beneficiary-status.service.ts`) — every
existing direct `prisma.beneficiary.update({ status })` caller in the
codebase is a candidate for migration to the new service so the audit trail
stays consistent. See the per-CR follow-up for the caller inventory.
