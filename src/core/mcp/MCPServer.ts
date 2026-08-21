/**
 * MCPServer — expose Leadero's tool pool over MCP (streamable HTTP).
 *
 * Lets external AI agents (Claude Code, Codex, Cursor, Cherry Studio, …)
 * search and operate the user's Zotero library through Leadero's ~200 built-in
 * tools, using the same ToolManager execution path as the internal agent.
 *
 * Design (audited 2026-08, see plan review):
 *  - Transport: nsIServerSocket bound to 127.0.0.1 only (first in-process
 *    HTTP server in this codebase). Minimal HTTP/1.1: Content-Length bodies
 *    only, `Connection: close` per request, chunked requests rejected (501).
 *  - Auth: Bearer PSK from pref `mcp.server.token` (auto-generated on first
 *    start). Constant-time-ish compare. GET /health is unauthenticated but
 *    leaks nothing beyond liveness.
 *  - Protocol: MCP streamable HTTP — POST JSON-RPC 2.0. `initialize` echoes
 *    the client's protocolVersion and mints an Mcp-Session-Id header (Claude
 *    Code compat). Notifications get 202 with an empty body. Plain JSON
 *    responses (no SSE framing) — accepted by current clients.
 *  - Execution is SERIALIZED (a single promise chain). ToolManager's AI
 *    provider switch (registry.setActive) mutates global state per call;
 *    concurrency would corrupt it. Serial execution also de-dupes the
 *    tool-result cache stampede. The chain is checked on every entry so
 *    destroy() rejects new work quickly.
 *  - Write gate (deterministic, NEVER reaches PermissionManager's blocking
 *    dialogs): write tools are rejected unless pref `mcp.server.allowWrite`
 *    is explicitly enabled; `execute-code`/`reset-data` are always denied.
 *    "Dry-run" here means honest rejection, not per-tool preview.
 *  - Results are truncated via the agent-layer helper regardless of caller,
 *    so a full-text tool can't ship megabytes over the wire.
 *  - Lifecycle: servicesInit starts it (pref-gated + ToolManager health);
 *    shutdownSequence destroys it FIRST (abort new work, settle in-flight
 *    with a 2s cap, then close the socket) — Zotero plugin disable/enable
 *    does not restart the process.
 *
 * @module core/mcp/MCPServer
 */

import { getPref, setPref } from "../../utils/prefs";
import toolManager, { ToolManager } from "../tool/ToolManager";
import { truncateToolResult } from "../agent/toolExecutor";
import type { ToolConfig, ToolParameter } from "../../types/tool";

const Cc = (Components as any).classes;
const Ci = (Components as any).interfaces;
const Cr = (Components as any).results;

const DEFAULT_PORT = 23124; // avoid 23120 (zotero-mcp convention) & 23119 (connector)
const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB request cap
const MAX_CONNECTIONS = 8; // concurrent accepted connections
const SHUTDOWN_SETTLE_MS = 2000;
const SUPPORTED_PROTOCOL_FALLBACK = "2025-03-26";

/** Tools never exposed over MCP regardless of allowWrite. */
const MCP_ALWAYS_DENY = new Set(["execute-code", "reset-data"]);

interface JsonRpcRequest {
  jsonrpc: string;
  id?: number | string;
  method: string;
  params?: any;
}

interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
}

interface HttpResponse {
  status: number;
  reason: string;
  headers: Record<string, string>;
  body: string;
}

function generateToken(): string {
  const gen = Cc["@mozilla.org/uuid-generator;1"].getService(
    Ci.nsIUUIDGenerator,
  );
  return (gen.generateUUID().toString() + gen.generateUUID().toString())
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 64);
}

/** Length-safe, branch-free-ish comparison (best-effort constant time). */
function tokensEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function newSessionId(): string {
  return Cc["@mozilla.org/uuid-generator;1"]
    .getService(Ci.nsIUUIDGenerator)
    .generateUUID()
    .toString()
    .replace(/[{}]/g, "");
}

