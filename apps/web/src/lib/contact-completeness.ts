// Contact completeness scoring. Returns a value 0–100 representing how many
// of the "important" fields are filled on a contact. Used to drive the
// data-quality report and the AI score seed value before ML kicks in.

export interface CompletenessInput {
  email: string | null;
  phone: string | null;
  organization: string | null;
  address: string | null;
  contactTypeCt: string | null;
  jobCt: string | null;
  notes: string | null;
  tags: string[] | unknown;
  consentGiven: boolean;
  languagePref: string | null;
}

interface ScoredField {
  key: keyof CompletenessInput;
  weight: number;
}

const SCORED_FIELDS: ScoredField[] = [
  { key: 'email',          weight: 25 },
  { key: 'phone',          weight: 20 },
  { key: 'organization',   weight: 15 },
  { key: 'address',        weight: 10 },
  { key: 'contactTypeCt',  weight:  8 },
  { key: 'jobCt',          weight:  5 },
  { key: 'notes',          weight:  5 },
  { key: 'tags',           weight:  5 },
  { key: 'consentGiven',   weight:  5 },
  { key: 'languagePref',   weight:  2 },
];

const TOTAL_WEIGHT = SCORED_FIELDS.reduce((s, f) => s + f.weight, 0); // 100

function isFilled(value: CompletenessInput[keyof CompletenessInput]): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'boolean') return value === true;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return false;
}

/**
 * Returns a completeness score from 0 to 100.
 *
 * Each field contributes its full weight if filled, zero otherwise.
 * The sum of all weights equals 100, so the score _is_ the percentage.
 */
export function computeCompleteness(contact: CompletenessInput): number {
  let score = 0;
  for (const { key, weight } of SCORED_FIELDS) {
    if (isFilled(contact[key])) score += weight;
  }
  // Guard against floating-point drift in unit tests.
  return Math.min(100, Math.round((score / TOTAL_WEIGHT) * 100));
}

/** Returns an array of field keys that are missing (not filled). */
export function missingFields(contact: CompletenessInput): Array<keyof CompletenessInput> {
  return SCORED_FIELDS.filter(({ key }) => !isFilled(contact[key])).map(({ key }) => key);
}
