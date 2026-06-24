# SSH Remote Execution — Phase 1: Core Infrastructure

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable Leadero to execute code on a single remote machine via a bundled Node.js SSH daemon.

**Architecture:** Leadero spawns a Node.js daemon (bundled in `addon/ssh-daemon/`) that manages SSH connections via `ssh2`. Leadero communicates with it over localhost HTTP (`Zotero.HTTP.request`). Machine credentials stored in SQLite (machine registry) + `nsILoginManager` (passphrases).

**Tech Stack:** TypeScript (Leadero side), JavaScript (daemon side), `ssh2` (npm), SQLite (Zotero DB), `Zotero.HTTP.request` (XHR), `nsIProcess` (process spawn), `nsILoginManager` (OS keychain)

---

## File Map

### New Files

| File | Responsibility |
|------|---------------|
| `src/core/remote/machineSchema.ts` | SQLite CREATE TABLE for leadero_machines |
| `src/core/remote/MachineRegistry.ts` | Machine CRUD singleton (like AgentStore) |
| `src/core/remote/daemonClient.ts` | HTTP client for localhost daemon communication |
| `src/core/remote/RemoteExecManager.ts` | Daemon lifecycle (spawn, ping, shutdown) |
| `src/core/remote/RemoteExecutor.ts` | Execution interface — delegates to daemonClient |
| `addon/ssh-daemon/index.js` | Daemon entry: HTTP server + ssh2 exec |
| `addon/ssh-daemon/package.json` | Daemon npm dependencies |
| `addon/ssh-daemon/lib/connectionPool.ts` | Per-machine SSH connection management |

### Modified Files

| File | Change |
|------|--------|
| `src/hooks/servicesInit.ts` | Add RemoteExecutor init in Phase 2+ section |
| `src/hooks/shutdownSequence.ts` | Add RemoteExecutor cleanup before mcpClient cleanup |

---

## Task 1: SQLite Schema

**Files:**
- Create: `src/core/remote/machineSchema.ts`

- [ ] **Step 1: Create the schema module**

```typescript
// src/core/remote/machineSchema.ts

export const MACHINE_TABLE = "leadero_machines";

export function createMachineTable(): Promise<void> {
  return Zotero.DB.queryAsync(`
    CREATE TABLE IF NOT EXISTS ${MACHINE_TABLE} (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      host         TEXT NOT NULL,
      port         INTEGER NOT NULL DEFAULT 22,
      user         TEXT NOT NULL,
      auth_type    TEXT NOT NULL DEFAULT 'key',
      auth_ref     TEXT DEFAULT '',
      tags         TEXT NOT NULL DEFAULT '',
      working_dir  TEXT DEFAULT '',
      pool_size    INTEGER NOT NULL DEFAULT 2,
      is_default   INTEGER NOT NULL DEFAULT 0,
      enabled      INTEGER NOT NULL DEFAULT 1,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL
    )
  `);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/core/remote/machineSchema.ts
git commit -m "feat(remote): add machine SQLite schema"
```

---

## Task 2: Machine Registry

**Files:**
- Create: `src/core/remote/MachineRegistry.ts`
- Read: `src/core/routing/AgentStore.ts` (reference for SQLite CRUD pattern)

- [ ] **Step 1: Create MachineRegistry singleton with CRUD**

