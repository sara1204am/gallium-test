'use client';

/**
 * localize-labels — client-side i18n helper for fixed-enum chart labels.
 *
 * The analytics service returns English labels for fixed enum dimensions.
 * The server can't know the user's locale, so we translate them here on the
 * client for the Insights report pages.
 *
 * WHAT IS IN SCOPE:
 *   - risk levels       (not_assessed / none / low / medium / high / critical)
 *   - form statuses     (Draft / Pending approval / Approved / Rejected / Not started)
 *   - case statuses     (open / closed / archived / (none))
 *
 * WHAT IS NOT IN SCOPE:
 *   - DB-derived names: office names, service names, indicator names, pathway
 *     names — those are data and are left untouched.
 *
 * Usage:
 *   const t = useTranslations('insights.enums');
 *   const localized = localizeChart(data, 'formStatus', t);
 */

import type { ChartData } from '@ga10/shared';

// ── Kind discriminant ──────────────────────────────────────────────────────────

export type EnumKind = 'risk' | 'formStatus' | 'caseStatus';

// ── English-label → i18n-key maps ─────────────────────────────────────────────
//
// Keys below are sub-keys of `insights.enums.*` (see namespace table in
// AGENTS.md). Each value is the dot-path suffix after `insights.enums.`.
// Unknown labels fall through untouched (safe for future enum values).

/**
 * Maps the English server label for risk levels → i18n key suffix under
 * `insights.enums.risk.*`.
 *
 * The analytics.service uses RISK_LEVEL_LABELS:
 *   not_assessed → 'Not assessed'
 *   none         → 'None'
 *   low          → 'Low'
 *   medium       → 'Medium'
 *   high         → 'High'
 *   critical     → 'Critical'
 */
const RISK_LABEL_TO_KEY: Record<string, string> = {
  'Not assessed': 'risk.notAssessed',
  'None': 'risk.none',
  'Low': 'risk.low',
  'Medium': 'risk.medium',
  'High': 'risk.high',
  'Critical': 'risk.critical',
};

/**
 * Maps the English server label for form statuses → i18n key suffix under
 * `insights.enums.formStatus.*`.
 *
 * The analytics.service uses FORM_STATUS_LABELS:
 *   draft            → 'Draft'
 *   pending_approval → 'Pending approval'
 *   approved         → 'Approved'
 *   rejected         → 'Rejected'
 *   (null/unknown)   → 'Not started'
 */
const FORM_STATUS_LABEL_TO_KEY: Record<string, string> = {
  'Draft': 'formStatus.draft',
  'Pending approval': 'formStatus.pendingApproval',
  'Approved': 'formStatus.approved',
  'Rejected': 'formStatus.rejected',
  'Not started': 'formStatus.notStarted',
};

/**
 * Maps the raw DB caseStatus values → i18n key suffix under
 * `insights.enums.caseStatus.*`.
 *
 * The analytics.service returns caseStatus ?? '(none)' directly from the DB:
 *   open    → 'open'
 *   closed  → 'closed'
 *   archived→ 'archived'
 *   (none)  → '(none)'
 */
const CASE_STATUS_LABEL_TO_KEY: Record<string, string> = {
  'open': 'caseStatus.open',
  'closed': 'caseStatus.closed',
  'archived': 'caseStatus.archived',
  '(none)': 'caseStatus.none',
};

const KIND_MAP: Record<EnumKind, Record<string, string>> = {
  risk: RISK_LABEL_TO_KEY,
  formStatus: FORM_STATUS_LABEL_TO_KEY,
  caseStatus: CASE_STATUS_LABEL_TO_KEY,
};

// ── localizeChart ──────────────────────────────────────────────────────────────

/**
 * Returns a new `ChartData` object with translated `labels`.
 *
 * @param data   - The ChartData returned by the analytics API.
 * @param kind   - Which enum dimension the labels represent.
 * @param t      - The `t()` function from `useTranslations('insights.enums')`.
 *
 * Labels with no matching key are kept as-is (safe fallback).
 * `values` and `chartType` are passed through unchanged.
 */
export function localizeChart(
  data: ChartData,
  kind: EnumKind,
  t: (key: string) => string,
): ChartData {
  const map = KIND_MAP[kind];
  return {
    ...data,
    labels: data.labels.map((label) => {
      const key = map[label];
      return key !== undefined ? t(key) : label;
    }),
  };
}