function mapParamType(type: string): string {
  switch (type) {
    case "number":
    case "integer":
      return "number";
    case "boolean":
      return "boolean";
    case "array":
      return "array";
    case "object":
      return "object";
    default:
      return "string";
  }
}

function paramsToJsonSchema(
  params: ToolParameter[] | undefined,
): Record<string, any> {
  const properties: Record<string, any> = {};
  const required: string[] = [];
  for (const p of params ?? []) {
    const prop: Record<string, any> = {
      type: mapParamType(p.type),
      description: p.description || "",
    };
    if (p.enum) prop.enum = p.enum;
    if (p.items) prop.items = p.items;
    if (p.minimum !== undefined) prop.minimum = p.minimum;
    if (p.maximum !== undefined) prop.maximum = p.maximum;
    properties[p.name] = prop;
    if (p.required) required.push(p.name);
  }
  return { type: "object", properties, required };
}

export class MCPServer {
  private static instance: MCPServer | null = null;

  static getInstance(): MCPServer {
    if (!MCPServer.instance) MCPServer.instance = new MCPServer();
    return MCPServer.instance;
  }

  private socket: any = null;
  private port = DEFAULT_PORT;
  private token = "";
  private allowWrite = false;
  private running = false;
  private destroyed = false;
  /** Serial execution chain — see class doc (provider-state safety). */
  private execChain: Promise<unknown> = Promise.resolve();
  private inflight = new Set<Promise<unknown>>();
  private toolListCache: McpToolInfo[] | null = null;
  private activeConnections = 0;

  get isRunning(): boolean {
    return this.running;
  }

  getPort(): number {
    return this.port;
  }

  /** Current PSK (for prefs UI display). */
  getToken(): string {
    return this.token;
  }

  async start(): Promise<void> {
    if (this.running) return;
    // Zotero plugin disable→enable does NOT restart the process, so this
    // singleton (and its destroy latch) survives. A fresh start() means the
    // user re-enabled the plugin/pref — clear the latch instead of throwing,
    // otherwise the server stays dead until a full Zotero restart.
    this.destroyed = false;

    // Health gate: a server with no callable tools is worse than no server.
    if (toolManager.listTools().length === 0) {
      throw new Error(
        "ToolManager not initialized — refusing to start MCPServer",
      );
    }

    this.port = Number(getPref("mcp.server.port")) || DEFAULT_PORT;
    this.allowWrite = getPref("mcp.server.allowWrite") === true;
    this.token = String(getPref("mcp.server.token") || "");
    if (!this.token) {
      this.token = generateToken();
      setPref("mcp.server.token", this.token);
    }
    this.toolListCache = null; // rebuild with fresh allowWrite

    // Bind with retry — a fast disable→enable cycle can hit TIME_WAIT on Windows.
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const socket = Cc[
          "@mozilla.org/network/server-socket;1"
        ].createInstance(Ci.nsIServerSocket);
        socket.init(this.port, /* loopbackOnly */ true, /* backlog */ -1);
        socket.asyncListen({
          onSocketAccepted: (_server: any, transport: any) => {
            try {
              this.handleConnection(transport);
            } catch (e) {
              Zotero.debug("[Leadero] MCP connection handling failed: " + e);
            }
          },
          onStopListening: () => {
            /* socket closed — nothing to do */
          },
        });
        this.socket = socket;
        this.running = true;
        Zotero.debug(
          `[Leadero] MCP server listening on 127.0.0.1:${this.port} ` +
            `(write ${this.allowWrite ? "ENABLED" : "disabled (read-only)"})`,
        );
        return;
      } catch (e) {
        lastError = e;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    throw new Error(
      `MCP server failed to bind 127.0.0.1:${this.port} — ${lastError}`,
    );
  }

  async destroy(): Promise<void> {
    if (this.destroyed) return;
    this.destroyed = true;
    this.running = false;
    try {
      this.socket?.close();
    } catch (e) {
      Zotero.debug("[Leadero] src\core\mcp\MCPServer: " + e);
      /* already closed */
    }
    this.socket = null;
    // Give in-flight tool calls a bounded window to settle.
    const settle = Promise.allSettled([...this.inflight]);
    await Promise.race([
      settle,
      new Promise((r) => setTimeout(r, SHUTDOWN_SETTLE_MS)),
    ]);
  }