```typescript
// src/core/remote/MachineRegistry.ts

import { createMachineTable, MACHINE_TABLE } from "./machineSchema";
import type { Machine } from "./types";

export interface Machine {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  authType: "key" | "password" | "agent";
  authRef: string;
  tags: string[];
  workingDir?: string;
  poolSize: number;
  isDefault: boolean;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

function rowToMachine(row: Record<string, any>): Machine {
  return {
    id: row.id,
    name: row.name,
    host: row.host,
    port: row.port as number,
    user: row.user,
    authType: row.auth_type as Machine["authType"],
    authRef: row.auth_ref || "",
    tags: (row.tags as string || "").split(",").map((t: string) => t.trim()).filter(Boolean),
    workingDir: row.working_dir || undefined,
    poolSize: row.pool_size as number,
    isDefault: !!row.is_default,
    enabled: !!row.enabled,
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
  };
}

export class MachineRegistry {
  private static _instance: MachineRegistry | null = null;
  private initialized = false;

  static getInstance(): MachineRegistry {
    if (!MachineRegistry._instance) {
      MachineRegistry._instance = new MachineRegistry();
    }
    return MachineRegistry._instance;
  }

  async initialize(): Promise<void> {
    await createMachineTable();
    this.initialized = true;
  }

  private ensureInit(): void {
    if (!this.initialized) {
      throw new Error("MachineRegistry not initialized. Call initialize() first.");
    }
  }

  async listMachines(): Promise<Machine[]> {
    this.ensureInit();
    const rows = await Zotero.DB.queryAsync(`SELECT * FROM ${MACHINE_TABLE} ORDER BY created_at`);
    return (rows as any[]).map(rowToMachine);
  }

  async getMachine(id: string): Promise<Machine | null> {
    this.ensureInit();
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM ${MACHINE_TABLE} WHERE id = ?`, [id]
    );
    if (!rows || (rows as any[]).length === 0) return null;
    return rowToMachine((rows as any[])[0]);
  }

  async saveMachine(machine: Machine): Promise<void> {
    this.ensureInit();
    const now = Date.now();
    const tagsStr = machine.tags.join(",");

    if (machine.isDefault) {
      await Zotero.DB.queryAsync(
        `UPDATE ${MACHINE_TABLE} SET is_default = 0 WHERE is_default = 1`
      );
    }

    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO ${MACHINE_TABLE}
       (id, name, host, port, user, auth_type, auth_ref, tags, working_dir,
        pool_size, is_default, enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        machine.id, machine.name, machine.host, machine.port, machine.user,
        machine.authType, machine.authRef, tagsStr, machine.workingDir || null,
        machine.poolSize, machine.isDefault ? 1 : 0, machine.enabled ? 1 : 0,
        machine.createdAt || now, now,
      ]
    );
  }

  async removeMachine(id: string): Promise<void> {
    this.ensureInit();
    await Zotero.DB.queryAsync(`DELETE FROM ${MACHINE_TABLE} WHERE id = ?`, [id]);
  }

  async setDefaultMachine(id: string): Promise<void> {
    this.ensureInit();
    await Zotero.DB.queryAsync(
      `UPDATE ${MACHINE_TABLE} SET is_default = 0 WHERE is_default = 1`
    );
    await Zotero.DB.queryAsync(
      `UPDATE ${MACHINE_TABLE} SET is_default = 1 WHERE id = ?`, [id]
    );
  }

  async getByTags(tags: string[]): Promise<Machine[]> {
    this.ensureInit();
    const allMachines = await this.listMachines();
    const lowerTags = tags.map((t) => t.toLowerCase());
    return allMachines.filter(
      (m) =>
        m.enabled &&
        m.tags.some((t) => lowerTags.includes(t.toLowerCase()))
    );
  }
}

export default MachineRegistry.getInstance();
```

- [ ] **Step 2: Commit**

```bash
git add src/core/remote/MachineRegistry.ts
git commit -m "feat(remote): add MachineRegistry with SQLite CRUD"
```

---

## Task 3: Daemon HTTP Client

**Files:**
- Create: `src/core/remote/daemonClient.ts`
- Read: `src/core/pdf/MinerUClient.ts` (reference for `Zotero.HTTP.request` pattern)

- [ ] **Step 1: Create DaemonClient with HTTP communication**

```typescript
// src/core/remote/daemonClient.ts

import { getPref } from "../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";

export interface DaemonHealth {
  status: "ok" | "error";
  uptime?: number;
  version?: string;
  error?: string;
}

export interface ExecRequest {
  machineId: string;
  language: string;
  code: string;
  timeout?: number;
  workingDir?: string;
  credentials?: {
    authType: string;
    authRef: string;
  };
}

export interface ExecResult {
  success: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
  machineId: string;
  machineName: string;
  error?: string;
}

export interface ConnectionTestResult {
  success: boolean;
  error?: string;
  latencyMs?: number;
  languages?: Record<string, boolean>;
}

class DaemonClient {
  private baseUrl: string;
  private authToken: string | null = null;

  setConnection(baseUrl: string, authToken: string): void {
    this.baseUrl = baseUrl;
    this.authToken = authToken;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: object,
    timeout?: number,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      ...LEADERO_HTTP_HEADERS,
      "Content-Type": "application/json",
    };
    if (this.authToken) {
      headers["Authorization"] = `Bearer ${this.authToken}`;
    }

    const response = await Zotero.HTTP.request(method, url, {
      body: body ? JSON.stringify(body) : undefined,
      headers,
      responseType: "json",
      timeout: timeout || 10000,
    });

