// Form-definition cache helpers (GA10 TASK 2 — Agent D).
//
// Uses `fake-indexeddb` to give Dexie a real-shaped IndexedDB in Node. The
// shared singleton in `offline-db.ts` is reset between tests via
// `vi.resetModules()` so each spec gets a fresh database.

import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FormDefinitionRecord } from './offline-db';

async function loadHelpers(): Promise<typeof import('./offline-db')> {
  vi.resetModules();
  return import('./offline-db');
}

function makeRecord(formId: string, version = 1): FormDefinitionRecord {
  return {
    formId,
    // Structural cast: the real `SerializedFormDefinition` lives in
    // `@ga10/shared`. For unit tests, only the persisted shape matters.
    definition: {
      formId,
      version,
      schema: { fields: [{ id: 'a', type: 'text' }] },
      // AI: any allowed because the shared type may include more fields we don't model here
    } as unknown as FormDefinitionRecord['definition'],
    cachedAt: Date.now(),
  };
}

beforeEach(() => {
  const req = indexedDB.deleteDatabase('ga10-offline');
  return new Promise<void>((resolve, reject) => {
    req.onsuccess = (): void => resolve();
    req.onerror = (): void => reject(req.error);
    req.onblocked = (): void => resolve();
  });
});

describe('form definitions cache', () => {
  it('returns undefined when cache is empty', async () => {
    const { getCachedFormDefinition, getAllCachedFormDefinitions } = await loadHelpers();
    expect(await getCachedFormDefinition('missing')).toBeUndefined();
    expect(await getAllCachedFormDefinitions()).toEqual([]);
  });

  it('bulk-puts records and retrieves them by id', async () => {
    const { putFormDefinitions, getCachedFormDefinition } = await loadHelpers();
    await putFormDefinitions([makeRecord('f1', 1), makeRecord('f2', 2)]);

    const a = await getCachedFormDefinition('f1');
    const b = await getCachedFormDefinition('f2');
    expect(a?.formId).toBe('f1');
    expect(b?.formId).toBe('f2');
  });

  it('getAllCachedFormDefinitions returns every inserted record', async () => {
    const { putFormDefinitions, getAllCachedFormDefinitions } = await loadHelpers();
    await putFormDefinitions([makeRecord('f1'), makeRecord('f2'), makeRecord('f3')]);

    const all = await getAllCachedFormDefinitions();
    expect(all.map((r) => r.formId).sort()).toEqual(['f1', 'f2', 'f3']);
  });

  it('clearFormDefinitionsCache empties the table', async () => {
    const { putFormDefinitions, getAllCachedFormDefinitions, clearFormDefinitionsCache } = await loadHelpers();
    await putFormDefinitions([makeRecord('f1'), makeRecord('f2')]);
    expect((await getAllCachedFormDefinitions()).length).toBe(2);

    await clearFormDefinitionsCache();
    expect(await getAllCachedFormDefinitions()).toEqual([]);
  });
});
