// Re-export from shared so web imports stay consistent with worker imports.
export type { AgentTool, AgentToolParameter } from '@ga10/shared/types/agent-tools';
export { AGENT_TOOLS, agentToolById, toOpenAiFunctionDef } from '@ga10/shared/types/agent-tools';