    return response as T;
  }

  async ping(): Promise<DaemonHealth> {
    try {
      return await this.request<DaemonHealth>("GET", "/ping");
    } catch (e: any) {
      return { status: "error", error: e.message || "Daemon not reachable" };
    }
  }

  async exec(request: ExecRequest): Promise<ExecResult> {
    try {
      return await this.request<ExecResult>(
        "POST", "/exec", request,
        (request.timeout || 120) * 1000,
      );
    } catch (e: any) {
      return {
        success: false,
        stdout: "",
        stderr: "",
        exitCode: -1,
        timedOut: false,
        machineId: request.machineId,
        machineName: "",
        error: e.message || "Daemon request failed",
      };
    }
  }

  async testConnection(machineId: string, credentials: {
    authType: string; authRef: string;
    host: string; port: number; user: string;
    workingDir?: string;
  }): Promise<ConnectionTestResult> {
    try {
      return await this.request<ConnectionTestResult>(
        "POST", "/machines/test", {
          machineId,
          ...credentials,
          workingDir: credentials.workingDir,
          testLanguages: true,
        }, 15000,
      );
    } catch (e: any) {
      return { success: false, error: e.message || "Connection test failed" };
    }
  }

  async shutdown(): Promise<void> {
    try {
      await this.request("POST", "/shutdown", {}, 5000);
    } catch {
      // best-effort
    }
  }
}

export default new DaemonClient();
```

- [ ] **Step 2: Commit**

```bash
git add src/core/remote/daemonClient.ts
git commit -m "feat(remote): add DaemonClient for localhost HTTP communication"
```

---

## Task 4: SSH Daemon — HTTP Server

**Files:**
- Create: `addon/ssh-daemon/index.js`
- Create: `addon/ssh-daemon/package.json`
- Read: `src/core/remote/daemonClient.ts` (for API contract)

- [ ] **Step 1: Create package.json**

```json
{
  "name": "leadero-ssh-daemon",
  "version": "1.0.0",
  "private": true,
  "main": "index.js",
  "dependencies": {
    "ssh2": "^1.15.0"
  }
}
```

- [ ] **Step 2: Create daemon entry point**

```javascript
// addon/ssh-daemon/index.js
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// ── Config from CLI args ─────────────────────────────────
const args = process.argv.slice(2);
let port = 19521;
let tokenFilePath = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port" && args[i + 1]) { port = parseInt(args[++i], 10); }
  if (args[i] === "--token-file" && args[i + 1]) { tokenFilePath = args[++i]; }
}

// ── Token ─────────────────────────────────────────────
const authToken = crypto.randomBytes(32).toString("hex");
if (tokenFilePath) {
  fs.writeFileSync(tokenFilePath, authToken, { mode: 0o600 });
}

// ── Connection Pool ───────────────────────────────────
const connections = new Map(); // machineId → { ssh: Client, channels: Map<execId, Channel> }

async function getOrCreateConnection(machineId, credentials) {
  if (connections.has(machineId)) {
    const entry = connections.get(machineId);
    if (entry.ssh && !entry.ssh._client._readable) {
      // Stale connection, clean up
      entry.ssh.end();
      connections.delete(machineId);
    } else if (entry.ssh) {
      return entry;
    }
  }

  const Client = require("ssh2").Client;
  const conn = new Client();

  return new Promise((resolve, reject) => {
    const connectOpts = {
      host: credentials.host,
      port: credentials.port,
      username: credentials.user,
      readyTimeout: 10000,
    };

    if (credentials.authType === "key") {
      const keyPath = credentials.authRef;
      if (keyPath && fs.existsSync(keyPath)) {
        connectOpts.privateKey = fs.readFileSync(keyPath);
      }
      if (credentials.passphrase) {
        connectOpts.passphrase = credentials.passphrase;
      }
    } else if (credentials.authType === "password") {
      connectOpts.password = credentials.password;
    } else if (credentials.authType === "agent") {
      connectOpts.agent = process.env.SSH_AUTH_SOCK;
    }

    conn.on("ready", () => {
      const entry = { ssh: conn, channels: new Map() };
      connections.set(machineId, entry);
      resolve(entry);
    });

    conn.on("error", (err) => {
      connections.delete(machineId);
      reject(err);
    });

    conn.connect(connectOpts);
  });
}

