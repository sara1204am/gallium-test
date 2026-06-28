import type { HelpdeskAdapter, HelpdeskTicketInput, HelpdeskTicketResult } from './types';
import { PRIORITY_MAP } from './types';

export class FreshdeskAdapter implements HelpdeskAdapter {
  private readonly auth: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, domain: string) {
    this.auth = Buffer.from(`${apiKey}:X`).toString('base64');
    this.baseUrl = `https://${domain}.freshdesk.com/api/v2`;
  }

  async submit(ticket: HelpdeskTicketInput): Promise<HelpdeskTicketResult> {
    const form = new FormData();
    form.append('subject', ticket.subject);
    form.append('description', ticket.description);
    form.append('priority', String(PRIORITY_MAP[ticket.severity]));
    // source=2 → Portal
    form.append('source', '2');

    for (const att of ticket.attachments ?? []) {
      form.append('attachments[]', new Blob([new Uint8Array(att.buffer)], { type: att.mime }), att.name);
    }

    const res = await fetch(`${this.baseUrl}/tickets`, {
      method: 'POST',
      headers: { Authorization: `Basic ${this.auth}` },
      body: form,
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Freshdesk API error ${res.status}: ${body.slice(0, 200)}`);
    }

    const data = (await res.json()) as { id: number };
    const domainName = this.baseUrl.match(/https:\/\/([^.]+)/)?.[1] ?? '';
    return {
      externalId: data.id,
      url: `https://${domainName}.freshdesk.com/helpdesk/tickets/${data.id}`,
    };
  }
}
