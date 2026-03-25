/**
 * MCP Server Installer and Manager
 *
 * Manages installation, configuration, and lifecycle of MCP servers.
 * Supports npm-based MCP servers from the official MCP registry.
 *
 * Official MCP Servers: https://github.com/modelcontextprotocol/servers
 */

import { log, logError } from "../../utils/logger";
import { getPref, setPref, setPrefDynamic, getPrefDynamic } from "../../utils/prefs";
import httpStreamingManager from "../../http/HTTPStreaming";

/**
 * MCP Server metadata from registry
 */
interface MCPServerInfo {
  id: string;
  name: string;
  description: string;
  author: string;
  repository: string;
  npmPackage: string;
  transport: "stdio" | "sse";
  requiresEnv?: string[];
  homepage?: string;
  category?: string;
  tags?: string[];
}

/**
 * MCP Server installation status
 */
interface MCPServerStatus {
  installed: boolean;
  enabled: boolean;
  version?: string;
  tools?: number;
  resources?: number;
  prompts?: number;
  lastError?: string;
}

/**
 * MCP Installer Manager
 */
class MCPInstaller {
  private registryUrl = "https://registry.npmjs.org";
  private officialServers = "https://raw.githubusercontent.com/modelcontextprotocol/servers/main/registry.json";
  private cache = new Map<string, MCPServerInfo>();
  private cacheExpiry = 3600000; // 1 hour
  private lastCacheUpdate = 0;

  /**
   * Get available MCP servers from registry
   */
  async getAvailableServers(): Promise<MCPServerInfo[]> {
    const now = Date.now();

    // Return cached data if still fresh
    if (this.cache.size > 0 && now - this.lastCacheUpdate < this.cacheExpiry) {
      return Array.from(this.cache.values());
    }

    try {
      // Fetch official MCP servers registry
      const response = await Zotero.HTTP.request("GET", this.officialServers, {
        responseType: "json",
        timeout: 15000,
      });

      const servers = response.response as any[];

      this.cache.clear();

      for (const server of servers) {
        const info: MCPServerInfo = {
          id: server.name || server.npmPackage,
          name: server.displayName || server.name,
          description: server.description || "",
          author: server.author || "",
          repository: server.repository || "",
          npmPackage: server.npmPackage,
          transport: server.transport || "stdio",
          requiresEnv: server.env || [],
          homepage: server.homepage,
          category: server.category,
          tags: server.tags,
        };

        this.cache.set(info.id, info);
      }

      this.lastCacheUpdate = now;

      log(`Loaded ${this.cache.size} MCP servers from registry`);
      return Array.from(this.cache.values());
    } catch (e) {
      logError("Failed to fetch MCP server registry:", e);

      // Return cached data even if expired
      if (this.cache.size > 0) {
        return Array.from(this.cache.values());
      }

      // Fallback to hardcoded list
      return this.getBuiltinServers();
    }
  }

