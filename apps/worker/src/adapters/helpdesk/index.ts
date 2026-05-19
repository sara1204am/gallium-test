// Swappable helpdesk adapter interface + factory.
// Set HELPDESK_PROVIDER=freshdesk|zendesk|none in worker env.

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

// ─── Severity mapping ─────────────────────────────────────────────────────────

export const PRIORITY_MAP: Record<'low' | 'medium' | 'high', number> = {
  low: 1,
  medium: 2,
  high: 3,
};

export { FreshdeskAdapter } from './freshdesk';
export { ZendeskAdapter } from './zendesk';
export { NullAdapter } from './null';

import type { HelpdeskAdapter as IHelpdeskAdapter } from './index';

export function createHelpdeskAdapter(env: {
  HELPDESK_PROVIDER?: string;
  FRESHDESK_API_KEY?: string;
  FRESHDESK_DOMAIN?: string;
  ZENDESK_API_KEY?: string;
  ZENDESK_SUBDOMAIN?: string;
  ZENDESK_EMAIL?: string;
}): IHelpdeskAdapter {
  switch (env.HELPDESK_PROVIDER) {
    case 'freshdesk': {
      const { FreshdeskAdapter } = require('./freshdesk') as { FreshdeskAdapter: new (k: string, d: string) => IHelpdeskAdapter };
      if (!env.FRESHDESK_API_KEY || !env.FRESHDESK_DOMAIN) {
        throw new Error('FRESHDESK_API_KEY and FRESHDESK_DOMAIN are required when HELPDESK_PROVIDER=freshdesk');
      }
      return new FreshdeskAdapter(env.FRESHDESK_API_KEY, env.FRESHDESK_DOMAIN);
    }
    case 'zendesk': {
      const { ZendeskAdapter } = require('./zendesk') as { ZendeskAdapter: new (k: string, s: string, e: string) => IHelpdeskAdapter };
      if (!env.ZENDESK_API_KEY || !env.ZENDESK_SUBDOMAIN || !env.ZENDESK_EMAIL) {
        throw new Error('ZENDESK_API_KEY, ZENDESK_SUBDOMAIN and ZENDESK_EMAIL are required when HELPDESK_PROVIDER=zendesk');
      }
      return new ZendeskAdapter(env.ZENDESK_API_KEY, env.ZENDESK_SUBDOMAIN, env.ZENDESK_EMAIL);
    }
    default: {
      const { NullAdapter } = require('./null') as { NullAdapter: new () => IHelpdeskAdapter };
      return new NullAdapter();
    }
  }
}