  /* ==================== connection handling ==================== */

  private handleConnection(transport: any): void {
    if (this.destroyed) {
      try {
        transport.close(Cr.NS_ERROR_ABORT);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\mcp\MCPServer: " + e);
        /* ignore */
      }
      return;
    }
    // Connection cap: without one, a local process can park unlimited
    // slow-dripping connections (slowloris) and pin pumps forever.
    if (this.activeConnections >= MAX_CONNECTIONS) {
      Zotero.debug(
        `[Leadero] MCP connection rejected (cap ${MAX_CONNECTIONS})`,
      );
      try {
        transport.close(Cr.NS_ERROR_ABORT);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\mcp\MCPServer: " + e);
        /* ignore */
      }
      return;
    }
    this.activeConnections++;

    const conn = new MCPConnection(transport, {
      authToken: this.token,
      onRpc: (req) => this.dispatchRpc(req),
      onClose: () => {
        this.activeConnections--;
      },
    });
    conn.begin();
  }

  /* ==================== JSON-RPC dispatch ==================== */

  private dispatchRpc(
    req: JsonRpcRequest,
  ): Promise<{ result?: any; error?: any; notification?: boolean }> {
    switch (req.method) {
      case "initialize":
        return Promise.resolve(this.rpcInitialize(req.params));
      case "ping":
        return Promise.resolve({ result: {} });
      case "notifications/initialized":
      case "notifications/cancelled":
        return Promise.resolve({ notification: true });
      case "tools/list":
        return Promise.resolve({ result: { tools: this.buildToolList() } });
      case "tools/call":
        return this.rpcToolsCall(req.params);
      case "resources/list":
        return Promise.resolve({ result: { resources: [] } });
      case "prompts/list":
        return Promise.resolve({ result: { prompts: [] } });
      default:
        return Promise.resolve({
          error: { code: -32601, message: `Method not found: ${req.method}` },
        });
    }
  }

  private rpcInitialize(params: any): { result: any } {
    const requested =
      typeof params?.protocolVersion === "string"
        ? params.protocolVersion
        : SUPPORTED_PROTOCOL_FALLBACK;
    this.toolListCache = null; // fresh list per session start
    return {
      result: {
        protocolVersion: requested,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: { name: "leadero", version: "0.10.0" },
        instructions:
          "Leadero exposes its Zotero research tool pool. Read tools are always available; " +
          "write tools require the server's allow-write preference. Omitted itemId arguments " +
          "fall back to the items currently selected in the Zotero UI.",
      },
    };
  }

  private async rpcToolsCall(
    params: any,
  ): Promise<{ result?: any; error?: any }> {
    const name = String(params?.name ?? "");
    const rawArgs = params?.arguments ?? {};

    const tool = toolManager.getTool(name);
    if (!tool) {
      return {
        result: mcpToolError(`Unknown tool: ${name}`),
      };
    }
    if (MCP_ALWAYS_DENY.has(name)) {
      return {
        result: mcpToolError(
          `Tool "${name}" is blocked by MCP server policy and can never run over MCP.`,
        ),
      };
    }
    if (ToolManager.isWriteTool(name) && !this.allowWrite) {
      return {
        result: mcpToolError(
          `Tool "${name}" is a write operation. The MCP server is read-only; ` +
            `enable the "mcp.server.allowWrite" preference to permit writes.`,
        ),
      };
    }

    const argsString =
      typeof rawArgs === "string" ? rawArgs : JSON.stringify(rawArgs ?? {});
    const exec = this.enqueue(async () => {
      try {
        const res = await toolManager.executeToolCall(
          { function: { name, arguments: argsString } } as any,
          "mcp",
        );
        const payload =
          res?.success === false
            ? mcpToolError(res.error || "Tool execution failed")
            : {
                content: [
                  {
                    type: "text",
                    text: truncateToolResult(
                      typeof res?.data === "string"
                        ? res.data
                        : safeJsonStringify(res?.data ?? null),
                      name,
                    ),
                  },
                ],
                isError: false,
              };
        return { result: payload };
      } catch (e: any) {
        return {
          result: mcpToolError(`Tool execution error: ${e?.message || e}`),
        };
      }
    });
    return exec as Promise<{ result?: any; error?: any }>;
  }

