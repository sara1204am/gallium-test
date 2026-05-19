// Pure vCard 3.0 (RFC 2426) serializer. Used by `/api/address-book/[id]/vcard`
// to expose a contact in a format every address-book app understands (iOS
// Contacts, Outlook, Google Contacts, Thunderbird).
//
// vCard 3.0 chosen over 4.0 for broader compatibility — most desktop and
// mobile address-book apps still default to 3.0; 4.0 support is patchy.
//
// Output uses CRLF line endings and folds lines at 75 octets (`\r\n ` per
// §5.8.1). Special characters in property values are escaped per §5.8.4:
//   backslash → \\
//   comma     → \,
//   semicolon → \;
//   newline   → \n

export interface VCardEmail {
  value: string;
  type?: 'work' | 'home' | 'other';
  primary?: boolean;
}

export interface VCardPhone {
  value: string;
  type?: 'work' | 'home' | 'cell' | 'fax' | 'other';
  primary?: boolean;
}

export interface VCardInput {
  id: string;
  firstName: string;
  lastName: string;
  organization?: string | null;
  jobTitle?: string | null;
  address?: string | null;
  notes?: string | null;
  emails?: VCardEmail[];
  phones?: VCardPhone[];
  gravatarHash?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  updatedAt?: Date;
}

const CRLF = '\r\n';

function escapeValue(v: string): string {
  return v
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Fold a single (already-CRLF-free) line at 75 octets per RFC 6350 §3.2. */
function foldLine(line: string): string {
  // Fast-path: most properties stay below 75 chars.
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;

  const out: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    // A continuation line begins with a single SP; reserve one byte for it on
    // every line except the first.
    const limit = out.length === 0 ? 75 : 74;
    if (currentBytes + chBytes > limit) {
      out.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) out.push(current);
  return out.join(`${CRLF} `);
}

function property(name: string, value: string, params?: Record<string, string>): string | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const escaped = escapeValue(trimmed);
  const paramStr = params
    ? Object.entries(params)
        .map(([k, v]) => `;${k.toUpperCase()}=${v}`)
        .join('')
    : '';
  return foldLine(`${name}${paramStr}:${escaped}`);
}

function emailParams(e: VCardEmail): Record<string, string> {
  const types: string[] = [];
  if (e.type) types.push(e.type.toUpperCase());
  if (e.primary) types.push('PREF');
  return types.length > 0 ? { TYPE: types.join(',') } : {};
}

function phoneParams(p: VCardPhone): Record<string, string> {
  const types: string[] = [];
  if (p.type) types.push(p.type.toUpperCase());
  if (p.primary) types.push('PREF');
  return types.length > 0 ? { TYPE: types.join(',') } : {};
}

export function serialiseVCard(input: VCardInput): string {
  const lines: (string | null)[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    property('PRODID', '-//Gallium//ga10 vCard 1.0//EN'),
    property('UID', `urn:gallium:contact:${input.id}`),
    // N is structured: family;given;additional;prefix;suffix. Each component
    // is escaped individually because the structural ';' must NOT be escaped.
    `N:${escapeValue(input.lastName)};${escapeValue(input.firstName)};;;`,
    property('FN', `${input.firstName} ${input.lastName}`.trim()),
  ];

  if (input.organization) lines.push(property('ORG', input.organization));
  if (input.jobTitle) lines.push(property('TITLE', input.jobTitle));

  for (const e of input.emails ?? []) {
    lines.push(property('EMAIL', e.value, emailParams(e)));
  }
  for (const p of input.phones ?? []) {
    lines.push(property('TEL', p.value, phoneParams(p)));
  }

  if (input.address) {
    // ADR is structured: po-box;extended;street;locality;region;postcode;country.
    // We have only a free-text address column so we put it all in "street".
    lines.push(foldLine(`ADR;TYPE=WORK:;;${escapeValue(input.address)};;;;`));
  }

  if (
    typeof input.latitude === 'number' &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.latitude) &&
    Number.isFinite(input.longitude)
  ) {
    // vCard 3.0 GEO uses comma-separated lat,lng (not semicolons — that's 4.0).
    lines.push(`GEO:${input.latitude.toFixed(6)},${input.longitude.toFixed(6)}`);
  }

  if (input.gravatarHash) {
    lines.push(
      foldLine(
        `PHOTO;VALUE=URI:https://www.gravatar.com/avatar/${input.gravatarHash}?d=identicon&s=256`,
      ),
    );
  }

  if (input.notes) lines.push(property('NOTE', input.notes));

  const rev = (input.updatedAt ?? new Date()).toISOString().replace(/[-:.]/g, '').replace(/\d{3}Z$/, 'Z');
  lines.push(`REV:${rev}`);
  lines.push('END:VCARD');

  return lines.filter((l): l is string => l !== null).join(CRLF) + CRLF;
}

/** Normalise the heterogeneous `emails` / `phones` JSON column into typed
 * arrays. Legacy rows store strings; v2 stores `{value, label, primary}`. */
export function coerceVCardEmails(raw: unknown, legacyPrimary: string | null): VCardEmail[] {
  const out: VCardEmail[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') out.push({ value: item });
      else if (item && typeof item === 'object' && 'value' in item) {
        const obj = item as { value: unknown; label?: unknown; primary?: unknown };
        if (typeof obj.value === 'string') {
          out.push({
            value: obj.value,
            type: typeof obj.label === 'string' ? coerceEmailType(obj.label) : undefined,
            primary: obj.primary === true,
          });
        }
      }
    }
  }
  if (out.length === 0 && legacyPrimary) out.push({ value: legacyPrimary, primary: true });
  return out;
}

export function coerceVCardPhones(raw: unknown, legacyPrimary: string | null): VCardPhone[] {
  const out: VCardPhone[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') out.push({ value: item });
      else if (item && typeof item === 'object' && 'value' in item) {
        const obj = item as { value: unknown; label?: unknown; primary?: unknown };
        if (typeof obj.value === 'string') {
          out.push({
            value: obj.value,
            type: typeof obj.label === 'string' ? coercePhoneType(obj.label) : undefined,
            primary: obj.primary === true,
          });
        }
      }
    }
  }
  if (out.length === 0 && legacyPrimary) out.push({ value: legacyPrimary, primary: true });
  return out;
}

/**
 * Concatenate multiple contacts into a single `.vcf` file suitable for bulk
 * import into address-book apps. Each card is separated by a CRLF as per
 * RFC 6350 §3.3.
 */
export function serialiseVCardCollection(inputs: VCardInput[]): string {
  return inputs.map((c) => serialiseVCard(c)).join('');
}

function coerceEmailType(label: string): VCardEmail['type'] {
  const k = label.toLowerCase();
  if (k === 'work' || k === 'home' || k === 'other') return k;
  return undefined;
}

function coercePhoneType(label: string): VCardPhone['type'] {
  const k = label.toLowerCase();
  if (k === 'work' || k === 'home' || k === 'cell' || k === 'fax' || k === 'other') return k;
  return undefined;
}
