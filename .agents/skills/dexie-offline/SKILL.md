---
name: dexie-offline
description: Dexie 4 + idb-keyval + OPFS for offline-first in apps/web. Use when designing a local IndexedDB schema, syncing with the server on reconnect, persisting large files via the Origin Private File System, or wiring Dexie liveQuery into React 19. Covers conflict resolution and the serwist background sync queue.
license: MIT
metadata:
  author: dexie
  version: "4.0"
---

# Dexie 4 + OPFS (offline-first)

The PWA shell caches routes; **Dexie** caches domain data so the user can browse and even draft mutations while offline. **OPFS** is used for large file blobs.

## When to Use

- Cache a list/detail for offline browsing.
- Queue mutations while offline; replay on reconnect.
- Store large files (PDFs, images) locally.
- Subscribe a React component to live data changes.

## Schema (in `apps/web/src/lib/db.ts`)

```ts
import Dexie, { type Table } from 'dexie'

export interface BeneficiaryRow { id: string; name: string; updatedAt: number }
export interface PendingMutation { id: string; endpoint: string; body: unknown; createdAt: number }

export class Ga10Db extends Dexie {
  beneficiaries!: Table<BeneficiaryRow, string>
  pendingMutations!: Table<PendingMutation, string>
  blobs!: Table<{ key: string; file: Blob }, string>

  constructor() {
    super('ga10')
    this.version(1).stores({
      beneficiaries: 'id, updatedAt',
      pendingMutations: 'id, createdAt',
      blobs: 'key',
    })
  }
}

export const db = new Ga10Db()
```

Always **bump `.version(N)`** with a `.stores({...})` call when changing schema — never delete the prior `.version()` line.

## Query

```ts
const pending = await db.pendingMutations
  .where('createdAt')
  .below(Date.now() - 7 * 24 * 60 * 60 * 1000)
  .toArray()
```

For large collections, use `.reverse().offset().limit()` instead of `.toArray()`.

## Live Query in React 19

```tsx
'use client'
import { useLiveQuery } from 'dexie-react-hooks'

export function PendingList() {
  const items = useLiveQuery(() => db.pendingMutations.toArray(), [])
  if (!items) return <Skeleton />
  return <List items={items} />
}
```

Returns `undefined` while loading. Treat that as loading state, not empty.

## OPFS for Blobs

```ts
// apps/web/src/lib/opfs.ts
export async function saveBlob(key: string, blob: Blob) {
  const root = await navigator.storage.getDirectory()
  const dir = await root.getDirectoryHandle('ga10', { create: true })
  const file = await dir.getFileHandle(key, { create: true })
  const writable = await file.createWritable()
  await blob.stream().pipeTo(writable)
}

export async function readBlob(key: string): Promise<Blob | null> {
  try {
    const root = await navigator.storage.getDirectory()
    const dir = await root.getDirectoryHandle('ga10')
    const file = await dir.getFileHandle(key)
    return await file.getFile()
  } catch {
    return null
  }
}
```

OPFS is **faster than IndexedDB for large blobs** and supports streaming.

## Pending Mutations + Replay

```ts
// On every mutation while online
export async function enqueue(endpoint: string, body: unknown) {
  if (navigator.onLine) return fetch(endpoint, { method: 'POST', body: JSON.stringify(body) })
  return db.pendingMutations.add({ id: crypto.randomUUID(), endpoint, body, createdAt: Date.now() })
}

// Background Sync (registered in serwist)
self.addEventListener('sync', (event: any) => {
  if (event.tag === 'replay-mutations') {
    event.waitUntil(replayPending())
  }
})

async function replayPending() {
  const items = await db.pendingMutations.orderBy('createdAt').toArray()
  for (const m of items) {
    const res = await fetch(m.endpoint, { method: 'POST', body: JSON.stringify(m.body) })
    if (res.ok) await db.pendingMutations.delete(m.id)
    else break // try again on next sync
  }
}
```

## Conflict Resolution

The project uses **last-writer-wins** for most entities. For documents/forms use **vector clocks** (see `apps/web/src/lib/sync/`).

## Anti-Patterns

1. **Storing a Date object** — IndexedDB keys are indexed; store epoch ms (`updatedAt: number`).
2. **Skipping schema versioning** — `db.version(1).stores({...})` then `db.version(2).stores({...})` with **both** lines.
3. **Calling `db.close()` mid-render** — only on logout.
4. **Mixing OPFS and IndexedDB for the same blob** — pick one per resource.
5. **`useLiveQuery` with no deps** — pass a stable empty array `[]` to avoid re-subscriptions.

## Reference

- https://dexie.org/docs/Tutorial/Getting-started
- https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
- Project: `apps/web/src/lib/db.ts`, `apps/web/src/lib/opfs.ts`
