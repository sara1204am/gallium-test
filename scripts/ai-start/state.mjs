// Idempotency state (RF-04). Persists which components were started, plus a
// content hash so edits invalidate the "already active" status. Node stdlib only.

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const EMPTY_STATE = () => ({ lastRun: null, os: null, components: {} });

/**
 * Load the persisted state. Returns an empty skeleton when the file is missing
 * or corrupt — never throws.
 * @returns {Promise<{lastRun:string|null, os:string|null, components:Record<string,{status:string,hash:string}>}>}
 */
export async function loadState(rootDir, stateFile) {
  try {
    const parsed = JSON.parse(await readFile(resolve(rootDir, stateFile), 'utf8'));
    return {
      lastRun: parsed.lastRun ?? null,
      os: parsed.os ?? null,
      components:
        parsed.components && typeof parsed.components === 'object' ? parsed.components : {},
    };
  } catch {
    return EMPTY_STATE();
  }
}

/** Persist the state as pretty JSON with a trailing newline. */
export async function saveState(rootDir, stateFile, state) {
  await writeFile(resolve(rootDir, stateFile), JSON.stringify(state, null, 2) + '\n', 'utf8');
}