// ── Command Execution ─────────────────────────────────
async function executeOnRemote(machineId, credentials, language, code, workingDir, timeout) {
  const entry = await getOrCreateConnection(machineId, credentials);
  const conn = entry.ssh;

  // Write code to temp file, then execute — prevents shell injection
  const remoteExt = { python: "py", bash: "sh", node: "js", rscript: "R" }[language] || "sh";
  const remoteTempFile = `/tmp/leadero-exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${remoteExt}`;

  // Write via SFTP
  const sftp = await new Promise((resolve, reject) => {
    conn.sftp((err, sftp) => {
      if (err) reject(err);
      else resolve(sftp);
    });
  });

  const remoteDir = workingDir || "/tmp";
  try {
    const content = Buffer.from(code, "utf-8");
    await sftp.writeFile(remoteTempFile, content);
  } finally {
    sftp.end();
  }

  // Execute
  const remoteCmd = language === "rscript" ? `Rscript ${remoteTempFile}`
    : language === "node" ? `node ${remoteTempFile}`
    : language === "python" ? `python3 ${remoteTempFile}`
    : `bash ${remoteTempFile}`;

  const result = await new Promise((resolve, reject) => {
    const execTimer = setTimeout(() => {
      reject(new Error("Timeout"));
    }, timeout || 120000);

    conn.exec(remoteCmd, { cwd: remoteDir }, (err, stream) => {
      clearTimeout(execTimer);
      if (err) {
        reject(err);
        return;
      }

      let stdout = "";
      let stderr = "";

      stream.on("data", (data) => { stdout += data.toString("utf-8"); });
      stream.on("stderr", (data) => { stderr += data.toString("utf-8"); });
      stream.on("close", (code) => {
        // Clean up remote temp file (best-effort)
        conn.exec(`rm -f ${remoteTempFile}`, (rmErr) => {
          if (!rmErr) {
            resolve({ success: true, stdout, stderr, exitCode: code, timedOut: false });
          } else {
            resolve({ success: true, stdout, stderr, exitCode: code, timedOut: false });
          }
        });
      });
    });
  });

  return result;
}

// ── Language Detection ──────────────────────────────────
async function detectLanguages(machineId, credentials) {
  const langs = ["python3", "node", "bash", "Rscript"];
  const results = {};

  for (const lang of langs) {
    try {
      const r = await executeOnRemote(machineId, credentials, lang === "python3" ? "python" : lang, "exit 0", "/tmp", 5000);
      results[lang] = r.success;
    } catch {
      results[lang] = false;
    }
  }

  return results;
}

// ── Health Check ────────────────────────────────────────
async function checkMachineHealth(machineId, credentials) {
  try {
    const r = await executeOnRemote(machineId, credentials, "bash", "echo ok", "/tmp", 5000);
    return { status: r.success ? "up" : "down" };
  } catch {
    return { status: "down" };
  }
}

// ── HTTP Server ───────────────────────────────────────
const server = http.createServer(async (req, res) => {
  // CORS for localhost
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // Auth check (skip /ping for initial startup probe)
  if (req.url !== "/ping" && req.headers.authorization !== `Bearer ${authToken}`) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: false, error: "Unauthorized" }));
    return;
  }

  const url = req.url || "/";
  const method = req.method;

  try {
    if (method === "GET" && url === "/ping") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        status: "ok",
        uptime: process.uptime(),
        version: "1.0.0",
      }));
      return;
    }

    if (method === "GET" && url === "/machines") {
      const machineList = [];
      for (const [id, entry] of connections) {
        machineList.push({
          id,
          status: entry.ssh && entry.ssh._client._readable ? "connected" : "disconnected",
        });
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(machineList));
      return;
    }

    if (method === "POST" && url === "/machines/test") {
      const body = await readBody(req);
      const machineId = body.machineId;
      const start = Date.now();
      const creds = { authType: body.auth_type, authRef: body.auth_ref, host: body.host, port: body.port, user: body.user };
      let languages: Record<string, boolean> | undefined;

      try {
        const result = await executeOnRemote(machineId, creds, "bash", "echo ok", body.working_dir, 10000);
        const latency = Date.now() - start;

        if (body.testLanguages) {
          languages = await detectLanguages(machineId, creds);
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          success: result.success,
          latencyMs: latency,
          languages,
        }));
      } catch (e) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          success: false,
          error: e.message,
          latencyMs: Date.now() - start,
        }));
      }
      return;
    }

    if (method === "POST" && url === "/exec") {
      const body = await readBody(req);
      const machineId = body.machineId;
      const creds = { authType: body.auth_type, authRef: body.auth_ref, host: body.host, port: body.port, user: body.user };

      const result = await executeOnRemote(
        machineId, creds, body.language, body.code, body.working_dir, (body.timeout || 120) * 1000,
      );

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result));
      return;
    }

    if (method === "POST" && url === "/shutdown") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true }));
      setTimeout(() => {
        // Close all SSH connections
        for (const [, entry] of connections) {
          try { entry.ssh.end(); } catch {}
        }
        connections.clear();
        server.close();
      }, 500);
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: false, error: "Not found" }));
  } catch (e) {
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
    }
    res.end(JSON.stringify({ success: false, error: e.message }));
  }
});

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(JSON.parse(Buffer.concat(chunks).toString("utf-8"))));
    req.on("error", reject);
  });
}

