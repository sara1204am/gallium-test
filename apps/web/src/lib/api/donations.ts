function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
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

export interface DonationLine {
  id: string;
  donationItemId: string;
  quantity: string;
  item?: { id: string; name: string };
}
export interface DonationRow {
  id: string;
  donatedAt: string;
  notes: string | null;
  lines: DonationLine[];
}

const b = (id: string) => `/api/beneficiaries/${encodeURIComponent(id)}`;

export const listDonations = (bid: string) =>
  api<{ rows: DonationRow[] }>('GET', `${b(bid)}/donations`).then((r) => r.rows);
export const createDonation = (
  bid: string,
  input: { notes?: string; lines: Array<{ donationItemId: string; quantity: number }> },
) => api<DonationRow>('POST', `${b(bid)}/donations`, input);
export const deleteDonation = (bid: string, donationId: string) =>
  api<{ ok: true }>('DELETE', `${b(bid)}/donations/${donationId}`);