  /** Serialize every tools/call — see class doc. */
  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      if (this.destroyed) throw new Error("MCP server is shutting down");
      return fn();
    };
    const p: Promise<T> = this.execChain.then(run, run);
    this.execChain = p.then(
      () => undefined,
      () => undefined,
    );
    const tracked = p.finally(() => {
      this.inflight.delete(tracked);
    });
    this.inflight.add(tracked);
    return tracked;
  }

  /* ==================== tool listing ==================== */

  private buildToolList(): McpToolInfo[] {
    if (this.toolListCache) return this.toolListCache;
    const tools: McpToolInfo[] = [];
    for (const tool of toolManager.listTools() as ToolConfig[]) {
      if (MCP_ALWAYS_DENY.has(tool.id)) continue;
      const isWrite = ToolManager.isWriteTool(tool.id);
      if (isWrite && !this.allowWrite) continue;
      tools.push({
        name: tool.id,
        description: `${tool.name} — ${tool.description}`,
        inputSchema: paramsToJsonSchema(tool.parameters),
      });
    }
    this.toolListCache = tools;
    Zotero.debug(`[Leadero] MCP tools/list exposes ${tools.length} tools`);
    return tools;
  }
}

function mcpToolError(message: string) {
  return { content: [{ type: "text", text: message }], isError: true };
}

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\mcp\MCPServer: " + e);
    return String(value);
  }
}

/* ==================== single-connection HTTP handling ==================== */

/**
 * One MCPConnection per accepted socket. Accumulates raw bytes, parses a
 * single HTTP/1.1 request (Content-Length only), dispatches to the server,
 * writes one response, closes.
 */
class MCPConnection {
  private input: any;
  private output: any;
  private pump: any;
  private chunks: Uint8Array[] = [];
  private total = 0;
  private responded = false;
  /** An async handler has taken ownership of writing + closing. */
  private dispatched = false;
  private closed = false;
  /** Incremental header scan offset (avoids O(n²) rescans per chunk). */
  private scanFrom = 0;
  private headerEnd = -1;

  constructor(
    private transport: any,
    private opts: {
      authToken: string;
      onRpc: (
        req: JsonRpcRequest,
      ) => Promise<{ result?: any; error?: any; notification?: boolean }>;
      onClose: () => void;
    },
  ) {}

  begin(): void {
    this.input = this.transport.openInputStream(0, 0, 0);
    this.output = this.transport.openOutputStream(0, 0, 0);
    const pump = Cc["@mozilla.org/network/input-stream-pump;1"].createInstance(
      Ci.nsIInputStreamPump,
    );
    pump.init(this.input, -1, -1, 0, 0, false);
    this.pump = pump;
    pump.asyncRead(
      {
        onStartRequest: () => {},
        onDataAvailable: (_req: any, stream: any) => {
          try {
            const bis = Cc["@mozilla.org/binaryinputstream;1"].createInstance(
              Ci.nsIBinaryInputStream,
            );
            bis.setInputStream(stream);
            const available = bis.available();
            const bytes = new Uint8Array(bis.readByteArray(available));
            this.total += available;
            if (this.total <= MAX_BODY_BYTES + 8192) {
              this.chunks.push(bytes);
            }
            this.maybeHandle();
          } catch (e) {
            Zotero.debug("[Leadero] MCP read error: " + e);
            this.close();
          }
        },
        onStopRequest: () => {
          // Stream ended (EOF or error) — try to finalize once. If a handler
          // was dispatched it owns the write + close path; otherwise drop.
          this.maybeHandle(true);
          if (!this.dispatched) this.close();
        },
      },
      null,
    );
  }

