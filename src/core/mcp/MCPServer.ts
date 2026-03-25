import type { MCPRequest, MCPResponse } from "../../types/mcp";
import { getMCPTools } from "./MCPTools";
import { executeSkill } from "../skill/builtin/registry";
import AgentEngine from "../agent/AgentEngine";
import SoulManager from "../soul/SoulManager";
import { getPref } from "../../utils/prefs";
import { log, logError } from "../../utils/logger";

/**
 * MCP (Model Context Protocol) Server.
 * Uses Mozilla's nsIServerSocket to create a local TCP server,
 * then parses HTTP requests for JSON-RPC 2.0.
 */
class MCPServer {
  private serverSocket: any = null;
  private running = false;
  private requestId = 0;

  async start(): Promise<void> {
    if (this.running) return;

    const port = getPref("mcp.port") || 45823;

    try {
      // Create TCP server using nsIServerSocket
      this.serverSocket = (Components.classes as any)[
        "@mozilla.org/network/server-socket;1"
      ].createInstance(Components.interfaces.nsIServerSocket);

      this.serverSocket.init(port, false, -1);
      this.serverSocket.asyncListen({
        onSocketAccepted: (
          _server: any,
          transport: any,
        ) => {
          this.handleConnection(transport);
        },
        onStopListening: (_server: any, _status: any) => {
          log("MCP Server stopped listening");
        },
      });

      this.running = true;
      log(`MCP Server started on port ${port}`);
    } catch (e) {
      logError(`Failed to start MCP Server on port ${port}:`, (e as Error));
      throw new Error(
        `Failed to start MCP Server: ${(e as Error).message || String(e)}`,
      );
    }
  }

    async stop(): Promise<void> {
    if (this.serverSocket) {
      this.serverSocket.close();
      this.serverSocket = null;
    }
    this.running = false;
    log("MCP Server stopped");
  }

  isRunning(): boolean {
    return this.running;
  }

  /**
   * Restart the server with a new port
   */
  async restart(newPort?: number): Promise<void> {
    const port = newPort || getPref("mcp.port") || 45823;
    await this.stop();
    // Update preference if new port provided
    if (newPort) {
      // setPref("mcp.port", newPort);
    }
    await this.start();
  }

