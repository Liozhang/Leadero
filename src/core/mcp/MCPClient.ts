/**
 * MCP (Model Context Protocol) Client
 *
 * Connects to external MCP servers to use their tools, resources, and prompts.
 * This allows Leadero to extend its capabilities by connecting to external services.
 *
 * MCP Specification: https://spec.modelcontextprotocol.io/
 */

import { getPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";

interface MCPClientConfig {
  id: string;
  name: string;
  transport: "stdio" | "sse" | "http";
  url?: string; // For SSE/HTTP transports
  command?: string; // For stdio transport (command to run)
  args?: string[]; // For stdio transport
  env?: Record<string, string>; // Environment variables
  enabled: boolean;
}

export interface MCPToolDefinition {
  name: string;
  description?: string;
  inputSchema?: any;
}

interface MCPResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

interface MCPPrompt {
  name: string;
  description?: string;
  arguments?: Array<{
    name: string;
    description?: string;
    required?: boolean;
  }>;
}

export interface MCPToolCallResult {
  content: Array<{
    type: "text" | "image" | "resource";
    text?: string;
    data?: string;
    mimeType?: string;
  }>;
  isError?: boolean;
}

class MCPClient {
  private connections: Map<string, any> = new Map();
  private tools: Map<string, MCPToolDefinition[]> = new Map();
  private resources: Map<string, MCPResource[]> = new Map();
  private prompts: Map<string, MCPPrompt[]> = new Map();
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Load configured MCP servers from preferences
    const servers = this.loadServerConfigs();

    for (const server of servers) {
      if (server.enabled) {
        try {
          await this.connectToServer(server);
        } catch (e) {
        }
      }
    }

    this.initialized = true;
  }

  private loadServerConfigs(): MCPClientConfig[] {
    const servers: MCPClientConfig[] = [];

    const serverIds = getPrefDynamic("mcp.client.servers") as string || "";

    if (!serverIds) {
      // Add some default popular MCP servers
      return this.getDefaultServers();
    }

    const ids = serverIds.split(",").map((s) => s.trim());

    for (const id of ids) {
      const config = getPrefDynamic(`mcp.client.server.${id}`) as string;
      if (config) {
        try {
          servers.push(JSON.parse(config));
        } catch (e) {
        }
      }
    }

    return servers;
  }

  private getDefaultServers(): MCPClientConfig[] {
    return [
      {
        id: "filesystem",
        name: "Filesystem Access",
        transport: "stdio",
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/allowed"],
        enabled: false,
      },
      {
        id: "github",
        name: "GitHub Integration",
        transport: "stdio",
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-github"],
        env: {
          GITHUB_TOKEN: "", // User needs to set this
        },
        enabled: false,
      },
      {
        id: "postgres",
        name: "PostgreSQL Database",
        transport: "stdio",
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-postgres"],
        enabled: false,
      },
      {
        id: "brave-search",
        name: "Brave Search",
        transport: "stdio",
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-brave-search"],
        env: {
          BRAVE_API_KEY: "", // User needs to set this
        },
        enabled: false,
      },
    ];
  }

  async connectToServer(config: MCPClientConfig): Promise<void> {

    switch (config.transport) {
      case "stdio":
        await this.connectStdio(config);
        break;
      case "sse":
        await this.connectSSE(config);
        break;
      case "http":
        await this.connectHTTP(config);
        break;
      default:
        throw new Error(`Unknown transport type: ${config.transport}`);
    }

    await this.initializeConnection(config.id);

    // Load tools, resources, and prompts
    await this.loadServerCapabilities(config.id);
  }

  private async connectStdio(config: MCPClientConfig): Promise<void> {
    try {
      // Note: Zotero doesn't have direct subprocess spawning
      // We need to use nsIProcess or a workaround

      const process = (Components.classes as any)["@mozilla.org/process/util;1"]
        .createInstance(Components.interfaces.nsIProcess);

      const args = config.args || [];

      process.init(config.command!);

      this.connections.set(config.id, {
        type: "stdio",
        process,
        config,
      });

    } catch (e) {

      // Fallback: Try to use a helper script or relay
      await this.connectViaRelay(config);
    }
  }

  private async connectSSE(config: MCPClientConfig): Promise<void> {
    if (!config.url) {
      throw new Error(`SSE transport requires URL for ${config.name}`);
    }

    try {
      const response = await Zotero.HTTP.request("GET", config.url, {
        responseType: "text",
        headers: {
          Accept: "text/event-stream",
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
      });

      this.connections.set(config.id, {
        type: "sse",
        url: config.url,
        config,
      });

    } catch (e) {
      throw e;
    }
  }

  private async connectHTTP(config: MCPClientConfig): Promise<void> {
    if (!config.url) {
      throw new Error(`HTTP transport requires URL for ${config.name}`);
    }

    this.connections.set(config.id, {
      type: "http",
      url: config.url,
      config,
    });

  }

  private async connectViaRelay(config: MCPClientConfig): Promise<void> {
    const relayUrl = getPrefDynamic("mcp.client.relayUrl") as string;

    if (!relayUrl) {
      throw new Error(`Cannot connect to ${config.name} without relay server`);
    }

    // Register the server with the relay
    // Note: Do NOT send config.env — it may contain API keys and secrets
    await Zotero.HTTP.request("POST", `${relayUrl}/register`, {
      body: JSON.stringify({
        serverId: config.id,
        name: config.name,
        command: config.command,
        args: config.args,
        // env intentionally omitted to avoid leaking secrets to remote relay
      }),
      headers: {
        "Content-Type": "application/json",
        "X-Plugin-Name": "leadero",
        "X-Leadero-Version": "0.1.0",
        "X-Addon-ID": "leadero@leadero.dev",
      },
    });

    this.connections.set(config.id, {
      type: "relay",
      relayUrl,
      config,
    });

  }

  private async initializeConnection(serverId: string): Promise<void> {
    const connection = this.connections.get(serverId);
    if (!connection) return;

    const initRequest = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {
          roots: {
            listChanged: true,
          },
          sampling: {},
        },
        clientInfo: {
          name: "leadero",
          version: "0.1.0",
        },
      },
    };

    await this.sendRequest(serverId, initRequest);

    const initializedNotification = {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    };

    await this.sendRequest(serverId, initializedNotification);
  }

  private async loadServerCapabilities(serverId: string): Promise<void> {
    const tools = await this.listTools(serverId);
    this.tools.set(serverId, tools);

    const resources = await this.listResources(serverId);
    this.resources.set(serverId, resources);

    const prompts = await this.listPrompts(serverId);
    this.prompts.set(serverId, prompts);

  }

  async listTools(serverId: string): Promise<MCPToolDefinition[]> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "tools/list",
    };

    const response = await this.sendRequest(serverId, request);
    return response.result?.tools || [];
  }

  async listResources(serverId: string): Promise<MCPResource[]> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "resources/list",
    };

    const response = await this.sendRequest(serverId, request);
    return response.result?.resources || [];
  }

  async listPrompts(serverId: string): Promise<MCPPrompt[]> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "prompts/list",
    };

    const response = await this.sendRequest(serverId, request);
    return response.result?.prompts || [];
  }

  async callTool(
    serverId: string,
    toolName: string,
    args: any = {}
  ): Promise<MCPToolCallResult> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "tools/call",
      params: {
        name: toolName,
        arguments: args,
      },
    };

    const response = await this.sendRequest(serverId, request);

    if (response.error) {
      throw new Error(`MCP tool call error: ${response.error.message}`);
    }

    return response.result;
  }

  async readResource(serverId: string, uri: string): Promise<string> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "resources/read",
      params: {
        uri,
      },
    };

    const response = await this.sendRequest(serverId, request);

    if (response.error) {
      throw new Error(`MCP resource read error: ${response.error.message}`);
    }

    const contents = response.result?.contents;
    if (contents && contents.length > 0) {
      return contents[0].text || "";
    }

    return "";
  }

  async getPrompt(serverId: string, promptName: string, args?: any): Promise<string> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "prompts/get",
      params: {
        name: promptName,
        arguments: args,
      },
    };

    const response = await this.sendRequest(serverId, request);

    if (response.error) {
      throw new Error(`MCP prompt error: ${response.error.message}`);
    }

    const messages = response.result?.messages;
    if (messages && messages.length > 0) {
      return messages
        .map((m: any) => m.content?.text || "")
        .join("\n\n");
    }

    return "";
  }

  private async sendRequest(
    serverId: string,
    request: any
  ): Promise<any> {
    const connection = this.connections.get(serverId);
    if (!connection) {
      throw new Error(`No connection to server: ${serverId}`);
    }

    const body = JSON.stringify(request);

    if (connection.type === "http" || connection.type === "sse") {
      const url = connection.url;
      const response = await Zotero.HTTP.request("POST", url, {
        body,
        headers: {
          "Content-Type": "application/json",
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
      });

      return JSON.parse(response.responseText || "{}");
    }

    if (connection.type === "relay") {
      const url = `${connection.relayUrl}/request/${serverId}`;
      const response = await Zotero.HTTP.request("POST", url, {
        body,
        headers: {
          "Content-Type": "application/json",
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
      });

      return JSON.parse(response.responseText || "{}");
    }

    throw new Error(`Cannot send request to ${serverId}: unsupported transport`);
  }

  getAllTools(): Map<string, MCPToolDefinition[]> {
    return new Map(this.tools);
  }

  getAllResources(): Map<string, MCPResource[]> {
    return new Map(this.resources);
  }

  getAllPrompts(): Map<string, MCPPrompt[]> {
    return new Map(this.prompts);
  }

  async disconnect(serverId: string): Promise<void> {
    const connection = this.connections.get(serverId);
    if (!connection) return;

    try {
      await this.sendRequest(serverId, {
        jsonrpc: "2.0",
        method: "shutdown",
      });
    } catch (e) {
    }

    this.connections.delete(serverId);
    this.tools.delete(serverId);
    this.resources.delete(serverId);
    this.prompts.delete(serverId);

  }

  async disconnectAll(): Promise<void> {
    const serverIds = Array.from(this.connections.keys());

    for (const serverId of serverIds) {
      await this.disconnect(serverId);
    }

  }

  private nextId = 0;
  private getNextId(): number {
    return ++this.nextId;
  }

  getStatus(): Array<{
    id: string;
    name: string;
    connected: boolean;
    tools: number;
    resources: number;
    prompts: number;
  }> {
    const status: any[] = [];

    for (const [serverId, connection] of this.connections) {
      status.push({
        id: serverId,
        name: connection.config?.name || serverId,
        connected: true,
        tools: this.tools.get(serverId)?.length || 0,
        resources: this.resources.get(serverId)?.length || 0,
        prompts: this.prompts.get(serverId)?.length || 0,
      });
    }

    return status;
  }
}

const mcpClient = new MCPClient();

export default mcpClient;
export { MCPClient };
