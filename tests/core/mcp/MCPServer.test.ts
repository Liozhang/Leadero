/**
 * Unit tests for MCPServer — JSON-RPC dispatch, tool gating, serialization.
 * Sockets/XPCOM are not exercised here; the connection layer is tested via
 * the HTTP parsing helpers and the dispatch logic directly.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

/* ---- global stubs (hoisted above module imports) ---- */
vi.hoisted(() => {
  (globalThis as any).Components = {
    classes: {
      // Minimal nsIServerSocket stub so start() can bind in tests.
      "@mozilla.org/network/server-socket;1": {
        createInstance: () => ({
          init: () => {},
          asyncListen: () => {},
          close: () => {},
        }),
      },
    },
    interfaces: {},
    results: {},
  };
  (globalThis as any).Zotero = { debug: () => {} };
});

const WRITE_TOOLS = new Set([
  "create-note",
  "delete-item",
  "execute-code",
  "reset-data",
]);
const fakeTools = new Map<string, any>();

vi.mock("../../../src/core/tool/ToolManager", () => ({
  default: {
    listTools: () => [...fakeTools.values()],
    getTool: (id: string) => fakeTools.get(id),
    executeToolCall: async (call: any, _sid: string) => {
      callLog.push(call.function.name);
      const args = JSON.parse(call.function.arguments);
      if (args?.boom) return { success: false, data: null, error: "boom" };
      return { success: true, data: { echo: args, name: call.function.name } };
    },
  },
  ToolManager: {
    isWriteTool: (id: string) => WRITE_TOOLS.has(id),
  },
}));

vi.mock("../../../src/utils/prefs", () => ({
  getPref: (key: string) => {
    if (key === "mcp.server.port") return 23124;
    if (key === "mcp.server.allowWrite") return false;
    if (key === "mcp.server.token") return "test-token";
    return undefined;
  },
  setPref: () => {},
}));

vi.mock("../../../src/core/agent/toolExecutor", () => ({
  truncateToolResult: (s: string) => s,
}));

const callLog: string[] = [];

import {
  MCPServer,
  findHeaderEnd,
  parseRequestHead,
} from "../../../src/core/mcp/MCPServer";

function makeTool(id: string, write = false, params: any[] = []) {
  if (write && !WRITE_TOOLS.has(id)) WRITE_TOOLS.add(id);
  return {
    id,
    name: id,
    description: `desc ${id}`,
    category: "read",
    parameters: params,
    handler: "h",
    isPreset: true,
    createdAt: 0,
    updatedAt: 0,
  };
}

async function rpc(
  server: MCPServer,
  method: string,
  params?: any,
  id: any = 1,
) {
  return (server as any).dispatchRpc({ jsonrpc: "2.0", id, method, params });
}

