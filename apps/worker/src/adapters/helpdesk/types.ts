// Helpdesk adapter contract + severity map, extracted from the barrel
// (`index.ts`) so the concrete adapters can import them without forming an
// index ↔ adapter import cycle.

export interface HelpdeskTicketInput {
  subject: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  attachments?: Array<{ name: string; buffer: Buffer; mime: string }>;
}

export interface HelpdeskTicketResult {
  externalId: string | number;
  url?: string;
}

export interface HelpdeskAdapter {
  submit(ticket: HelpdeskTicketInput): Promise<HelpdeskTicketResult>;
}

export const PRIORITY_MAP: Record<'low' | 'medium' | 'high', number> = {
  low: 1,
  medium: 2,
  high: 3,
};
