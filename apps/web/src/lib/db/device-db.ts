// Device + local-data helpers for the Sync v2 engine (F1, SYN-004).
//
// The SharedWorker reads `getDeviceMeta()` once at boot to stamp every op +
// push request with a stable `deviceId`. `wipeAll()` clears all offline state
// (used on force-logout / account switch). The `tabRegistry`/`isPrimary`
// fields are vestigial under the SharedWorker engine and only consulted by the
// dedicated-Worker fallback (02-ARCHITECTURE §1.1).
import type { DeviceMeta } from '@/lib/db/offline-db';
import { getOfflineDb } from '@/lib/db/offline-db';

const DEVICE_ID_KEY = 'ga10_device_id';
const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? '0.0.0';

function readPersistedDeviceId(): string {
  try {
    const existing = globalThis.localStorage?.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
  } catch {
    // localStorage may be unavailable in worker/test contexts.
  }
  const generated = crypto.randomUUID();
  try {
    globalThis.localStorage?.setItem(DEVICE_ID_KEY, generated);
  } catch {
    // best-effort persistence.
  }
  return generated;
}

/**
 * Resolve (and lazily seed) this device's metadata. Idempotent: the row is
 * created on first call and its `lastSeenAt` is refreshed on every call.
 */
export async function getDeviceMeta(): Promise<DeviceMeta> {
  const db = getOfflineDb();
  const now = Date.now();
  const existing = (await db.deviceMeta.toCollection().first()) ?? null;
  if (existing) {
    await db.deviceMeta.update(existing.deviceId, { lastSeenAt: now });
    return { ...existing, lastSeenAt: now };
  }
  const meta: DeviceMeta = {
    deviceId: readPersistedDeviceId(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
    appVersion: APP_VERSION,
    createdAt: now,
    lastSeenAt: now,
    isPrimary: true,
  };
  await db.deviceMeta.put(meta);
  return meta;
}

/**
 * Wipe all offline data (outbox, snapshots, conflicts, caches). Called on
 * force-logout / account switch so a new session never inherits stale rows.
 * Device + tab registry rows are preserved so the deviceId stays stable.
 */
export async function wipeAll(): Promise<void> {
  const db = getOfflineDb();
  await db.transaction(
    'rw',
    [
      db.syncOp,
      db.syncOpDone,
      db.syncOpDead,
      db.syncSnapshot,
      db.syncCursor,
      db.syncConflict,
      db.syncAuditCache,
      db.uploadOp,
      db.uploadOpDead,
      db.formDraft,
      db.formDefinitions,
      db.libraryOffline,
      db.profileConfigs,
    ],
    async () => {
      await Promise.all([
        db.syncOp.clear(),
        db.syncOpDone.clear(),
        db.syncOpDead.clear(),
        db.syncSnapshot.clear(),
        db.syncCursor.clear(),
        db.syncConflict.clear(),
        db.syncAuditCache.clear(),
        db.uploadOp.clear(),
        db.uploadOpDead.clear(),
        db.formDraft.clear(),
        db.formDefinitions.clear(),
        db.libraryOffline.clear(),
        db.profileConfigs.clear(),
      ]);
    },
  );
}
