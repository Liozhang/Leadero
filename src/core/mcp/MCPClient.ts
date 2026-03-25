/**
 * MCP (Model Context Protocol) Client
 *
 * Connects to external MCP servers to use their tools, resources, and prompts.
 * This allows Zotero-Claw to extend its capabilities by connecting to external services.
 *
 * MCP Specification: https://spec.modelcontextprotocol.io/
 */

import { log, logError } from "../../utils/logger";
import { getPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";

/**
 * MCP Client configuration
 */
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

/**
 * MCP Tool from external server
 */
interface MCPToolDefinition {
  name: string;
  description?: string;
  inputSchema?: any;
}

/**
 * MCP Resource from external server
 */
interface MCPResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

/**
 * MCP Prompt from external server
 */
interface MCPPrompt {
  name: string;
  description?: string;
  arguments?: Array<{
    name: string;
    description?: string;
    required?: boolean;
  }>;
}

/**
 * MCP Tool call result
 */
interface MCPToolCallResult {
  content: Array<{
    type: "text" | "image" | "resource";
    text?: string;
    data?: string;
    mimeType?: string;
  }>;
  isError?: boolean;
}

/**
 * MCP Client for connecting to external MCP servers
 */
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

    // Connect to enabled servers
    for (const server of servers) {
      if (server.enabled) {
        try {
          await this.connectToServer(server);
        } catch (e) {
          logError(`Failed to connect to MCP server ${server.id}:`, e);
        }
      }
    }

    this.initialized = true;
    log(`MCP Client initialized with ${this.connections.size} connected servers`);
  }

  private loadServerConfigs(): MCPClientConfig[] {
    const servers: MCPClientConfig[] = [];

    // Load from preferences
    const serverIds = getPref("mcp.client.servers") as string || "";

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
          logError(`Failed to parse MCP server config for ${id}:`, e);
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

  /**
   * Connect to an MCP server
   */
  async connectToServer(config: MCPClientConfig): Promise<void> {
    log(`Connecting to MCP server: ${config.name} (${config.transport})`);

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

    // Initialize the connection
    await this.initializeConnection(config.id);

    // Load tools, resources, and prompts
    await this.loadServerCapabilities(config.id);
  }

  /**
   * Connect via stdio (subprocess)
   */
  private async connectStdio(config: MCPClientConfig): Promise<void> {
    try {
      // Note: Zotero doesn't have direct subprocess spawning
      // We need to use nsIProcess or a workaround

      const process = (Components.classes as any)["@mozilla.org/process/util;1"]
        .createInstance(Components.interfaces.nsIProcess);

      const args = config.args || [];

      // Initialize the process
      process.init(config.command!);

      // Store the process reference
      this.connections.set(config.id, {
        type: "stdio",
        process,
        config,
      });

      log(`Connected to ${config.name} via stdio`);
    } catch (e) {
      logError(`Failed to create stdio process for ${config.name}:`, e);

      // Fallback: Try to use a helper script or relay
      await this.connectViaRelay(config);
    }
  }

  /**
   * Connect via Server-Sent Events
   */
  private async connectSSE(config: MCPClientConfig): Promise<void> {
    if (!config.url) {
      throw new Error(`SSE transport requires URL for ${config.name}`);
    }

    try {
      // Establish SSE connection
      const response = await Zotero.HTTP.request("GET", config.url, {
        responseType: "text",
        headers: {
          Accept: "text/event-stream",
        },
      });

      this.connections.set(config.id, {
        type: "sse",
        url: config.url,
        config,
      });

      log(`Connected to ${config.name} via SSE`);
    } catch (e) {
      logError(`Failed to connect to ${config.name} via SSE:`, e);
      throw e;
    }
  }

  /**
   * Connect via HTTP
   */
  private async connectHTTP(config: MCPClientConfig): Promise<void> {
    if (!config.url) {
      throw new Error(`HTTP transport requires URL for ${config.name}`);
    }

    this.connections.set(config.id, {
      type: "http",
      url: config.url,
      config,
    });

    log(`Connected to ${config.name} via HTTP`);
  }

  /**
   * Connect via relay server (fallback for stdio)
   */
  private async connectViaRelay(config: MCPClientConfig): Promise<void> {
    const relayUrl = getPref("mcp.client.relayUrl") as string;

    if (!relayUrl) {
      throw new Error(`Cannot connect to ${config.name} without relay server`);
    }

    // Register the server with the relay
    await Zotero.HTTP.request("POST", `${relayUrl}/register`, {
      body: JSON.stringify({
        serverId: config.id,
        name: config.name,
        command: config.command,
        args: config.args,
        env: config.env,
      }),
      headers: {
        "Content-Type": "application/json",
      },
    });

    this.connections.set(config.id, {
      type: "relay",
      relayUrl,
      config,
    });

    log(`Connected to ${config.name} via relay`);
  }

  /**
   * Initialize MCP connection (handshake)
   */
  private async initializeConnection(serverId: string): Promise<void> {
    const connection = this.connections.get(serverId);
    if (!connection) return;

    // Send initialize request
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
          name: "zotero-claw",
          version: "0.1.0",
        },
      },
    };

    await this.sendRequest(serverId, initRequest);

    // Send initialized notification
    const initializedNotification = {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    };

    await this.sendRequest(serverId, initializedNotification);
  }

  /**
   * Load server capabilities (tools, resources, prompts)
   */
  private async loadServerCapabilities(serverId: string): Promise<void> {
    // Load tools
    const tools = await this.listTools(serverId);
    this.tools.set(serverId, tools);

    // Load resources
    const resources = await this.listResources(serverId);
    this.resources.set(serverId, resources);

    // Load prompts
    const prompts = await this.listPrompts(serverId);
    this.prompts.set(serverId, prompts);

    log(
      `Loaded ${tools.length} tools, ${resources.length} resources, ${prompts.length} prompts from ${serverId}`
    );
  }

  /**
   * List tools from a server
   */
  async listTools(serverId: string): Promise<MCPToolDefinition[]> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "tools/list",
    };

    const response = await this.sendRequest(serverId, request);
    return response.result?.tools || [];
  }

  /**
   * List resources from a server
   */
  async listResources(serverId: string): Promise<MCPResource[]> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "resources/list",
    };

    const response = await this.sendRequest(serverId, request);
    return response.result?.resources || [];
  }

  /**
   * List prompts from a server
   */
  async listPrompts(serverId: string): Promise<MCPPrompt[]> {
    const request = {
      jsonrpc: "2.0",
      id: this.getNextId(),
      method: "prompts/list",
    };

    const response = await this.sendRequest(serverId, request);
    return response.result?.prompts || [];
  }

  /**
   * Call a tool on an MCP server
   */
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

  /**
   * Read a resource from an MCP server
   */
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

  /**
   * Get a prompt from an MCP server
   */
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

  /**
   * Send a JSON-RPC request to an MCP server
   */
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
        },
      });

      return JSON.parse(response.responseText || "{}");
    }

    throw new Error(`Cannot send request to ${serverId}: unsupported transport`);
  }

  /**
   * Get all available tools from all connected servers
   */
  getAllTools(): Map<string, MCPToolDefinition[]> {
    return new Map(this.tools);
  }

  /**
   * Get all available resources from all connected servers
   */
  getAllResources(): Map<string, MCPResource[]> {
    return new Map(this.resources);
  }

  /**
   * Get all available prompts from all connected servers
   */
  getAllPrompts(): Map<string, MCPPrompt[]> {
    return new Map(this.prompts);
  }

  /**
   * Disconnect from an MCP server
   */
  async disconnect(serverId: string): Promise<void> {
    const connection = this.connections.get(serverId);
    if (!connection) return;

    // Send shutdown notification
    try {
      await this.sendRequest(serverId, {
        jsonrpc: "2.0",
        method: "shutdown",
      });
    } catch (e) {
      // Ignore errors during shutdown
    }

    this.connections.delete(serverId);
    this.tools.delete(serverId);
    this.resources.delete(serverId);
    this.prompts.delete(serverId);

    log(`Disconnected from MCP server: ${serverId}`);
  }

  /**
   * Disconnect all servers
   */
  async disconnectAll(): Promise<void> {
    const serverIds = Array.from(this.connections.keys());

    for (const serverId of serverIds) {
      await this.disconnect(serverId);
    }

    log(`Disconnected from all MCP servers`);
  }

  /**
   * Get next request ID
   */
  private nextId = 0;
  private getNextId(): number {
    return ++this.nextId;
  }

  /**
   * Get connection status
   */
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

// Singleton instance
const mcpClient = new MCPClient();

// Export
export default mcpClient;
export { MCPClient };
