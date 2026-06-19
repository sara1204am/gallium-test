// Client API for beneficiary contacts. Mirrors the `donations.ts` api<T>/call()
// pattern: credentialed fetch + CSRF double-submit cookie.

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': readCsrf() },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    let msg = `${method} ${url} failed (${res.status})`;
    try {
      const j = await res.json();
      if (j?.error) msg = typeof j.error === 'string' ? j.error : JSON.stringify(j.error);
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Contact {
  id: string;
  beneficiaryId: string;
  firstName: string;
  lastName: string;
  relationship: string;
  primaryContact: boolean;
  phone: string | null;
  email: string | null;
  notes: string | null;
  softDelete: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContactInput {
  firstName: string;
  lastName: string;
  relationship: string;
  primaryContact: boolean;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const base = (bid: string) => `/api/beneficiaries/${encodeURIComponent(bid)}/contacts`;

// ─── Public API ───────────────────────────────────────────────────────────────

export const listContacts = (bid: string): Promise<Contact[]> =>
  call<{ rows: Contact[] }>('GET', base(bid)).then((r) => r.rows);

/** POST when contactId is absent, PATCH when present. */
export const upsertContact = (
  bid: string,
  input: ContactInput,
  contactId?: string,
): Promise<Contact> =>
  contactId
    ? call<Contact>('PATCH', `${base(bid)}/${encodeURIComponent(contactId)}`, input)
    : call<Contact>('POST', base(bid), input);

export const deleteContact = (bid: string, contactId: string): Promise<{ ok: boolean }> =>
  call<{ ok: boolean }>('DELETE', `${base(bid)}/${encodeURIComponent(contactId)}`);