  /**
   * Get built-in MCP servers (fallback)
   */
  private getBuiltinServers(): MCPServerInfo[] {
    return [
      {
        id: "filesystem",
        name: "Filesystem",
        description: "Read and write files on the local filesystem",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-filesystem",
        transport: "stdio",
        category: " filesystem",
        tags: ["local", "files"],
      },
      {
        id: "github",
        name: "GitHub",
        description: "Search and manage GitHub repositories, issues, and pull requests",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-github",
        transport: "stdio",
        requiresEnv: ["GITHUB_TOKEN"],
        category: "development",
        tags: ["github", "git"],
      },
      {
        id: "postgres",
        name: "PostgreSQL",
        description: "Query PostgreSQL databases",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-postgres",
        transport: "stdio",
        category: "database",
        tags: ["database", "sql"],
      },
      {
        id: "sqlite",
        name: "SQLite",
        description: "Query SQLite databases",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-sqlite",
        transport: "stdio",
        category: "database",
        tags: ["database", "sql"],
      },
      {
        id: "brave-search",
        name: "Brave Search",
        description: "Search the web using Brave Search API",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-brave-search",
        transport: "stdio",
        requiresEnv: ["BRAVE_API_KEY"],
        category: "search",
        tags: ["search", "web"],
      },
      {
        id: "fetch",
        name: "Fetch",
        description: "Fetch web pages and extract content",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-fetch",
        transport: "stdio",
        category: "web",
        tags: ["fetch", "scraping"],
      },
      {
        id: "memory",
        name: "Memory",
        description: "Persist and recall information across sessions",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-memory",
        transport: "stdio",
        category: "memory",
        tags: ["memory", "storage"],
      },
      {
        id: "sequential-thinking",
        name: "Sequential Thinking",
        description: "Guide models through step-by-step reasoning",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-sequential-thinking",
        transport: "stdio",
        category: "reasoning",
        tags: ["ai", "reasoning"],
      },
      {
        id: "puppeteer",
        name: "Puppeteer",
        description: "Automate and interact with web browsers",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-puppeteer",
        transport: "stdio",
        category: "browser",
        tags: ["browser", "automation"],
      },
      {
        id: "exa",
        name: "Exa",
        description: "AI-powered search with semantic understanding",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-exa",
        transport: "stdio",
        requiresEnv: ["EXA_API_KEY"],
        category: "search",
        tags: ["search", "ai"],
      },
      {
        id: "google-maps",
        name: "Google Maps",
        description: "Search for places, get directions, and maps",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-google-maps",
        transport: "stdio",
        requiresEnv: ["GOOGLE_MAPS_API_KEY"],
        category: "location",
        tags: ["maps", "location"],
      },
      {
        id: "slack",
        name: "Slack",
        description: "Interact with Slack workspaces",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-slack",
        transport: "stdio",
        requiresEnv: ["SLACK_TOKEN"],
        category: "communication",
        tags: ["slack", "chat"],
      },
      {
        id: "azure",
        name: "Azure OpenAI Services",
        description: "Access Azure OpenAI services and resources",
        author: "ModelContextProtocol",
        repository: "https://github.com/modelcontextprotocol/servers",
        npmPackage: "@modelcontextprotocol/server-azure",
        transport: "stdio",
        requiresEnv: ["AZURE_API_KEY"],
        category: "ai",
        tags: ["azure", "openai", "ai"],
      },
    ];
  }

  /**
   * Search for MCP servers
   */
  async searchServers(query: string): Promise<MCPServerInfo[]> {
    const allServers = await this.getAvailableServers();
    const lowerQuery = query.toLowerCase();

    return allServers.filter(
      (server) =>
        server.name.toLowerCase().includes(lowerQuery) ||
        server.description.toLowerCase().includes(lowerQuery) ||
        server.tags?.some((tag) => tag.toLowerCase().includes(lowerQuery))
    );
  }

  /**
   * Get server by ID
   */
  async getServer(serverId: string): Promise<MCPServerInfo | undefined> {
    const servers = await this.getAvailableServers();
    return servers.find((s) => s.id === serverId);
  }

  /**
   * Get installation status of a server
   */
  getServerStatus(serverId: string): MCPServerStatus {
    const config = getPrefDynamic(`mcp.client.server.${serverId}`) as string;

    if (!config) {
      return { installed: false, enabled: false };
    }

    try {
      const parsed = JSON.parse(config);
      return {
        installed: true,
        enabled: parsed.enabled || false,
        version: parsed.version,
        lastError: parsed.lastError,
      };
    } catch {
      return { installed: false, enabled: false };
    }
  }

  /**
   * Get all installed servers
   */
  getInstalledServers(): Map<string, MCPServerStatus> {
    const servers = new Map<string, MCPServerStatus>();
    const serverIds = getPref("mcp.client.servers") as string || "";

    if (!serverIds) return servers;

    const ids = serverIds.split(",").map((s) => s.trim());

    for (const id of ids) {
      servers.set(id, this.getServerStatus(id));
    }

    return servers;
  }

