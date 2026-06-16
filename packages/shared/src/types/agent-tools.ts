export interface AgentToolParameter {
  type: 'string' | 'number' | 'boolean' | 'object';
  description: string;
  required?: boolean;
}

export interface AgentTool {
  id: string;
  name: string;
  description: string;
  parameters: Record<string, AgentToolParameter>;
  irreversible?: boolean;
}

// All tools are non-irreversible: the assistant NEVER creates/deletes records.
// "prefill_*" tools hand the user a pre-filled form to review and save; the
// worker maps each tool-call to a structured action card (see agent-cards.ts).
export const AGENT_TOOLS: AgentTool[] = [
  {
    id: 'navigate',
    name: 'navigate',
    description: "Offer a shortcut to a page. Use for 'take me to…' / 'open …' requests.",
    parameters: {
      title: { type: 'string', description: 'Human label for the destination, e.g. "Beneficiaries"', required: true },
      dest: { type: 'string', description: 'Relative URL path, e.g. /beneficiaries or /admin/offices', required: true },
      sub: { type: 'string', description: 'Optional secondary label, e.g. the section name' },
      icon: { type: 'string', description: 'Optional PrimeIcon name, e.g. pi-users' },
    },
    irreversible: false,
  },
  {
    id: 'search_records',
    name: 'search_records',
    description:
      "Find records (beneficiaries) by name or email and return the matching ones to open. Use for 'find / open the record for <name>'.",
    parameters: {
      query: { type: 'string', description: 'Name or email to search for, e.g. "Juan Pérez"', required: true },
      entity: { type: 'string', description: "Either 'beneficiary' (default) or 'alert'" },
    },
    irreversible: false,
  },
  {
    id: 'run_report',
    name: 'run_report',
    description: 'Offer a report the user can download.',
    parameters: {
      title: { type: 'string', description: 'Report title, e.g. "Monthly beneficiaries report"', required: true },
      sub: { type: 'string', description: 'Optional subtitle, e.g. "CSV · 1,204 rows"' },
    },
    irreversible: false,
  },
  {
    id: 'prefill_beneficiary',
    name: 'prefill_beneficiary',
    description:
      'Draft a NEW beneficiary and hand the user a pre-filled form to review and save. Never submits.',
    parameters: {
      firstName: { type: 'string', description: 'First name', required: true },
      lastName: { type: 'string', description: 'Last name', required: true },
      email: { type: 'string', description: 'Email address' },
      phone: { type: 'string', description: 'Phone number' },
      office: { type: 'string', description: 'Office name or slug' },
    },
    irreversible: false,
  },
  {
    id: 'prefill_alert',
    name: 'prefill_alert',
    description:
      'Draft a NEW alert/reminder and hand the user a pre-filled form to review and schedule. Never submits.',
    parameters: {
      title: { type: 'string', description: 'Alert title', required: true },
      content: { type: 'string', description: 'Alert body/message' },
      type: { type: 'string', description: 'e.g. Reminder, Notification, Warning' },
      priority: { type: 'string', description: 'e.g. Low, Normal, High' },
      scheduledAt: { type: 'string', description: 'When to send (ISO or human date)' },
      recipients: { type: 'string', description: 'e.g. "role:north", "all", "user:<id>"' },
    },
    irreversible: false,
  },
  {
    id: 'style_suggest',
    name: 'style_suggest',
    description:
      "Propose a visual styling change and hand the user a pre-filled preview card to review and apply. NEVER persists; the user must click Apply. scope is one of: 'theme' (staff dashboard colors, custom preset), 'branding' (platform name), 'login' (staff login screen), or 'portal' (beneficiary portal login). Use only when the user asks to change the look, colors, branding, or login/portal styling.",
    parameters: {
      scope: {
        type: 'string',
        description: "One of 'theme', 'branding', 'login', 'portal'",
        required: true,
      },
      mode: {
        type: 'string',
        description: "For scope='theme' only: 'light' or 'dark' (target mode)",
      },
      tokens: {
        type: 'object',
        description:
          "For scope='theme': object with keys primary, primaryFg, bg, fg, border, muted, danger (all 6-digit hex like '#ff6b35') and radius (CSS length like '0.5rem').",
      },
      layout: {
        type: 'string',
        description: "For scope='login': one of 'split-left', 'split-right', 'fullbg-modal', 'solid-color-modal'. For scope='portal': one of 'split-card', 'centered-card'.",
      },
      solidColor: {
        type: 'string',
        description: "For scope='login' (when layout='solid-color-modal'): 6-digit hex color",
      },
      gradientFrom: {
        type: 'string',
        description: "For scope='portal': 6-digit hex starting color of the gradient",
      },
      gradientTo: {
        type: 'string',
        description: "For scope='portal': 6-digit hex ending color of the gradient",
      },
      overlayText: {
        type: 'string',
        description: "For scope='login' or 'portal': optional overlay text (max 280 chars)",
      },
      showSignup: {
        type: 'boolean',
        description: "For scope='portal': whether the signup button is shown",
      },
      platformName: {
        type: 'string',
        description: "For scope='branding': new platform name (1-64 chars)",
      },
      presetId: {
        type: 'string',
        description: "For scope='branding': one of 'filled', 'outline', 'gradient', 'mono', 'rounded', 'sharp' to pick a built-in logo preset; null means keep the current logo",
      },
      summary: {
        type: 'string',
        description: "Short human-readable explanation of the change, shown on the card",
        required: true,
      },
    },
    irreversible: false,
  },
];

export function agentToolById(id: string): AgentTool | undefined {
  return AGENT_TOOLS.find((t) => t.id === id);
}

export function toOpenAiFunctionDef(tool: AgentTool) {
  const properties: Record<string, { type: string; description: string }> = {};
  const required: string[] = [];
  for (const [key, param] of Object.entries(tool.parameters)) {
    properties[key] = { type: param.type, description: param.description };
    if (param.required) required.push(key);
  }
  return {
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: { type: 'object', properties, ...(required.length ? { required } : {}) },
    },
  };
}