server.listen(port, "127.0.0.1", () => {
  // Write token to stdout for Leadero to read
  process.stdout.write(JSON.stringify({
    event: "started",
    port,
    token: authToken,
    pid: process.pid,
  }) + "\n");

  // Log for debugging
  process.stderr.write(`[leadero-ssh-daemon] Listening on 127.0.0.1:${port}\n`);
});

// Graceful shutdown
process.on("SIGTERM", () => {
  for (const [, entry] of connections) {
    try { entry.ssh.end(); } catch {}
  }
  connections.clear();
  server.close(() => process.exit(0));
});
```

- [ ] **Step 3: Install npm dependencies**

```bash
cd addon/ssh-daemon && npm install --production
```

- [ ] **Step 4: Test daemon manually**

```bash
node addon/ssh-daemon/index.js --port 19521 --token-file /tmp/leadero-ssh-test-token &
sleep 2
curl -s http://127.0.0.1:19521/ping
curl -s -H "Authorization: Bearer $(cat /tmp/leadero-ssh-test-token)" http://127.0.0.1:19521/machines
kill %1
```

Expected: `/ping` returns `{ status: "ok" }`, `/machines` returns `[]`.

- [ ] **Step 5: Commit**

```bash
git add addon/ssh-daemon/
git commit -m "feat(remote): add SSH daemon with HTTP server and ssh2 exec"
```

---

## Task 5: RemoteExecManager (Daemon Lifecycle)

**Files:**
- Create: `src/core/remote/RemoteExecManager.ts`
- Read: `src/core/security/CodeExecutor.ts:400-456` (reference for `resolveExecutable`)
- Read: `src/core/remote/daemonClient.ts` (daemon client)

- [ ] **Step 1: Create RemoteExecManager**

```typescript
// src/core/remote/RemoteExecManager.ts

import { getPref } from "../../utils/prefs";
import daemonClient from "./daemonClient";
import { IOUtils } from "./IOUtils";

export class RemoteExecManager {
  private static _instance: RemoteExecManager | null = null;
  private processRef: any | null = null;
  private authToken = "";
  private daemonReady = false;
  private pingTimer: number | null = null;

  static getInstance(): RemoteExecManager {
    if (!RemoteExecManager._instance) {
      RemoteExecManager._instance = new RemoteExecManager();
    }
    return RemoteExecManager._instance;
  }

  get isReady(): boolean { return this.daemonReady; }

  /**
   * Non-blocking startup: spawn daemon, poll for readiness.
   * Does NOT await full readiness — returns after spawn.
   */
  async startup(): Promise<void> {
    this.daemonReady = false;

    // Check if already running
    const health = await daemonClient.ping();
    if (health.status === "ok") {
      this.daemonReady = true;
      return;
    }

    // Resolve node path (reuse CodeExecutor's approach)
    const nodeExe = this.resolveNodePath();
    if (!nodeExe) {
      throw new Error("Node.js not found. SSH daemon requires Node.js.");
    }

    // Generate auth token
    this.authToken = this.generateToken();

    // Write token to temp file
    const tmpDir = Zotero.getTempDirectory().path;
    const tokenFile = path.join(tmpDir, `leadero-ssh-token-${Date.now()}.txt`);

    await IOUtils.write(tokenFile, this.authToken, { encoding: "utf-8" });

    // Spawn daemon via nsIProcess
    const port = getPref("remote.daemonPort") as number || 19521;
    const daemonDir = this.getDaemonDir();
    const daemonEntry = path.join(daemonDir, "index.js");

    try {
      const Cc = Components.classes;
      const Ci = Components.interfaces;

      const tokenFileObj = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      tokenFileObj.initWithPath(tokenFile);

      const daemonFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      daemonFile.initWithPath(daemonEntry);

      const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
      proc.init(daemonFile);
      try { proc.startHidden = true; } catch { /* older runtime */ }

      const observer = {
        observe: (_subject: any, topic: string) => {
          if (topic === "process-finished" || topic === "process-failed") {
            // Daemon exited unexpectedly — will be detected by ping
          }
        },
      };

      proc.runwAsync([daemonEntry, "--port", String(port), "--token-file", tokenFile], 0, observer);
      this.processRef = proc;

      // Start background polling for readiness
      this.startPolling(port);
    } catch (e) {
      try { await IOUtils.remove(tokenFile, { ignoreIfExists: true }); } catch {}
      throw new Error(`Failed to spawn SSH daemon: ${e.message}`);
    }
  }

  private startPolling(port: number): void {
    if (this.pingTimer) clearInterval(this.pingTimer);

    this.pingTimer = (setInterval(() => {
      daemonClient.setConnection(`http://127.0.0.1:${port}`, this.authToken);
      daemonClient.ping().then((health) => {
        if (health.status === "ok") {
          this.daemonReady = true;
          if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
          }
        }
        // else keep polling
      }).catch(() => {
        // keep polling
      });
    }, 500) as unknown as number;
  }

