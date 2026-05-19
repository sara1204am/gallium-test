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

export const AGENT_TOOLS: AgentTool[] = [
  {
    id: 'navigate',
    name: 'navigate',
    description: 'Navigate to a page within the application',
    parameters: {
      url: { type: 'string', description: 'Relative URL path to navigate to', required: true },
    },
    irreversible: false,
  },
  {
    id: 'search_beneficiaries',
    name: 'search_beneficiaries',
    description: 'Search for beneficiaries by name or national ID',
    parameters: {
      query: { type: 'string', description: 'Search query string', required: true },
    },
    irreversible: false,
  },
  {
    id: 'run_report',
    name: 'run_report',
    description: 'Execute a saved report and return a download URL',
    parameters: {
      reportId: { type: 'string', description: 'ID of the report to run', required: true },
    },
    irreversible: false,
  },
  {
    id: 'create_beneficiary',
    name: 'create_beneficiary',
    description: 'Create a new beneficiary record in the system',
    parameters: {
      name: { type: 'string', description: 'Full name of the beneficiary', required: true },
      nationalId: { type: 'string', description: 'National identification number', required: true },
    },
    irreversible: true,
  },
  {
    id: 'delete_record',
    name: 'delete_record',
    description: 'Permanently delete a record from the system',
    parameters: {
      entityType: { type: 'string', description: "Entity type: 'beneficiary' or 'document'", required: true },
      entityId: { type: 'string', description: 'ID of the entity to delete', required: true },
    },
    irreversible: true,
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
