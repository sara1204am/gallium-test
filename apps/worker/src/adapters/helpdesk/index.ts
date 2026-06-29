// Swappable helpdesk adapter factory. The contract types + severity map live in
// `./types` (extracted to avoid an index ↔ adapter import cycle).
// Set HELPDESK_PROVIDER=freshdesk|zendesk|none in worker env.

export type { HelpdeskTicketInput, HelpdeskTicketResult, HelpdeskAdapter } from './types';
export { PRIORITY_MAP } from './types';

export { FreshdeskAdapter } from './freshdesk';
export { ZendeskAdapter } from './zendesk';
export { NullAdapter } from './null';

import type { HelpdeskAdapter as IHelpdeskAdapter } from './types';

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