  async destroy(): Promise<void> {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }

    this.daemonReady = false;

    try {
      await daemonClient.shutdown();
    } catch { /* best-effort */ }

    if (this.processRef) {
      try {
        if (this.processRef.isRunning) {
          this.processRef.kill();
        }
      } catch { /* already exited */ }
      this.processRef = null;
    }
  }

  private resolveNodePath(): string | null {
    const Cc = Components.classes;
    const Ci = Components.interfaces;
    const Services = (globalThis as any).Services;

    const isWindows = (Services.appinfo?.OS?.toUpperCase?.() || "").startsWith("WIN");
    const extensions = isWindows ? [".exe", ".cmd", ".bat", ""] : [""];
    const separator = isWindows ? ";" : ":";

    const env = Cc["@mozilla.org/process/environment;1"].getService(Ci.nsIEnvironment);
    const pathStr = env.get("PATH") || "";

    for (const dir of pathStr.split(separator)) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      for (const ext of extensions) {
        const candidate = trimmed + (isWindows ? "\\" : "/") + "node" + ext;
        const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        try {
          file.initWithPath(candidate);
          if (file.exists() && file.isExecutable()) return candidate;
        } catch { /* skip */ }
      }
    }
    return null;
  }

  private getDaemonDir(): string {
    const dir = Components.classes["@mozilla.org/file/directory-service;1"]
      .getService(Components.interfaces.nsIProperties)
      .get("ProfD", Components.interfaces.nsIFile);
    const extDir = dir.clone();
    extDir.append("extensions");
    extDir.append("leadero");
    return extDir.path;
  }

  private generateToken(): string {
    const Cc = Components.classes;
    const Ci = Components.interfaces;
    const rng = Cc["@mozilla.org/security/random-generator;1"]
      .createInstance(Ci.nsIRandomGenerator);
    const bytes = new Uint8Array(32);
    rng.nextBytes(bytes);
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
}

export default RemoteExecManager.getInstance();
```

- [ ] **Step 2: Commit**

```bash
git add src/core/remote/RemoteExecManager.ts
git commit -m "feat(remote): add RemoteExecManager daemon lifecycle management"
```

---

## Task 6: RemoteExecutor (Execution Interface)

**Files:**
- Create: `src/core/remote/RemoteExecutor.ts`
- Read: `src/core/remote/daemonClient.ts`, `src/core/remote/MachineRegistry.ts`

- [ ] **Step 1: Create RemoteExecutor**

```typescript
// src/core/remote/RemoteExecutor.ts

import machineRegistry from "./MachineRegistry";
import daemonClient from "./daemonClient";
import type { ExecResult } from "./daemonClient";
import { getPref, getPrefDynamic } from "../../utils/prefs";

export interface RemoteExecOptions {
  machineId?: string;
  tags?: string[];
  language: string;
  code: string;
  timeout?: number;
  workingDir?: string;
}

export class RemoteExecutor {
  private static _instance: RemoteExecutor | null = null;

  static getInstance(): RemoteExecutor {
    if (!RemoteExecutor._instance) {
      RemoteExecutor._instance = new RemoteExecutor();
    }
    return RemoteExecutor._instance;
  }

  async execute(options: RemoteExecOptions): Promise<ExecResult> {
    const { machineId, tags, language, code, timeout, workingDir } = options;

    // 1. Resolve target machine
    const machine = await this.resolveMachine(machineId, tags);
    if (!machine) {
      return {
        success: false, stdout: "", stderr: "", exitCode: -1, timedOut: false,
        machineId: machineId || "", machineName: "",
        error: machineId ? `Machine "${machineId}" not found` : tags
          ? `No machine matching tags: ${tags?.join(", ")}`
          : "No machine specified",
      };
    }

    if (!machine.enabled) {
      return {
        success: false, stdout: "", stderr: "", exitCode: -1, timedOut: false,
        machineId: machine.id, machineName: machine.name,
        error: `Machine "${machine.name}" is disabled`,
      };
    }

    // 2. Fetch credentials from LoginManager for passphrase/password
    const credentials = await this.getCredentials(machine);

    // 3. Build exec request
    const execTimeout = timeout ?? (getPref("remote.timeout") as number) ?? 120;

    // 4. Delegate to daemon
    const port = getPref("remote.daemonPort") as number || 19521;
    daemonClient.setConnection(`http://127.0.0.1:${port}`, this.authToken);

    const result = await daemonClient.exec({
      machineId: machine.id,
      language,
      code,
      timeout: execTimeout,
      workingDir: workingDir || machine.workingDir,
      credentials,
    });

    return result;
  }

