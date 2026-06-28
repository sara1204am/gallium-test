// No-op adapter for dev/CI environments without a real helpdesk.
import type { HelpdeskAdapter, HelpdeskTicketInput, HelpdeskTicketResult } from './types';

export class NullAdapter implements HelpdeskAdapter {
  async submit(ticket: HelpdeskTicketInput): Promise<HelpdeskTicketResult> {
    // EXCEPTION: null adapter intentionally writes to stdout for dev visibility
    // (no pino logger context available; this stub never reaches prod).
    // eslint-disable-next-line no-console
    console.log('[NullAdapter] Would submit ticket:', ticket.subject);
    return { externalId: `null-${Date.now()}` };
  }
}
