// Structured action cards the AI agent returns alongside its text reply.
// Shared between the worker (which maps LLM tool-calls → cards) and the web
// widget (which renders them). Mirrors the widget's ActionCard shape so the
// frontend can consume them directly.

export interface PrefillField {
  k: string;
  v: string;
}

export type AgentNavigateCard = {
  type: 'navigate';
  title: string;
  sub?: string;
  dest: string;
  icon?: string;
  cta?: string;
};

export type AgentRecordCard = {
  type: 'record';
  title: string;
  sub?: string;
  dest: string;
  icon?: string;
  cta?: string;
};

export type AgentReportCard = {
  type: 'report';
  title: string;
  sub?: string;
  dest: string;
};

export type AgentFormCard = {
  type: 'form';
  entity: 'beneficiary' | 'alert';
  title: string;
  dest: string;
  fields: PrefillField[];
};

export type AgentStyleScope = 'theme' | 'branding' | 'login' | 'portal';

export type AgentStyleCard = {
  type: 'style';
  scope: AgentStyleScope;
  summary: string;
  /** For scope='theme' */
  tokens?: Record<string, string>;
  mode?: 'light' | 'dark';
  /** For scope='branding' */
  platformName?: string;
  presetId?: string;
  /** For scope='login' or 'portal' */
  layout?: string;
  /** For scope='login' (solid-color-modal layout) */
  solidColor?: string;
  /** For scope='portal' */
  gradientFrom?: string;
  gradientTo?: string;
  overlayText?: string;
  imageKey?: string | null;
  showSignup?: boolean;
};

export type AgentCard =
  | AgentNavigateCard
  | AgentRecordCard
  | AgentReportCard
  | AgentFormCard
  | AgentStyleCard;

export interface AgentCitation {
  title: string;
}

// ─── tool-call → card mapping ──────────────────────────────────────────────────

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function qs(params: Record<string, string | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v) parts.push(`${k}=${encodeURIComponent(v)}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

/** Build the prefilled `/beneficiaries/new` deep-link from prefill_beneficiary args. */
export function beneficiaryPrefillDest(a: Record<string, unknown>): string {
  return `/beneficiaries/new${qs({
    firstName: str(a.firstName) || undefined,
    lastName: str(a.lastName) || undefined,
    email: str(a.email) || undefined,
    phone: str(a.phone) || undefined,
    office: str(a.office) || undefined,
  })}`;
}

/** Build the prefilled `/admin/alerts/new` deep-link from prefill_alert args. */
export function alertPrefillDest(a: Record<string, unknown>): string {
  return `/admin/alerts/new${qs({
    title: str(a.title) || undefined,
    content: str(a.content) || undefined,
    type: str(a.type) || undefined,
    priority: str(a.priority) || undefined,
    scheduledAt: str(a.scheduledAt) || undefined,
    recipients: str(a.recipients) || undefined,
  })}`;
}

/**
 * Map a single agent tool-call to an action card (or null if the tool doesn't
 * surface a card). Pure + shared so the worker and tests agree on the shape.
 */
export function cardForToolCall(name: string, args: Record<string, unknown>): AgentCard | null {
  switch (name) {
    case 'navigate': {
      const dest = str(args.dest);
      if (!dest) return null;
      return {
        type: 'navigate',
        title: str(args.title) || dest,
        sub: str(args.sub) || undefined,
        dest,
        icon: str(args.icon) || undefined,
        cta: 'Go',
      };
    }
    case 'search_records': {
      const query = str(args.query);
      const entity = str(args.entity) || 'beneficiary';
      const base = entity === 'alert' ? '/admin/alerts' : '/beneficiaries';
      return {
        type: 'navigate',
        title: query ? `Matches for “${query}”` : 'Open list',
        sub: entity === 'alert' ? 'Alerts' : 'Beneficiaries',
        dest: `${base}${qs({ q: query || undefined })}`,
        icon: 'pi-search',
        cta: 'Open',
      };
    }
    case 'run_report':
      return {
        type: 'report',
        title: str(args.title) || 'Report',
        sub: str(args.sub) || undefined,
        dest: '#',
      };
    case 'prefill_beneficiary': {
      const fields: PrefillField[] = [];
      if (str(args.firstName)) fields.push({ k: 'First name', v: str(args.firstName) });
      if (str(args.lastName)) fields.push({ k: 'Last name', v: str(args.lastName) });
      if (str(args.email)) fields.push({ k: 'Email', v: str(args.email) });
      if (str(args.phone)) fields.push({ k: 'Phone', v: str(args.phone) });
      if (str(args.office)) fields.push({ k: 'Office', v: str(args.office) });
      return {
        type: 'form',
        entity: 'beneficiary',
        title: 'New beneficiary',
        dest: beneficiaryPrefillDest(args),
        fields,
      };
    }
    case 'prefill_alert': {
      const fields: PrefillField[] = [];
      if (str(args.title)) fields.push({ k: 'Title', v: str(args.title) });
      if (str(args.content)) fields.push({ k: 'Content', v: str(args.content) });
      if (str(args.type)) fields.push({ k: 'Type', v: str(args.type) });
      if (str(args.priority)) fields.push({ k: 'Priority', v: str(args.priority) });
      if (str(args.scheduledAt)) fields.push({ k: 'Scheduled', v: str(args.scheduledAt) });
      if (str(args.recipients)) fields.push({ k: 'Recipients', v: str(args.recipients) });
      return {
        type: 'form',
        entity: 'alert',
        title: 'New alert',
        dest: alertPrefillDest(args),
        fields,
      };
    }
    case 'style_suggest': {
      const scope = str(args.scope) as AgentStyleScope;
      if (!['theme', 'branding', 'login', 'portal'].includes(scope)) return null;
      return {
        type: 'style',
        scope,
        summary: str(args.summary) || 'Style change',
        mode: str(args.mode) === 'dark' ? 'dark' : str(args.mode) === 'light' ? 'light' : undefined,
        tokens: (args.tokens && typeof args.tokens === 'object') ? (args.tokens as Record<string, string>) : undefined,
        platformName: str(args.platformName) || undefined,
        presetId: str(args.presetId) || undefined,
        layout: str(args.layout) || undefined,
        solidColor: str(args.solidColor) || undefined,
        gradientFrom: str(args.gradientFrom) || undefined,
        gradientTo: str(args.gradientTo) || undefined,
        overlayText: str(args.overlayText) || undefined,
        imageKey: str(args.imageKey) || undefined,
        showSignup: typeof args.showSignup === 'boolean' ? args.showSignup : undefined,
      };
    }
    default:
      return null;
  }
}
