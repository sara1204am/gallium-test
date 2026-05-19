---
paths:
  - "apps/web/src/lib/data/**/*.ts"
  - "apps/web/src/lib/db/**/*.ts"
  - "apps/web/src/lib/sync/**/*.ts"
---

# Data Layer Rules (Client)

- `DataRepository` is the SINGLE repository for all CRUD entities.
- Use `dataRepository.getMany('beneficiary', filter)` not `fetch('/api/beneficiary')`.
- Every data method dispatches online/offline internally.
- Online → `OnlineSource` (TanStack Query under the hood).
- Offline → `OfflineSource` (Dexie).
- Cache: use `CacheService` with TTL (default 30s for entities, configurable for catalogs).

## Adding a New Entity

1. Add table to Dexie schema (`src/lib/db/schema.ts`).
2. Define types in `packages/shared/src/types/<name>.ts`. Define Zod schema if form validation needed.
3. Use `DataRepository`. NO new repository class.
4. Add sync registration in `src/lib/sync/sync-registry.ts` if entity needs offline CRUD.
5. Add Prisma model + migration on the server side (skill: `add-prisma-migration`).
6. Add Route Handler endpoints (skill: `add-api-endpoint`).

## DataRepository API

```typescript
dataRepository.getById('beneficiary', id);
dataRepository.getMany('beneficiary', { filter: { officeId: '123' } });
dataRepository.getPaginated('beneficiary', { page: 1, take: 20 });
dataRepository.create('beneficiary', { firstName: 'Juan' });
dataRepository.update('beneficiary', id, { lastName: 'Pérez' });
dataRepository.delete('beneficiary', id);
```

## Offline Queue

- All writes while offline go to `sync_queue` (Dexie).
- On reconnect, `syncEngine.flush()` drains in order.
- Failed ops retry with exponential backoff up to 5 times.

## NEVER

- Never call `fetch()` directly from a component for entity data.
- Never bypass `DataRepository` to access Dexie directly.
- Never write a sibling repository (e.g. `BeneficiaryRepository`). Subclass `DataRepository` only if there's an edge case.