  private async resolveMachine(machineId?: string, tags?: string[]): Promise<any | null> {
    if (machineId) {
      return await machineRegistry.getMachine(machineId);
    }
    if (tags && tags.length > 0) {
      const candidates = await machineRegistry.getByTags(tags);
      // Sort: default first, then by id
      candidates.sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : (b.isDefault ? 1 : 0);
        return 0;
      });
      return candidates[0] || null;
    }
    // Fall back to default machine
    const all = await machineRegistry.listMachines();
    return all.find((m) => m.isDefault && m.enabled) || null;
  }

  private async getCredentials(machine: any): Promise<{ authType: string; authRef: string; host: string; port: number; user: string }> {
    const creds = {
      authType: machine.authType,
      authRef: machine.authRef,
      host: machine.host,
      port: machine.port,
      user: machine.user,
    };

    if (machine.authType === "key") {
      // Key path is in prefs (not secret), passphrase in LoginManager
      creds.authRef = machine.authRef;
      try {
        const Services = (globalThis as any).Services;
        const logins = await Services.logins.searchLoginsAsync({
          origin: "chrome://leadero",
          httpRealm: `Leadero SSH: ${machine.id}`,
        });
        const login = logins.find((l: any) => l.username === machine.id);
        if (login?.password) {
          creds.passphrase = login.password;
        }
      } catch { /* no stored passphrase, ssh2 will prompt or fail */ }
    } else if (machine.authType === "password") {
      try {
        const Services = (globalThis as any).Services;
        const logins = await Services.logins.searchLoginsAsync({
          origin: "chrome://leadero",
          httpRealm: `Leadero SSH: ${machine.id}`,
        });
        const login = logins.find((l: any) => l.username === machine.id);
        if (login?.password) {
          creds.password = login.password;
        }
      } catch { /* no stored password */ }
    }
    // agent type: no additional credential needed, agent socket passed via env

    return creds;
  }
}

export default RemoteExecutor.getInstance();
```

- [ ] **Step 2: Commit**

```bash
git add src/core/remote/RemoteExecutor.ts
git commit -m "feat(remote): add RemoteExecutor with machine routing and credential fetch"
```

---

## Task 7: servicesInit + shutdownSequence Hooks

**Files:**
- Modify: `src/hooks/servicesInit.ts`
- Modify: `src/hooks/shutdownSequence.ts`
- Read: current files for insertion points

- [ ] **Step 1: Add RemoteExecutor to servicesInit**

In `src/hooks/servicesInit.ts`, add "RemoteExecutor" to the `allServices` array (after "CronScheduler"), and add initialization after MCPClient block (approximately line 315):

```typescript
// In allServices array, add:
"RemoteExecutor",

// After MCPClient initialization block (approximately line 315), add:
if (getPrefDynamic("security.remoteExec.enabled")) {
  try {
    const { default: remoteExecManager } = await import("../core/remote/RemoteExecManager");
    await remoteExecManager.startup();
    appStateManager.setServiceStatus("RemoteExecutor", "starting");
  } catch (e) {
    Zotero.debug("[Leadero] RemoteExecutor init error: " + e);
    appStateManager.setServiceStatus("RemoteExecutor", "failed");
  }
}
```

- [ ] **Step 2: Add RemoteExecutor to shutdownSequence**

In `src/hooks/shutdownSequence.ts`, add cleanup after `mcpClient.disconnectAll()` (after line 25):

```typescript
// After mcpClient.disconnectAll():
try {
  const { default: remoteExecManager } = await import("../core/remote/RemoteExecManager");
  await remoteExecManager.destroy();
} catch (e) { Zotero.debug("[Leadero] RemoteExecutor shutdown error: " + e); }
```

- [ ] **Step 3: Add preference to defaults**

In `src/modules/basic.ts` (or wherever `registerPrefs` is called), add the default preferences:

```typescript
prefs.register({ type: "boolean", default: false, key: "security.remoteExec.enabled", label: "Enable SSH remote execution" });
prefs.register({ type: "integer", default: 19521, key: "remote.daemonPort", label: "SSH daemon port" });
prefs.register({ type: "boolean", default: true, key: "remote.daemonAutoStart", label: "Auto-start SSH daemon" });
prefs.register({ type: "string", default: "local", key: "remote.defaultTarget", label: "Default code execution target" });
prefs.register({ type: "integer", default: 120, key: "remote.timeout", label: "Remote execution timeout (seconds)" });
prefs.register({ type: "integer", default: 100000, key: "remote.maxOutputLength", label: "Remote max output length" });
```

- [ ] **Step 4: Commit**

```bash
git add src/hooks/servicesInit.ts src/hooks/shutdownSequence.ts
git commit -m "feat(remote): add RemoteExecutor lifecycle hooks to servicesInit/shutdown"
```

---

## Task 8: Re-export Barrel

**Files:**
- Create: `src/core/remote/index.ts`

- [ ] **Step 1: Create barrel export**

```typescript
// src/core/remote/index.ts
export { default as RemoteExecManager } from "./RemoteExecManager";
export { default as RemoteExecutor } from "./RemoteExecutor";
export { default as MachineRegistry } from "./MachineRegistry";
export { default as daemonClient } from "./daemonClient";
export { MACHINE_TABLE } from "./machineSchema";
```

- [ ] **Step 2: Commit**

```bash
git add src/core/remote/index.ts
git commit -m "feat(remote): add barrel export for remote module"
```

---

## Task 9: Integration Smoke Test

**Goal:** Verify the full chain works: Leadero spawns daemon → registers a test machine → executes a command → gets result.

- [ ] **Step 1: Manual integration test script**

Create a test script at `tmp/test-remote-remote.ts` (does NOT commit):

```typescript
// Run in Zotero Developer → Run JavaScript
// This test requires: 1) Node.js installed, 2) a reachable SSH server

