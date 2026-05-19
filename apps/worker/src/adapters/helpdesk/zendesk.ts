import type { HelpdeskAdapter, HelpdeskTicketInput, HelpdeskTicketResult } from './index';
import { PRIORITY_MAP } from './index';

const ZENDESK_PRIORITY: Record<number, string> = { 1: 'low', 2: 'normal', 3: 'high' };

export class ZendeskAdapter implements HelpdeskAdapter {
  private readonly auth: string;
  private readonly baseUrl: string;

  constructor(apiToken: string, subdomain: string, email: string) {
    this.auth = Buffer.from(`${email}/token:${apiToken}`).toString('base64');
    this.baseUrl = `https://${subdomain}.zendesk.com/api/v2`;
  }

  async submit(ticket: HelpdeskTicketInput): Promise<HelpdeskTicketResult> {
    const priority = ZENDESK_PRIORITY[PRIORITY_MAP[ticket.severity]] ?? 'normal';

    // Upload attachments first (Zendesk token-based upload)
    const uploadTokens: string[] = [];
    for (const att of ticket.attachments ?? []) {
      const uploadRes = await fetch(
        `${this.baseUrl}/uploads.json?filename=${encodeURIComponent(att.name)}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${this.auth}`,
            'Content-Type': att.mime,
          },
          body: new Uint8Array(att.buffer),
        },
      );
      if (!uploadRes.ok) continue;
      const uploadData = (await uploadRes.json()) as { upload?: { token: string } };
      if (uploadData.upload?.token) uploadTokens.push(uploadData.upload.token);
    }

    const res = await fetch(`${this.baseUrl}/tickets.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${this.auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ticket: {
          subject: ticket.subject,
          comment: { body: ticket.description, uploads: uploadTokens },
          priority,
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Zendesk API error ${res.status}: ${errBody.slice(0, 200)}`);
    }

    const data = (await res.json()) as { ticket?: { id: number } };
    return { externalId: data.ticket?.id ?? 0 };
  }
}
