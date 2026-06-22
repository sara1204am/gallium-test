// Shared data model + helpers for the AI environment startup script.
// This module is the contract every other ai-start module builds against.
// Keep it dependency-free (Node stdlib only) so it stays portable.

import { createHash } from 'node:crypto';

/**
 * A discovered AI component (skill / agent / sub-agent / future types).
 * @typedef {Object} Component
 * @property {string} id           Unique within its type (e.g. "add-api-endpoint", "agent.prisma").
 * @property {string} type         Component type: "skill" | "agent" | "sub-agent" | custom.
 * @property {string} source       Repo-relative path the component was read from.
 * @property {string} description  One-line human description (may be "" if unknown).
 * @property {string} raw          Canonical string hashed to detect changes between runs.
 */

/**
 * Result of "starting" (validating) a single component. i18n-free on purpose:
 * `reasonCode` (+ optional params) is translated by the caller.
 * @typedef {Object} Validation
 * @property {'ok'|'error'} status
 * @property {string} [reasonCode]   e.g. "skill.no-description" (omitted when ok).
 * @property {Record<string,string>} [reasonParams]
 */

/**
 * Persisted idempotency state (`.ai-start-state.json`).
 * @typedef {Object} State
 * @property {string|null} lastRun   ISO timestamp of the previous run.
 * @property {string|null} os        OS label from the previous run.
 * @property {Record<string, {status: string, hash: string}>} components  keyed by componentKey().
 */

/** Stable key for a component across runs. */
export function componentKey(component) {
  return `${component.type}:${component.id}`;
}

/** Deterministic content hash used to detect edits between runs. */
export function hashRaw(raw) {
  return createHash('sha256')
    .update(String(raw ?? ''))
    .digest('hex')
    .slice(0, 16);
}

/**
 * Compare freshly discovered components against the previous state.
 * Pure: no I/O. `isActive` means "already started and unchanged → skip unless forced".
 * @param {Component[]} components
 * @param {State} prevState
 * @returns {Array<{component: Component, hash: string, isNew: boolean, isChanged: boolean, isActive: boolean}>}
 */
export function diffComponents(components, prevState) {
  const prev = (prevState && prevState.components) || {};
  return components.map((component) => {
    const hash = hashRaw(component.raw);
    const record = prev[componentKey(component)];
    const isNew = !record;
    const isChanged = !!record && record.hash !== hash;
    const isActive = !!record && record.status === 'ok' && record.hash === hash;
    return { component, hash, isNew, isChanged, isActive };
  });
}