  private close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.pump?.cancel(Cr.NS_BINDING_ABORTED);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\mcp\MCPServer: " + e);
      /* ignore */
    }
    try {
      this.transport.close(Cr.NS_OK);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\mcp\MCPServer: " + e);
      /* ignore */
    }
    this.opts.onClose();
  }

  private concatenated(): Uint8Array {
    const out = new Uint8Array(this.total);
    let off = 0;
    for (const c of this.chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }

  /** Try to parse a complete request; on success dispatch + respond + close. */
  private maybeHandle(final = false): void {
    if (this.responded) return;
    // Hard cap reached mid-stream (pre-auth DoS guard): stop buffering,
    // reject once, drop the connection. Without this, a peer streaming
    // headerless bytes would grow `total` unbounded and re-trigger
    // full-buffer concatenations on every chunk.
    if (this.total > MAX_BODY_BYTES + 8192) {
      this.writeResponse(
        httpError(413, "Payload Too Large", "request exceeds 1 MiB cap"),
      );
      this.responded = true;
      this.close();
      return;
    }
    const raw = this.concatenated();
    if (this.headerEnd === -1) {
      this.headerEnd = findHeaderEnd(raw, this.scanFrom);
      this.scanFrom = Math.max(0, raw.length - 3); // keep CRLFCRLF overlap
    }
    const headerEnd = this.headerEnd;
    if (headerEnd === -1) {
      if (final) {
        this.writeResponse(httpError(400, "Bad Request", "malformed"));
        this.responded = true;
      }
      return;
    }
    const headerText = new TextDecoder("utf-8").decode(
      raw.subarray(0, headerEnd),
    );
    const parsed = parseRequestHead(headerText);
    if (!parsed) {
      this.writeResponse(httpError(400, "Bad Request", "malformed"));
      this.responded = true;
      return;
    }
    const { method, path, headers } = parsed;

    if (
      headers["transfer-encoding"] &&
      headers["transfer-encoding"] !== "identity"
    ) {
      this.writeResponse(
        httpError(501, "Not Implemented", "chunked bodies not supported"),
      );
      this.responded = true;
      return;
    }
    const contentLength = parseInt(headers["content-length"] || "0", 10);
    if (
      Number.isNaN(contentLength) ||
      contentLength < 0 ||
      contentLength > MAX_BODY_BYTES
    ) {
      this.writeResponse(
        httpError(413, "Payload Too Large", "body exceeds 1 MiB cap"),
      );
      this.responded = true;
      return;
    }
    const bodyStart = headerEnd + 4;
    if (raw.length < bodyStart + contentLength) {
      // Declared body never fully arrived before EOF → explicit 400 instead
      // of a silent close (client sees a plain EOF otherwise).
      if (final) {
        this.writeResponse(httpError(400, "Bad Request", "truncated body"));
        this.responded = true;
      }
      return;
    }

    const bodyBytes = raw.subarray(bodyStart, bodyStart + contentLength);
    const bodyText = new TextDecoder("utf-8").decode(bodyBytes);
    this.responded = true;
    this.dispatched = true;

    this.handleRequest(method, path, headers, bodyText)
      .then((res) => {
        this.writeResponse(res);
      })
      .catch((e) => {
        Zotero.debug("[Leadero] MCP dispatch failed: " + e);
        this.writeResponse(
          httpError(500, "Internal Server Error", String(e?.message || e)),
        );
      });
  }

  private async handleRequest(
    method: string,
    path: string,
    headers: Record<string, string>,
    body: string,
  ): Promise<HttpResponse> {
    // Normalize away query strings so /health?probe=1 still matches.
    const cleanPath = path.split("?")[0];
    if (method === "GET" && cleanPath === "/health") {
      return {
        status: 200,
        reason: "OK",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ok", server: "leadero-mcp" }),
      };
    }

    if (method !== "POST") {
      return httpError(
        405,
        "Method Not Allowed",
        "use POST for MCP, GET /health for liveness",
      );
    }

    const auth = headers["authorization"] || "";
    const expected = `Bearer ${this.opts.authToken}`;
    if (!tokensEqual(auth, expected)) {
      return httpError(401, "Unauthorized", "missing or invalid bearer token");
    }

    let msg: any;
    try {
      msg = JSON.parse(body);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\mcp\MCPServer: " + e);
      return jsonRpcResponse(null, { code: -32700, message: "Parse error" });
    }
    if (
      !msg ||
      typeof msg !== "object" ||
      Array.isArray(msg) ||
      typeof msg.method !== "string"
    ) {
      return jsonRpcResponse(typeof msg?.id !== "undefined" ? msg.id : null, {
        code: -32600,
        message: "Invalid Request",
      });
    }

    const outcome = await this.opts.onRpc(msg as JsonRpcRequest);

    // Notifications (no id) → 202 Accepted with empty body (MCP streamable HTTP).
    if (msg.id === undefined || msg.id === null) {
      if (outcome.notification) {
        return { status: 202, reason: "Accepted", headers: {}, body: "" };
      }
      return jsonRpcResponse(null, {
        code: -32600,
        message: "Invalid Request",
      });
    }

    const resHeaders: Record<string, string> = {};
    if (msg.method === "initialize") {
      resHeaders["Mcp-Session-Id"] = newSessionId();
    }
    const envelope: any = { jsonrpc: "2.0", id: msg.id };
    if (outcome.error) envelope.error = outcome.error;
    else envelope.result = outcome.result ?? {};
    return {
      status: 200,
      reason: "OK",
      headers: { "Content-Type": "application/json", ...resHeaders },
      body: JSON.stringify(envelope),
    };
  }

  private writeResponse(res: HttpResponse): void {
    try {
      const bodyBytes = new TextEncoder().encode(res.body);
      const head =
        `HTTP/1.1 ${res.status} ${res.reason}\r\n` +
        `Content-Type: ${res.headers["Content-Type"] || "application/json"}\r\n` +
        (res.headers["Mcp-Session-Id"]
          ? `Mcp-Session-Id: ${res.headers["Mcp-Session-Id"]}\r\n`
          : "") +
        `Content-Length: ${bodyBytes.length}\r\n` +
        `Connection: close\r\n\r\n`;
      const headBytes = new TextEncoder().encode(head);
      const bos = Cc["@mozilla.org/binaryoutputstream;1"].createInstance(
        Ci.nsIBinaryOutputStream,
      );
      bos.setOutputStream(this.output);
      bos.writeByteArray(Array.from(headBytes), headBytes.length);
      if (bodyBytes.length > 0) {
        bos.writeByteArray(Array.from(bodyBytes), bodyBytes.length);
      }
      bos.flush();
      bos.close();
      this.close();
    } catch (e) {
      Zotero.debug("[Leadero] MCP write failed: " + e);
      this.close();
    }
  }
}

