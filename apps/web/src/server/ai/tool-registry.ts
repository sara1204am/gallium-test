import { NAVIGATION_TOOLS, type NavigationTool } from './tools/navigation.tools';
import { AGENT_TOOLS, type AgentTool } from './tools/agent-tools';

export type { NavigationTool, AgentTool };

export interface ToolMatch {
  tool: NavigationTool;
  score: number;
}

export interface ExecuteResult {
  result?: string;
  needsConfirmation?: boolean;
}

function score(tool: NavigationTool, query: string): number {
  const q = query.toLowerCase();
  if (tool.name.toLowerCase().includes(q)) return 2;
  if (tool.description.toLowerCase().includes(q)) return 1;
  if (tool.keywords.some((k) => k.includes(q))) return 1;
  return 0;
}

export class ToolRegistry {
  private navTools: NavigationTool[] = [...NAVIGATION_TOOLS];
  private agentTools: AgentTool[] = [...AGENT_TOOLS];

  search(query: string): ToolMatch[] {
    if (!query.trim()) return this.navTools.map((t) => ({ tool: t, score: 1 }));
    return this.navTools
      .map((t) => ({ tool: t, score: score(t, query) }))
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score);
  }

  execute(toolId: string, opts?: { confirmed?: boolean; args?: Record<string, unknown> }): ExecuteResult {
    const agentTool = this.agentTools.find((t) => t.id === toolId);
    if (agentTool) {
      if (agentTool.irreversible && !opts?.confirmed) {
        return { needsConfirmation: true };
      }
      const navEquivalent = this.navTools.find((t) => t.id === toolId);
      return { result: navEquivalent?.href ?? JSON.stringify(opts?.args ?? {}) };
    }

    const navTool = this.navTools.find((t) => t.id === toolId);
    if (navTool) return { result: navTool.href };

    return {};
  }

  getAgentTools(): AgentTool[] {
    return this.agentTools;
  }
}

export const toolRegistry = new ToolRegistry();
