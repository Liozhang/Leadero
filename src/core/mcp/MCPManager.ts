/**
 * MCP Manager — bridges MCPClient tools into AgentEngine
 *
 * Converts MCP server tools to AITool format and routes tool calls
 * to the appropriate MCP server via MCPClient.
 */

import type { AITool } from "../../types/ai";
import type { MCPToolDefinition, MCPToolCallResult } from "./MCPClient";

export class MCPManager {
  private toolMap = new Map<string, { serverId: string; definition: MCPToolDefinition }>();

  /** Active instance set by hooks.ts during startup */
  static instance: MCPManager | null = null;

  constructor(private client: { callTool(serverId: string, toolName: string, args: any): Promise<MCPToolCallResult>; getAllTools(): Map<string, MCPToolDefinition[]> }) {
    MCPManager.instance = this;
  }

  /** Refresh tool map from MCPClient (call after connecting) */
  refreshTools(): void {
    this.toolMap.clear();
    const allTools = this.client.getAllTools();
    for (const [serverId, tools] of allTools) {
      for (const def of tools) {
        const toolId = `mcp:${serverId}:${def.name}`;
        this.toolMap.set(toolId, { serverId, definition: def });
      }
    }
  }

  /** Convert all MCP tools to AITool[] for AgentEngine */
  toAITools(): AITool[] {
    this.refreshTools();
    return Array.from(this.toolMap.entries()).map(([toolId, { serverId, definition }]) => ({
      type: "function" as const,
      function: {
        name: toolId,
        description: `[MCP:${serverId}] ${definition.description || toolId}`,
        parameters: definition.inputSchema as Record<string, unknown> | undefined,
        inputSchema: definition.inputSchema as Record<string, unknown> | undefined,
      },
    }));
  }

  /** Check if a tool name belongs to MCP */
  isMCPTool(name: string): boolean {
    return this.toolMap.has(name);
  }

  /** Execute an MCP tool call, returns format compatible with AgentEngine */
  async executeToolCall(tc: { id: string; name: string; arguments: string }): Promise<{ success: boolean; data?: any; error?: string }> {
    const entry = this.toolMap.get(tc.name);
    if (!entry) {
      return { success: false, error: `MCP tool not found: ${tc.name}` };
    }

    try {
      const args = typeof tc.arguments === "string" ? JSON.parse(tc.arguments) : tc.arguments;
      const result = await this.client.callTool(entry.serverId, entry.definition.name, args);

      const text = result.content
        ?.filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n") || JSON.stringify(result);

      return {
        success: !result.isError,
        data: result,
        error: result.isError ? text : undefined,
      };
    } catch (e) {
      return {
        success: false,
        error: `MCP call failed: ${(e as Error).message}`,
      };
    }
  }
}