/* ==================== HTTP helpers ==================== */

export function findHeaderEnd(raw: Uint8Array, from = 0): number {
  for (let i = Math.max(0, from); i + 3 < raw.length; i++) {
    if (
      raw[i] === 13 &&
      raw[i + 1] === 10 &&
      raw[i + 2] === 13 &&
      raw[i + 3] === 10
    ) {
      return i;
    }
  }
  return -1;
}

export function parseRequestHead(headerText: string): {
  method: string;
  path: string;
  headers: Record<string, string>;
} | null {
  const lines = headerText.split("\r\n");
  const requestLine = lines[0] || "";
  const parts = requestLine.split(" ");
  if (parts.length < 3) return null;
  const headers: Record<string, string> = {};
  for (let i = 1; i < lines.length; i++) {
    const idx = lines[i].indexOf(":");
    if (idx <= 0) continue;
    const key = lines[i].slice(0, idx).trim().toLowerCase();
    const value = lines[i].slice(idx + 1).trim();
    headers[key] = value;
  }
  return { method: parts[0].toUpperCase(), path: parts[1], headers };
}

function httpError(
  status: number,
  reason: string,
  message: string,
): HttpResponse {
  return {
    status,
    reason,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ error: message }),
  };
}

function jsonRpcResponse(
  id: unknown,
  error: { code: number; message: string },
): HttpResponse {
  return {
    status: 200,
    reason: "OK",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error }),
  };
}

export default MCPServer.getInstance();