describe("MCPServer dispatch", () => {
  let server: MCPServer;

  beforeEach(() => {
    fakeTools.clear();
    callLog.length = 0;
    server = new MCPServer();
  });

  it("initialize echoes the client protocolVersion and advertises tools", async () => {
    const res = await rpc(server, "initialize", {
      protocolVersion: "2024-11-05",
    });
    expect(res.result.protocolVersion).toBe("2024-11-05");
    expect(res.result.capabilities.tools).toBeDefined();
    expect(res.result.serverInfo.name).toBe("leadero");
  });

  it("initialize falls back to a supported version for garbage input", async () => {
    const res = await rpc(server, "initialize", { protocolVersion: 42 });
    expect(typeof res.result.protocolVersion).toBe("string");
  });

  it("tools/list hides write tools in read-only mode", async () => {
    fakeTools.set("get-item", makeTool("get-item"));
    fakeTools.set("create-note", makeTool("create-note", true));
    fakeTools.set("execute-code", makeTool("execute-code", true));
    const res = await rpc(server, "tools/list");
    const names = res.result.tools.map((t: any) => t.name);
    expect(names).toContain("get-item");
    expect(names).not.toContain("create-note");
    expect(names).not.toContain("execute-code");
  });

  it("converts ToolParameter[] to a JSON schema", async () => {
    fakeTools.set(
      "get-item",
      makeTool("get-item", false, [
        { name: "itemId", type: "number", description: "id", required: true },
        { name: "verbose", type: "boolean", description: "v", required: false },
      ]),
    );
    const res = await rpc(server, "tools/list");
    const schema = res.result.tools[0].inputSchema;
    expect(schema.type).toBe("object");
    expect(schema.properties.itemId.type).toBe("number");
    expect(schema.required).toEqual(["itemId"]);
  });

  it("rejects write tools with an honest error in read-only mode", async () => {
    fakeTools.set("create-note", makeTool("create-note", true));
    const res = await rpc(server, "tools/call", {
      name: "create-note",
      arguments: {},
    });
    expect(res.result.isError).toBe(true);
    expect(res.result.content[0].text).toMatch(/read-only/);
    expect(callLog).toHaveLength(0);
  });

  it("always denies execute-code and reset-data even with allowWrite", async () => {
    fakeTools.set("execute-code", makeTool("execute-code", true));
    (server as any).allowWrite = true;
    const res = await rpc(server, "tools/call", {
      name: "execute-code",
      arguments: {},
    });
    expect(res.result.isError).toBe(true);
    expect(callLog).toHaveLength(0);
  });

  it("executes read tools and wraps data as MCP content", async () => {
    fakeTools.set("get-item", makeTool("get-item"));
    const res = await rpc(server, "tools/call", {
      name: "get-item",
      arguments: { itemId: 7 },
    });
    expect(res.result.isError).toBe(false);
    const parsed = JSON.parse(res.result.content[0].text);
    expect(parsed.name).toBe("get-item");
    expect(parsed.echo.itemId).toBe(7);
    expect(callLog).toEqual(["get-item"]);
  });

  it("maps tool failures to isError results", async () => {
    fakeTools.set("get-item", makeTool("get-item"));
    const res = await rpc(server, "tools/call", {
      name: "get-item",
      arguments: { boom: true },
    });
    expect(res.result.isError).toBe(true);
    expect(res.result.content[0].text).toContain("boom");
  });

  it("rejects unknown methods with -32601", async () => {
    const res = await rpc(server, "resources/read");
    expect(res.error.code).toBe(-32601);
  });

  it("treats notifications as 202-worthy (no result)", async () => {
    const res = await rpc(server, "notifications/initialized", {});
    expect(res.notification).toBe(true);
  });

  it("serializes concurrent tools/call invocations", async () => {
    fakeTools.set("get-item", makeTool("get-item"));
    const calls = Array.from({ length: 5 }, (_, i) =>
      rpc(server, "tools/call", { name: "get-item", arguments: { i } }, i + 1),
    );
    await Promise.all(calls);
    expect(callLog.length).toBe(5);
  });

  it("refuses new work after destroy()", async () => {
    fakeTools.set("get-item", makeTool("get-item"));
    await server.destroy();
    await expect(
      rpc(server, "tools/call", { name: "get-item", arguments: {} }),
    ).rejects.toThrow(/shutting down|destroyed/i);
  });

  it("allows restart after destroy() (plugin disable→enable cycle)", async () => {
    fakeTools.set("get-item", makeTool("get-item"));
    await server.destroy();
    await expect(
      rpc(server, "tools/call", { name: "get-item", arguments: {} }),
    ).rejects.toThrow();
    // Zotero does not restart the process on plugin re-enable — start() must
    // clear the destroy latch instead of throwing forever.
    await server.start();
    expect(server.isRunning).toBe(true);
    const res = await rpc(server, "tools/call", {
      name: "get-item",
      arguments: { itemId: 1 },
    });
    expect(res.result.isError).toBe(false);
    await server.destroy();
  });
});

describe("HTTP request parsing helpers", () => {
  it("findHeaderEnd locates CRLFCRLF", () => {
    const raw = new TextEncoder().encode(
      "POST / HTTP/1.1\r\nHost: x\r\n\r\nbody",
    );
    expect(findHeaderEnd(raw)).toBe("POST / HTTP/1.1\r\nHost: x".length);
    expect(findHeaderEnd(new TextEncoder().encode("no headers"))).toBe(-1);
  });

  it("parseRequestHead lowercases header names", () => {
    const parsed = parseRequestHead(
      "POST /mcp HTTP/1.1\r\nAuthorization: Bearer t\r\nContent-Length: 2",
    );
    expect(parsed!.method).toBe("POST");
    expect(parsed!.path).toBe("/mcp");
    expect(parsed!.headers["authorization"]).toBe("Bearer t");
    expect(parsed!.headers["content-length"]).toBe("2");
  });

  it("returns null for a malformed request line", () => {
    expect(parseRequestHead("garbage\r\n")).toBeNull();
  });
});
