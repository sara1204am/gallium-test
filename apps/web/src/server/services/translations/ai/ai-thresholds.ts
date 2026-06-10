/**
 * AI confidence thresholds for the Translation Manager.
 *
 * Single source of truth for the "needs review" cutoff. When an AI-generated
 * value's confidence is below this threshold, `needsReview` is set
 * automatically wherever the value is persisted (spec §3.3 #7).
 */
export const LOW_CONFIDENCE_THRESHOLD = 0.85;