  /**
   * Install an MCP server
   */
  async installServer(
    serverId: string,
    config: {
      allowedPaths?: string[];
      env?: Record<string, string>;
    } = {}
  ): Promise<boolean> {
    const server = await this.getServer(serverId);
    if (!server) {
      throw new Error(`Server not found: ${serverId}`);
    }

    try {
      // Check if npm is available
      const npmAvailable = await this.checkNpmAvailable();
      if (!npmAvailable) {
        throw new Error("npm is not available. Please install Node.js and npm.");
      }

      // Install the npm package globally
      log(`Installing MCP server: ${server.npmPackage}`);

      const installCmd = this.getNpmCommand();
      const args = ["install", "-g", server.npmPackage];

      // Execute installation
      const result = await this.executeCommand(installCmd, args);

      if (result.exitCode !== 0) {
        throw new Error(`Installation failed: ${result.stderr}`);
      }

      // Create server configuration
      const serverConfig: any = {
        id: serverId,
        name: server.name,
        transport: server.transport,
        command: this.getServerCommand(server.npmPackage),
        args: this.getServerArgs(serverId, config),
        env: { ...server.requiresEnv, ...config.env },
        enabled: false, // Disabled by default
        version: await this.getInstalledVersion(server.npmPackage),
        installedAt: Date.now(),
      };

      // Save configuration
      setPrefDynamic(`mcp.client.server.${serverId}`, JSON.stringify(serverConfig));

      // Add to servers list
      await this.addServerToList(serverId);

      log(`Successfully installed MCP server: ${server.name}`);
      return true;
    } catch (e) {
      logError(`Failed to install MCP server ${serverId}:`, e);

      // Save error status
      const errorConfig = {
        id: serverId,
        name: server.name,
        lastError: (e as Error).message,
        enabled: false,
      };
      setPrefDynamic(`mcp.client.server.${serverId}`, JSON.stringify(errorConfig));

      return false;
    }
  }

  /**
   * Uninstall an MCP server
   */
  async uninstallServer(serverId: string): Promise<boolean> {
    try {
      const config = getPrefDynamic(`mcp.client.server.${serverId}`) as string;
      if (!config) {
        log(`Server ${serverId} is not installed`);
        return false;
      }

      const parsed = JSON.parse(config);

      // Uninstall the npm package
      if (parsed.npmPackage) {
        const npmCmd = this.getNpmCommand();
        await this.executeCommand(npmCmd, ["uninstall", "-g", parsed.npmPackage]);
      }

      // Remove configuration
      setPrefDynamic(`mcp.client.server.${serverId}`, "");

      // Remove from servers list
      await this.removeServerFromList(serverId);

      log(`Uninstalled MCP server: ${serverId}`);
      return true;
    } catch (e) {
      logError(`Failed to uninstall MCP server ${serverId}:`, e);
      return false;
    }
  }

  /**
   * Enable an MCP server
   */
  async enableServer(serverId: string): Promise<boolean> {
    try {
      const config = getPrefDynamic(`mcp.client.server.${serverId}`) as string;
      if (!config) {
        log(`Server ${serverId} is not installed`);
        return false;
      }

      const parsed = JSON.parse(config);
      parsed.enabled = true;
      parsed.lastError = undefined;

      setPrefDynamic(`mcp.client.server.${serverId}`, JSON.stringify(parsed));

      log(`Enabled MCP server: ${serverId}`);
      return true;
    } catch (e) {
      logError(`Failed to enable MCP server ${serverId}:`, e);
      return false;
    }
  }

  /**
   * Disable an MCP server
   */
  async disableServer(serverId: string): Promise<boolean> {
    try {
      const config = getPrefDynamic(`mcp.client.server.${serverId}`) as string;
      if (!config) {
        return false;
      }

      const parsed = JSON.parse(config);
      parsed.enabled = false;

      setPrefDynamic(`mcp.client.server.${serverId}`, JSON.stringify(parsed));

      log(`Disabled MCP server: ${serverId}`);
      return true;
    } catch (e) {
      logError(`Failed to disable MCP server ${serverId}:`, e);
      return false;
    }
  }

  /**
   * Update server configuration
   */
  async updateServerConfig(
    serverId: string,
    config: {
      env?: Record<string, string>;
      allowedPaths?: string[];
      args?: string[];
    }
  ): Promise<boolean> {
    try {
      const currentConfig = getPrefDynamic(`mcp.client.server.${serverId}`) as string;
      if (!currentConfig) {
        throw new Error(`Server ${serverId} not found`);
      }

      const parsed = JSON.parse(currentConfig);

      if (config.env) {
        parsed.env = { ...parsed.env, ...config.env };
      }
      if (config.allowedPaths) {
        parsed.allowedPaths = config.allowedPaths;
      }
      if (config.args) {
        parsed.args = config.args;
      }

      setPrefDynamic(`mcp.client.server.${serverId}`, JSON.stringify(parsed));

      log(`Updated configuration for MCP server: ${serverId}`);
      return true;
    } catch (e) {
      logError(`Failed to update config for MCP server ${serverId}:`, e);
      return false;
    }
  }

