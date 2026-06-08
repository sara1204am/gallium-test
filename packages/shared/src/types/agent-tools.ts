export interface AgentToolParameter {
  type: 'string' | 'number' | 'boolean';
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