async function testRemoteExecution() {
  // 1. Check master switch
  const enabled = Zotero.Prefs.get("security.remoteExec.enabled");
  if (!enabled) {
    return "ERROR: security.remoteExec.enabled is false. Enable it first.";
  }

  // 2. Import and start daemon
  const { default: remoteExecManager } = await import("../src/core/remote/RemoteExecManager");
  await remoteExecManager.startup();

  // Wait for daemon to be ready (max 10s)
  let ready = false;
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 500));
    ready = remoteExecManager.isReady;
    if (ready) break;
  }
  if (!ready) {
    await remoteExecManager.destroy();
    return "ERROR: Daemon failed to start within 10s.";
  }

  // 3. Register a test machine (adjust host/user/key)
  const { default: machineRegistry } = await import("../src/core/remote/MachineRegistry");
  await machineRegistry.saveMachine({
    id: "test-machine",
    name: "Test Machine",
    host: "127.0.0.1",  // localhost for testing
    port: 22,
    user: Zotero.currentUser ? Zotero.currentUser : "test",
    authType: "agent",
    tags: ["test"],
    enabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  // 4. Execute via RemoteExecutor
  const { default: remoteExecutor } = await import("../src/core/remote/RemoteExecutor");
  const result = await remoteExecutor.execute({
    machineId: "test-machine",
    language: "bash",
    code: "echo 'Hello from SSH daemon!'",
    timeout: 30,
  });

  // 5. Cleanup
  await remoteExecManager.destroy();
  await machineRegistry.removeMachine("test-machine");

  return JSON.stringify(result, null, 2);
}

testRemoteExecution().then((r) => console.log(r)).catch((e) => console.error(e));
```

- [ ] **Step 2: Verify output**

Run the script in Zotero Developer → Run JavaScript. Expected result:

```json
{"success":true,"stdout":"Hello from SSH daemon!","stderr":"","exitCode":0,"timedOut":false,"machineId":"test-machine","machineName":"Test Machine"}
```

If the test machine is actually reachable via SSH, you should see the echo output from the remote machine (not localhost).

- [ ] **Step 3: Cleanup temp test file**

```bash
rm -f tmp/test-remote-remote.ts
```

---

## Verification Summary

After all tasks complete:

1. `MachineRegistry` can CRUD machines in SQLite
2. SSH daemon starts on `127.0.0.1:19521`, responds to `/ping`
3. `DaemonClient` can send exec requests and receive results
4. `RemoteExecManager` spawns daemon on Zotero startup, kills on shutdown
5. `RemoteExecutor` resolves machines by ID/tags, fetches credentials, delegates to daemon
6. The full chain works end-to-end: machine → SSH → result

## Parallelization Opportunities

| Task | Depends On | Can Parallel With |
|------|-----------|---------------|
| Task 1 (Schema) | — | Task 2 (Registry) |
| Task 2 (Registry) | Task 1 | Task 3 (Client) |
| Task 3 (Client) | — | Task 4 (Daemon) |
| Task 4 (Daemon) | Task 3 | Task 5 (Manager) |
| Task 5 (Manager) | Tasks 3, 4 | Task 6 (Executor) |
| Task 6 (Executor) | Tasks 2, 5 | Task 7 (Hooks) |
| Task 8 (Barrel) | Tasks 1-6 | Task 9 (Smoke Test) |