  /**
   * Check if npm is available
   */
  private async checkNpmAvailable(): Promise<boolean> {
    try {
      const result = await this.executeCommand(this.getNpmCommand(), ["--version"]);
      return result.exitCode === 0;
    } catch {
      return false;
    }
  }

  /**
   * Get npm command for current platform
   */
  private getNpmCommand(): string {
    const platform = (navigator.platform || "").toLowerCase();

    if (platform.includes("win")) {
      return "npm.cmd";
    }

    return "npm";
  }

  /**
   * Get server command
   */
  private getServerCommand(npmPackage: string): string {
    const platform = (navigator.platform || "").toLowerCase();

    if (platform.includes("win")) {
      return "npx.cmd";
    }

    return "npx";
  }

  /**
   * Get server arguments
   */
  private getServerArgs(
    serverId: string,
    config: { allowedPaths?: string[] }
  ): string[] {
    const args: string[] = ["-y"];

    // Add package name
    const npmPackage = `@modelcontextprotocol/server-${serverId}`;
    args.push(npmPackage);

    // Add allowed paths for filesystem server
    if (serverId === "filesystem" && config.allowedPaths) {
      args.push(...config.allowedPaths);
    }

    return args;
  }

  /**
   * Get installed package version
   */
  private async getInstalledVersion(packageName: string): Promise<string> {
    try {
      const result = await this.executeCommand(this.getNpmCommand(), [
        "list",
        "-g",
        "--json",
        packageName,
      ]);

      if (result.exitCode === 0) {
        const data = JSON.parse(result.stdout);
        if (data.dependencies && data.dependencies[packageName]) {
          return data.dependencies[packageName].version;
        }
      }

      return "unknown";
    } catch {
      return "unknown";
    }
  }

  /**
   * Execute a command (platform-specific)
   */
  private async executeCommand(
    command: string,
    args: string[]
  ): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
      try {
        const process = (Components.classes as any)[
          "@mozilla.org/process/util;1"
        ].createInstance(Components.interfaces.nsIProcess);

        // Create argument array
        const argArray = args.map((arg) => arg);

        // Initialize process
        process.init(command);

        // Create output streams
        const stdout: string[] = [];
        const stderr: string[] = [];

        // Run process
        process.runw(
          true,  // blocking
          argArray,
          argArray.length,
          null,
          {
            // stdout observer
            onData: (data: string) => {
              stdout.push(data);
            },
          },
          {
            // stderr observer
            onData: (data: string) => {
              stderr.push(data);
            },
          }
        );

        resolve({
          exitCode: process.exitValue || 0,
          stdout: stdout.join(""),
          stderr: stderr.join(""),
        });
      } catch (e) {
        // Return error status
        resolve({
          exitCode: -1,
          stdout: "",
          stderr: (e as Error).message || String(e),
        });
      }
    });
  }

  /**
   * Add server to the list
   */
  private async addServerToList(serverId: string): Promise<void> {
    const servers = getPref("mcp.client.servers") as string || "";
    const ids = servers ? servers.split(",").map((s) => s.trim()) : [];

    if (!ids.includes(serverId)) {
      ids.push(serverId);
      setPref("mcp.client.servers", ids.join(","));
    }
  }

  /**
   * Remove server from the list
   */
  private async removeServerFromList(serverId: string): Promise<void> {
    const servers = getPref("mcp.client.servers") as string || "";
    const ids = servers ? servers.split(",").map((s) => s.trim()) : [];

    const filtered = ids.filter((id) => id !== serverId);
    setPref("mcp.client.servers", filtered.join(","));
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.cache.clear();
    this.lastCacheUpdate = 0;
    log("MCP server registry cache cleared");
  }
}

// Singleton instance
const mcpInstaller = new MCPInstaller();

// Export
export default mcpInstaller;
export { MCPInstaller };