  /**
   * Test if the server is responding
   */
  async testConnection(): Promise<boolean> {
    if (!this.running) return false;

    try {
      const port = getPref("mcp.port") || 45823;
      const response = await fetch(`http://localhost:${port}/health`, {
        method: "GET",
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Get server status information
   */
  getStatus(): { running: boolean; port: number } {
    return {
      running: this.running,
      port: getPref("mcp.port") || 45823,
    };
  }

  private handleConnection(transport: any): Promise<void> {
    return new Promise((resolve) => {
      try {
        const inputStream = transport.openInputStream(0, 0, 0);
        const outputStream = transport.openOutputStream(0, 0, 0);

        // Read the HTTP request
        const pump = (Components.classes as any)[
          "@mozilla.org/network/input-stream-pump;1"
        ].createInstance(Components.interfaces.nsIInputStreamPump);
        pump.init(inputStream, -1, -1, 0, 0, false);

        const observer = {
          onStartRequest: () => {},
          onStopRequest: (
            _request: any,
            _status: any,
          ) => {
            try {
              // Read all available data
              const available = inputStream.available();
              if (available > 0) {
                const scriptableStream = (Components.classes as any)[
                  "@mozilla.org/scriptableinputstream;1"
                ].createInstance(
                  Components.interfaces.nsIScriptableInputStream,
                );
                scriptableStream.init(inputStream);
                const rawData = scriptableStream.read(available);

                // Parse HTTP request
                const response = this.handleHttpRequest(rawData);
                this.sendHttpResponse(outputStream, response);
              }
            } catch (e) {
              logError("MCP connection handler error:", e);
            } finally {
              try {
                inputStream.close();
                outputStream.close();
              } catch {}
              resolve();
            }
          },
          onDataAvailable: (
            _request: any,
            _context: any,
            _inputStream: any,
            _offset: number,
            _count: number,
          ) => {
            // Data is read in onStopRequest
          },
        };

        pump.asyncRead(observer, null);
      } catch (e) {
        logError("MCP connection setup error:", e);
        resolve();
      }
    });
  }

  private handleHttpRequest(rawData: string): string {
    try {
      // Parse HTTP request body (after \r\n\r\n)
      const bodyMatch = rawData.match(/\r\n\r\n([\s\S]*)$/);
      if (!bodyMatch) {
        return this.jsonResponse({
          jsonrpc: "2.0",
          id: 0,
          error: { code: -32700, message: "Parse error: empty body" },
        });
      }

      const body = bodyMatch[1].trim();
      const request: MCPRequest = JSON.parse(body);

      log(`MCP request: ${request.method}`);

      const response = this.handleMCPRequest(request);
      return this.jsonResponse(response);
    } catch (e: any) {
      logError("MCP request parse error:", e);
      return this.jsonResponse({
        jsonrpc: "2.0",
        id: 0,
        error: {
          code: -32700,
          message: `Parse error: ${(e as Error).message || String(e)}`,
        },
      });
    }
  }

  private handleMCPRequest(request: MCPRequest): MCPResponse {
    switch (request.method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id: request.id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: {
              tools: {},
            },
            serverInfo: {
              name: "zotero-claw",
              version: "0.1.0",
            },
          },
        };

      case "tools/list":
        return {
          jsonrpc: "2.0",
          id: request.id,
          result: { tools: getMCPTools() },
        };

      case "tools/call": {
        const toolName = request.params?.name;
        const args = request.params?.arguments || {};

        const result = this.executeTool(toolName, args);
        return {
          jsonrpc: "2.0",
          id: request.id,
          result: {
            content: [
              {
                type: "text",
                text: typeof result === "string" ? result : JSON.stringify(result, null, 2),
              },
            ],
          },
        };
      }

      default:
        return {
          jsonrpc: "2.0",
          id: request.id,
          error: {
            code: -32601,
            message: `Method not found: ${request.method}`,
          },
        };
    }
  }

  private async executeTool(
    name: string,
    args: Record<string, any>,
  ): Promise<any> {
    switch (name) {
      case "search_items":
        return await executeSkill.searchItems({
          query: args.query,
          maxResults: args.max_results,
        });

      case "get_item":
        return await executeSkill.getItem({ itemId: args.item_id });

      case "get_notes":
        return await executeSkill.getNotes({ itemId: args.item_id });

      case "get_annotations":
        return await executeSkill.getAnnotations({ itemId: args.item_id });

      case "list_collections": {
        const collections = await Zotero.DB.queryAsync("SELECT collectionID FROM collections") || [];
        const result = [];
        for (const row of collections) {
          const c = await Zotero.Collections.getAsync(row.collectionID);
          if (c) {
            result.push({
              id: c.id,
              name: c.name,
              parent: c.parentID,
              numItems: c.getChildItems().length,
            });
          }
        }
        return result;
      }

      case "ask_claw":
        return await AgentEngine.execute({
          message: args.message,
          soulId: args.soul_id,
        });

      default:
        return { error: `Unknown tool: ${name}` };
    }
  }

  private jsonResponse(data: MCPResponse): string {
    const body = JSON.stringify(data);
    return [
      "HTTP/1.1 200 OK",
      "Content-Type: application/json",
      "Access-Control-Allow-Origin: *",
      "Access-Control-Allow-Methods: POST, OPTIONS",
      "Access-Control-Allow-Headers: Content-Type",
      `Content-Length: ${Buffer.byteLength(body, "utf-8")}`,
      "",
      body,
    ].join("\r\n");
  }

  private sendHttpResponse(outputStream: any, response: string): void {
    try {
      const stream = (Components.classes as any)[
        "@mozilla.org/io/string-input-stream;1"
      ].createInstance(Components.interfaces.nsIStringInputStream);
      stream.setData(response, response.length);
      outputStream.write(stream, response.length);
      outputStream.flush();
    } catch (e) {
      logError("MCP send response error:", e);
    }
  }
}

export default new MCPServer();
