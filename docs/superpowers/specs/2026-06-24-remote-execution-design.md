# SSH Remote Execution Design Spec

**Date**: 2026-06-24
**Status**: Draft

## 1. Overview

Leadero gains SSH remote code execution capability. A Node.js daemon (bundled with the addon) manages SSH connections via `ssh2`. Leadero communicates with it over localhost HTTP, following the proven MinerU client pattern. Users register multiple remote machines, and AI agents can request remote execution with user approval.

### User Stories

1. User adds a remote machine (host/user/auth) and tests connectivity
2. User enables remote execution globally via a master switch
3. When an AI agent needs to run code, it specifies `exec-remote` with tags/machineId
4. User sees an ApprovalCard showing the target machine + command, and approves/denies
5. Execution result flows back into the agent's context
6. User manages multiple machines simultaneously with independent health monitoring

### Non-Goals

- No MCP-based remote execution (must be native)
- No built-in SSH terminal / interactive shell
- No file browser for remote machines
- No automatic key generation or management

---

## 2. Architecture

### 2.1 System Layers

```
┌─────────────────────────────────────────────────────────┐
│  Leadero (Zotero Gecko Plugin)                           │
│                                                           │
│  ┌──────────────┐   XHR (localhost)   ┌────────────────┐ │
│  │ RemoteExec   │ ◄──────────────────►│ SSH Daemon     │ │
│  │ Manager      │   :19521             │ (Node.js)      │ │
│  │              │                      │                │ │
│  │ • initialize │                      │ • ssh2 pool    │ │
│  │ • healthCheck│                      │ • task queue   │ │
│  │ • route      │                      │ • SFTP         │ │
│  │ • destroy    │                      │ • keepalive    │ │
│  └──────┬───────┘                      └───────┬────────┘ │
│         │                                      │           │
│    Tool handler                         ssh2 channels   │
│         │                                      │           │
│  ┌──────▼───────────────────────────────────────────┐   │
│  │ ToolManager → PermissionManager → ApprovalCard  │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
                         │
              ┌──────────┼──────────┐
              ▼          ▼          ▼
         Machine A   Machine B   Machine C
```

### 2.2 Module Structure

```
src/core/remote/
  RemoteExecManager.ts   — Lifecycle, health check, daemon spawn/kill
  MachineRegistry.ts      — SQLite CRUD for machines (like AgentStore)
  RemoteExecutor.ts       — Execution interface (execute → daemon → result)
  daemonClient.ts        — XHR communication with localhost daemon
  machineSchema.ts        — DB schema (leadero_machines)

addon/ssh-daemon/
  index.js                — Daemon entry point (HTTP server + ssh2)
  package.json            — Dependencies: ssh2, express (or native http)
  lib/
    connectionPool.ts     — Per-machine ssh2 connection management
    taskQueue.ts          — Command execution queue
    healthChecker.ts      — Periodic connection health

src/modules/prefs/
  prefRemote.ts           — Remote category UI bindings
  prefRemoteList.ts       — Machine list rendering (Agent List pattern)
  prefRemoteEditor.ts     — Machine editor modal
  prefRemoteActions.ts    — CRUD + test connection handlers
  prefRemoteState.ts      — Module-level state (currentId, isNew, loadSeq)
```

### 2.3 Daemon Communication Protocol

Daemon listens on `127.0.0.1:${port}` (configurable, default 19521).

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/ping` | GET | Health check (returns `{ status: "ok", uptime, version }`) |
| `/machines` | GET | List registered machines + connection status |
| `/machines/:id/connect` | POST | Establish SSH connection to a machine |
| `/machines/:id/disconnect` | POST | Close SSH connections for a machine |
| `/machines/:id/health` | GET | Single machine health + language availability |
| `/exec` | POST | Execute command on a machine |
| `/upload` | POST (multipart) | Upload file to remote machine |
| `/download` | POST | Download file from remote machine |
| `/shutdown` | POST | Graceful shutdown (close all connections, exit) |

**Authentication**: Daemon generates a 32-byte CSPRNG token on startup, writes it to a temp file (`0600` permissions). Leadero reads this token and sends `Authorization: Bearer <token>` on every request.

**Request/Response format**: JSON.

`POST /exec` example:
```json
{
  "machineId": "lab-gpu",
  "language": "python",
  "code": "import torch; print(torch.cuda.is_available())",
  "timeout": 30000,
  "workingDir": "/home/zhang"
}
```

Response:
```json
{
  "success": true,
  "stdout": "True\n",
  "stderr": "",
  "exitCode": 0,
  "timedOut": false,
  "machineId": "lab-gpu",
  "machineName": "Lab GPU Server"
}
```

---

## 3. Tool Integration

### 3.1 exec-remote Tool Registration

Register in `src/core/tool/builtin/registry.ts` (executeTool registry + TOOL_FEATURE_MAP), following the same pattern as the existing `execute-code` tool.

Tool definition (in `src/core/tool/builtin/definitions/`):

```yaml
---
name: exec-remote
description: Execute code on a remote machine via SSH
parameters:
  - name: machineId
    type: string
    description: Specific machine ID (optional, mutually exclusive with tags)
  - name: tags
    type: array
    items: { type: string }
    description: Machine tags for routing (optional, e.g. ["gpu", "linux"])
  - name: language
    type: string
    enum: [python, bash, node, rscript]
  # Note: javascript and powershell intentionally excluded.
  # Remote targets are assumed to be Linux/macOS where powershell is unavailable.
  # javascript on remote is unnecessary — use node instead.
    required: true
  - name: code
    type: string
    required: true
  - name: timeout
    type: number
    description: Execution timeout in seconds (default: 120)
  - name: workingDir
    type: string
    description: Remote working directory override
---
```

### 3.2 Relationship with execute-code

Remote enabled时 `execute-code` 仍然可用。两者并存，agent 按需选择：
- **`execute-code`**: 本机执行，无需审批时首选
- **`exec-remote`**: 远程执行，需要 GPU/特定数据/远程文件时使用

System prompt 指引 agent 默认使用 `execute-code`，仅当任务明确需要远程资源时使用 `exec-remote`。

### 3.3 Execution Flow

```
Agent calls exec-remote(machineId: "lab-gpu", language: "python", code: "...")
  → AgentEngine.execute() tool call phase
  → runToolCallsConcurrently() — approval check
    → PermissionManager.checkToolApproval("exec-remote", argsJsonString, uiCallback)
      → ALWAYS_CONFIRM forces ApprovalCard
      → User sees: "Execute on Lab GPU Server (192.168.1.100)?
         python: import torch; print(torch.cuda.is_available())"
      → User: Allow / Block
  → If allowed:
    → ToolManager.executeToolCall("exec-remote", args)
      → RemoteExecutor.getInstance().execute(args)
        → daemonClient.post("/exec", { machineId, language, code, timeout })
        → Wait for JSON response (XHR, not streaming for v1)
      → Return ToolExecutionResult
  → Agent receives result in tool_call response
```

### 3.3 Security Hooks (Mandatory)

1. **`ToolManager.WRITE_TOOL_IDS`** must include `"exec-remote"` — otherwise `isWriteTool()` returns false and bypasses approval
2. **`PermissionManager.ALWAYS_CONFIRM_PATTERNS`** must include `/^exec-remote$/` — session cache cannot bypass (`PermissionManager.ts:49-60`)
3. **Independent master switch**: `security.remoteExec.enabled` — default `false`, separate from `security.codeExec.enabled`
4. **PermissionManager.TOOL_APPROVAL_EXCLUDED** must NOT include `exec-remote`
5. **`TOOL_DESCRIPTIONS`** must add `exec-remote` entry with warning text
6. **`summarizeArgs`** must implement dedicated summary showing hostname + full command (truncate to 2000 chars, preserving newlines)

### 3.4 Error Type Mapping

All daemon/network errors map to `ToolExecutionResult._errorType`:

| Error | _errorType |
|-------|-----------|
| Daemon not running | `execution_failed` (with hint to enable SSH) |
| Machine not registered | `not_found` |
| SSH connection failed | `execution_failed` |
| Authentication failed | `permission_denied` |
| Command not found on remote | `not_found` |
| Timeout | `execution_failed` |
| User blocked approval | `permission_denied` |

---

## 4. Data Model

### 4.1 SQLite Schema (`leadero_machines`)

```sql
CREATE TABLE IF NOT EXISTS leadero_machines (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  host         TEXT NOT NULL,
  port         INTEGER NOT NULL DEFAULT 22,
  user         TEXT NOT NULL,
  auth_type    TEXT NOT NULL DEFAULT 'key',   -- 'key' | 'password' | 'agent'
  auth_ref     TEXT,                           -- key path (prefs), or LoginManager realm name
  tags         TEXT NOT NULL DEFAULT '',       -- comma-separated: "gpu,linux"
  working_dir  TEXT,
  pool_size    INTEGER NOT NULL DEFAULT 2,
  is_default   INTEGER NOT NULL DEFAULT 0,
  enabled      INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
```

### 4.2 Credential Storage

| Credential | Storage | Reason |
|-----------|---------|--------|
| SSH key path | `Zotero.Prefs` (plaintext) | Path is not a secret |
| SSH passphrase / password | `nsILoginManager` (OS keychain) | Sensitive — same as WebDAV (`WebDAVBackupManager.ts:91-99`) |
| Daemon auth token | Temp file (`0600`) + memory only | Short-lived, single-user |
| API keys for remote services | `nsILoginManager` | If machines need additional auth |

**LoginManager namespace**: `origin: "chrome://leadero"`, `httpRealm: "Leadero SSH: {machineId}"`.

### 4.3 Preferences

```
security.remoteExec.enabled      = false       // Master switch
remote.daemonPort                = 19521       // Daemon listen port
remote.daemonAutoStart           = true        // Start daemon when SSH enabled
remote.defaultTarget             = "local"     // UI-only preference, does NOT control agent tool selection
                                          // "local" | "remote" | "ask"
remote.timeout                   = 120         // Default remote exec timeout (seconds)
remote.maxOutputLength            = 100000      // Max stdout+stderr chars (reuse codeExec pattern)
```

---

## 5. Machine Registry (MachineRegistry)

Singleton, backed by SQLite, following the `AgentStore` pattern.

### API

```typescript
class MachineRegistry {
  async initialize(): Promise<void>          // CREATE TABLE IF NOT EXISTS
  async listMachines(): Promise<Machine[]>
  async getMachine(id: string): Promise<Machine | null>
  async saveMachine(machine: Machine): Promise<void>
  async removeMachine(id: string): Promise<void>
  async setDefaultMachine(id: string): Promise<void>
  async clearOtherDefaults(excludeId: string): Promise<void>
  async getByTags(tags: string[]): Promise<Machine[]>  // Find enabled machines matching any tag
}
```

### Machine Interface

```typescript
interface Machine {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  authType: 'key' | 'password' | 'agent';
  authRef: string;           // key path or LoginManager realm
  tags: string[];           // parsed from comma-separated string
  workingDir?: string;
  poolSize: number;
  isDefault: boolean;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}
```

### Routing Logic

Tags matching is case-insensitive. Health states: `up | degraded | down | unknown`.

```
exec-remote(machineId: "X")    → directly use machine X (if enabled + exists)
exec-remote(tags: ["gpu"])    → MachineRegistry.getByTags(["gpu"])
                                  → filter: enabled + health not in (down, unknown)
                                  → sort: is_default DESC, last_ok_at DESC, id ASC
                                  → pick first match
                                  → if none available, return execution_failed with "No machine matching tags: gpu"
exec-remote(neither)          → if a default machine is set and enabled, use it
                                  → else return execution_failed with "No machine specified"
```

### Modal Test Connection (Unsaved Draft)

The Machine Editor modal's "Test Connection" button tests with the current form values (not a saved machine ID). The daemon exposes `POST /machines/test` endpoint which accepts a temporary machine config object, tests SSH connectivity, and returns results without persisting. This allows users to validate credentials before saving.

---

## 6. Daemon Lifecycle

### 6.1 Startup (servicesInit.ts)

Insert after MCPClient initialization (approximately line 315), gated by master switch:

**Pre-check**: Before spawning daemon, verify `node` is available using `CodeExecutor.resolveExecutable("node")` (existing utility). If Node.js not found, set service status "failed" and skip daemon.

**`RemoteExecManager.initialize()`** (non-blocking):
1. Resolve Node.js executable path; abort if not found
2. Check if daemon is already running: `GET /ping` to `127.0.0.1:${port}`
3. If running → use existing daemon, set status "ok"
4. If not running → `nsIProcess.runwAsync` spawn `node addon/ssh-daemon/index.js --port ${port} --token-file ${tokenPath}`
5. Spawn call returns immediately (does NOT await readiness) — set status "starting"
6. Background polling (`setInterval` 500ms, max 5s) checks `/ping` until daemon responds
7. On ready → set status "ok"; on timeout → set status "failed"

```typescript
if (getPrefDynamic("security.remoteExec.enabled")) {
  try {
    const { default: remoteExecManager } = await import("../core/remote/RemoteExecManager");
    await remoteExecManager.startup();  // non-blocking: spawns daemon, returns immediately
    appStateManager.registerService("RemoteExecutor");
  } catch (e) {
    Zotero.debug("[Leadero] RemoteExecutor init error: " + e);
    appStateManager.setServiceStatus("RemoteExecutor", "failed");
  }
}
```

### 6.2 Shutdown (shutdownSequence.ts)

Insert after `mcpClient.disconnectAll()` (after line 25):

```typescript
try {
  const { default: remoteExecManager } = await import("../core/remote/RemoteExecManager");
  await remoteExecManager.destroy();  // POST /shutdown + kill nsIProcess
} catch (e) { Zotero.debug("[Leadero] RemoteExecutor shutdown error: " + e); }
```

**`RemoteExecManager.destroy()`**:
1. `POST /shutdown` — daemon closes all SSH connections gracefully
2. Wait 2 seconds for graceful exit
3. If still running → `proc.kill()`
4. Clear daemon process reference

### 6.3 Master Switch Behavior

When user disables `security.remoteExec.enabled`:
1. Kill daemon (same as shutdown destroy)
2. exec-remote tool becomes unavailable (ToolManager shows disabled state)
3. Agent's system prompt no longer injects machine list

When user re-enables:
- If `remote.daemonAutoStart=true` → spawn daemon immediately on pref change
- If `remote.daemonAutoStart=false` → daemon is lazy-spawned on first `exec-remote` call (if spawn fails, that call returns `execution_failed` with message "SSH daemon not running, click Start in Preferences to start it")

### bypassMode Interaction

When `security.bypassMode=all` is active, exec-remote is also bypassed (user has explicitly enabled bypass for all tools). However, `security.remoteExec.enabled` must still be `true` for the tool to be available at all.
When `security.bypassMode=whitelist`, exec-remote is blocked unless user explicitly adds it to the whitelist (since it is not a read-only tool).

---

## 7. Daemon Client (daemonClient.ts)

Communicates with daemon over localhost HTTP using `Zotero.HTTP.request` (same as MinerUClient).

### Key Methods

```typescript
class DaemonClient {
  private baseUrl: string;     // "http://127.0.0.1:${port}"
  private authToken: string;

  async ping(): Promise<DaemonHealth>
  async listMachines(): Promise<MachineStatus[]>
  async exec(request: ExecRequest): Promise<ExecResult>
  async testConnection(machineId: string): Promise<ConnectionTestResult>
  async upload(machineId: string, localPath: string, remotePath: string): Promise<void>
  async download(machineId: string, remotePath: string): Promise<{ contentBase64: string; encoding: string }>  // JSON with base64 content
  async shutdown(): Promise<void>
}
```

### Error Handling

Returns structured result objects (similar to MinerUClient's `{ success, error, ... }` pattern). daemon communication is synchronous request/response (not async task polling).

Network errors → `{ success: false, error: "Daemon not reachable" }`.
Timeout uses `Zotero.HTTP.request`'s built-in timeout parameter.

---

## 8. SSH Daemon (addon/ssh-daemon/index.js)

### Stack

- `http` (Node.js built-in) or `express` — lightweight HTTP server
- `ssh2` — SSH2 client protocol
- No other dependencies

### Key Responsibilities

1. **HTTP Server**: Listen on `127.0.0.1:${port}`, serve JSON API
2. **Token Auth**: Read token from `--token-file` arg, validate on every request
3. **Connection Pool**: Per-machine ssh2 connection management
   - Max connections per machine: configurable (default 2)
   - Lazy connect: establish SSH only when first exec targets that machine
   - Keep-alive: send keepalive packets every 30s
   - Auto-reconnect: on disconnect, retry up to 3 times with exponential backoff
4. **Command Execution**: Execute commands over SSH exec channel
   - Timeout per command: configurable
   - Capture stdout/stderr + exit code
   - Kill remote process on timeout (send SIGTERM, wait 3s, SIGKILL)
5. **File Transfer**: SFTP for upload/download
6. **Health Reporting**: Track connection state per machine
7. **Graceful Shutdown**: Close all SSH connections, exit cleanly on `/shutdown`

### Connection Security

- Bind only to `127.0.0.1` — no external access
- Token auth on every request
- SSH connections use user's existing keys (key path passed from Leadero)
- No credential caching in daemon memory beyond what ssh2 manages internally
- Command strings are not logged (only execution metadata: timestamp, machine, exit code, duration)

### SSH Auth Modes

| auth_type | Daemon Behavior |
|----------|----------------|
| `key` | `ssh2.connect({ privateKey: fs.readFileSync(keyPath), passphrase })` — passphrase from LoginManager |
| `password` | `ssh2.connect({ password })` — password from LoginManager |
| `agent` | `ssh2.connect({ agent: process.env.SSH_AUTH_SOCK })` — delegate to system ssh-agent |

---

## 9. Agent System Prompt Injection

When remote execution is enabled, the agent's system prompt includes available machines:

```
## Remote Execution

You have access to remote code execution via the `exec-remote` tool.
Current available machines:
{foreach machine in enabledMachines}
  - {machine.name} ({machine.host}): tags=[{machine.tags}], languages=[{detectedLanguages}]
{endfor}

Usage: Specify `machineId` to target a specific machine, or `tags` to route by capability.
Remote execution requires user approval — always explain why remote execution is needed.
```

Language detection happens during machine health check (daemon tests for `python3`, `node`, `bash`, `Rscript` existence on remote).

---

## 10. Preferences UI

### 10.1 Category: "Remote" (new)

Add as 8th category in `preferences.xhtml`, following the standard `pref-category` pattern.

### 10.2 Section: Code Executor

```
Code Executor (代码执行器)
├─ Default target: [Local ▼ / Remote / Ask every time]
├─ Timeout: [120] seconds
└─ Max output: [100] KB
```

### 10.3 Section: SSH Daemon

```
SSH Agent (SSH 代理服务)
├─ Enable SSH remote execution: [✓]          ← master switch, gates everything below
├─   Status: ● Connected (port 19521)         ← auto-detected
├─   Auto-start on Zotero launch: [✓]
├─   [Test Daemon] [Restart Daemon]
```

Uses MinerU pattern: `pref-sub-settings` gated by enable checkbox via `initToggleGating`.

**Test Daemon** button: Tests daemon process connectivity via `/ping`. Does NOT test any machine connections.
**Restart Daemon**: Kills and respawns daemon process.

### 10.4 Section: Remote Machines

```
Remote Machines (远程机器)                  [+ Add Machine]
┌──────────────────────────────────────────────────────────┐
│ Name         Host              Tags      Status    Del  │
│ Lab GPU      192.168.1.100     gpu,linux    ● OK       ×   │
│ Cluster      10.0.0.5          cluster     ◌ Down     ×   │
│ HPC Login    hpc.edu.cn        hpc         ● OK       ×   │
└──────────────────────────────────────────────────────────┘
```

Uses Agent List CRUD pattern: `richlistbox` + `renderGroupedList` + select → modal.

### 10.5 Machine Editor Modal

Uses Agent Editor modal pattern (`modal-overlay` + `modal-dialog` + sections).

**Section 1: Connection (基本连接)**
- Name: text input (required)
- Host: text input (required, placeholder: "192.168.1.100")
- Port: number input (default 22, min 1, max 65535)
- User: text input (required, placeholder: "zhang")

**Section 2: Authentication (认证方式) — collapsible**
- Auth type: menulist (SSH Key / Password / SSH Agent)
  - SSH Key selected → show: Key path input + Browse button + optional Passphrase (password input)
  - Password selected → show: Password (password input)
  - SSH Agent selected → show: description text only ("Uses system ssh-agent")
- Browse button → `nsIFilePicker.file` for selecting private key file (filter: files only, no directories)
  Validate on save: file exists and is readable; no strict extension enforcement (key formats vary)

**Section 3: Advanced (高级设置) — collapsible**
- Tags: text input (comma-separated, placeholder: "gpu,linux,cuda")
- Working directory: text input (placeholder: "/home/zhang/projects")
- Max connections: number input (default 2)
- Default machine: checkbox (mutually exclusive, like agent default)

**Footer**: `[Test Connection] [Save] [Cancel]`

Test Connection triggers async SSH ping + language detection. Results shown in `modal-status-bar`:
```
● Connected (latency: 12ms)
python3: ✓  node: ✓  bash: ✓  Rscript: ✕
```

### 10.6 ApprovalCard Enhancement

exec-remote's ApprovalCard shows:
```
┌─────────────────────────────────────────────────┐
│ ⚠ Remote Code Execution                         │
│                                                   │
│ Machine: Lab GPU Server (192.168.1.100)          │
│ Language: python                                 │
│ Command:                                          │
│   import torch                                    │
│   print(torch.cuda.is_available())                │
│   print(torch.cuda.get_device_name(0))            │
│                                                   │
│ [Block] [Allow Once] [Allow Session]             │
└─────────────────────────────────────────────────┘
```

Warning text: "This code will run on a remote machine with full shell access."

---

## 11. i18n Keys (zh-CN FTL)

```
pref-category-remote = Remote Execution
pref-category-remote-desc = SSH remote code execution configuration

pref-remote-executor-section = Code Executor
pref-remote-executor-target = Default Target
pref-remote-executor-target-local = Local
pref-remote-executor-target-remote = Remote
pref-remote-executor-target-ask = Ask Every Time
pref-remote-executor-timeout = Timeout (seconds)
pref-remote-executor-max-output = Max Output (KB)

pref-remote-daemon-section = SSH Agent
pref-remote-daemon-enable = Enable SSH remote execution
pref-remote-daemon-enable-desc = Start SSH agent daemon for remote code execution
pref-remote-daemon-status = Status
pref-remote-daemon-auto-start = Auto-start on Zotero launch
pref-remote-daemon-test = Test Connection
pref-remote-daemon-restart = Restart Daemon
pref-remote-daemon-connected = Connected
pref-remote-daemon-disconnected = Not Running
pref-remote-daemon-starting = Starting...

pref-remote-machines-section = Remote Machines
pref-remote-machines-add = Add Machine
pref-remote-machines-empty = No remote machines configured
pref-remote-machines-col-name = Name
pref-remote-machines-col-host = Host
pref-remote-machines-col-tags = Tags
pref-remote-machines-col-status = Status

pref-remote-name-label = Name
pref-remote-name-placeholder = e.g. Lab GPU Server
pref-remote-host-label = Host
pref-remote-host-placeholder = e.g. 192.168.1.100
pref-remote-port-label = Port
pref-remote-user-label = User
pref-remote-user-placeholder = e.g. zhang
pref-remote-auth-label = Authentication
pref-remote-auth-key = SSH Key (recommended)
pref-remote-auth-password = Password
pref-remote-auth-agent = SSH Agent (system)
pref-remote-key-path-label = Private Key Path
pref-remote-key-path-placeholder = ~/.ssh/id_rsa
pref-remote-key-passphrase-label = Key Passphrase
pref-remote-password-label = Password
pref-remote-agent-desc = Uses system SSH agent. Run ssh-add first.
pref-remote-tags-label = Tags
pref-remote-tags-placeholder = gpu, linux, cuda
pref-remote-working-dir-label = Working Directory
pref-remote-working-dir-placeholder = /home/zhang/projects
pref-remote-pool-size-label = Max Connections
pref-remote-default-label = Set as default machine

pref-remote-save = Save
pref-remote-cancel = Cancel
pref-remote-delete-confirm = Delete "{ $name }"? All stored credentials will be removed.
pref-remote-saved = Machine saved
pref-remote-deleted = Machine deleted
pref-remote-test-connected = Connected (latency: { $ms }ms)
pref-remote-test-failed = Connection failed: { $error }
pref-remote-test-lang = { $lang }: ✓
pref-remote-test-lang-missing = { $lang }: ✕

pref-remote-approval-title = Remote Code Execution
pref-remote-approval-warning = This code will run on a remote machine with full shell access.
pref-remote-approval-machine = Machine
pref-remote-approval-command = Command
```

---

## 12. Command Injection Prevention

### SSH exec Channel Reality

**CRITICAL**: `ssh2`'s `exec(command)` sends the command string through the remote shell (`$SHELL -c command`). It does NOT use raw execve arguments. This means the user's code passes through remote shell interpretation — all shell metacharacters, environment variable expansions, and backtick substitutions are live.

### Defense Strategy

**Write-to-temp-file-then-execute** — the daemon ALWAYS:
1. Writes user code to a temporary file on the remote machine via SFTP (e.g., `/tmp/leadero-exec-{uuid}.{ext}`)
2. Executes the temp file: `ssh2.exec("bash {tempFile}")` or `ssh2.exec("python3 {tempFile}")` — no shell metacharacters from user code
3. Captures stdout/stderr from the exec channel
4. Cleans up the temp file after execution (success or failure)

This approach:
- Eliminates all remote shell injection vectors (user code never touches the remote command string)
- Supports arbitrary user code including multi-line scripts, complex bash, etc.
- Isolates the execution boundary cleanly
- Works consistently across all languages (bash/python/node/rscript)

**Never**: Construct commands via string concatenation with user-provided values. Never pass user code as a shell argument.

---

## 13. Remote Process Control

When timeout or cancellation occurs:

1. Daemon sends `SIGTERM` to the remote process via SSH channel (`channel.signal('TERM')`)
2. Waits 3 seconds for graceful exit
3. Sends `SIGKILL` if still running (`channel.signal('KILL')`)
4. Returns `{ timedOut: true, stdout: partial_output, exitCode: -1 }`
5. Logs execution metadata (no command content) for audit trail

**Process tracking**: Daemon maintains `activeChannels: Map<execId, ssh2.Channel>` to map pending executions to their SSH channels. Channel reference is removed on completion or kill.

### Zombie Process Prevention

Daemon tracks all spawned remote processes. On shutdown (`/shutdown`), it:
1. Lists all active remote processes from `activeChannels`
2. Sends SIGTERM to each via `channel.signal('TERM')`
3. Waits 2 seconds
4. Sends SIGKILL to survivors via `channel.signal('KILL')`
5. Closes all SSH connections
6. Exits

---

## 14. Audit Trail (SQLite)

```sql
CREATE TABLE IF NOT EXISTS leadero_remote_exec_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  machine_id TEXT NOT NULL,
  language   TEXT NOT NULL,
  command_preview TEXT,              -- First 200 chars of code (no full command stored)
  decision   TEXT NOT NULL,           -- 'allowed' | 'blocked'
  approver   TEXT NOT NULL DEFAULT 'user'  -- always 'user' (user clicked Allow or Block)
  exit_code  INTEGER,
  duration_ms INTEGER,
  created_at INTEGER NOT NULL
);
```

Auto-clean: Delete entries older than 30 days on startup (similar to experience_log cleanup).

---

## 15. Implementation Phases

### Phase 1: Core Infrastructure [shippable independently]
- MachineRegistry (SQLite schema + CRUD)
- SSH Daemon (addon/ssh-daemon/index.js with basic HTTP + ssh2)
- RemoteExecManager (lifecycle: spawn/ping/shutdown)
- daemonClient (XHR communication)
- servicesInit/shutdownSequence hooks
- **Deliverable**: Single machine can execute code remotely via hardcoded tool call

### Phase 2: Tool Integration [depends on Phase 1]
- exec-remote tool definition + handler
- ToolManager/PermissionManager hooks (WRITE_TOOL_IDS, ALWAYS_CONFIRM)
- RemoteExecutor execution flow
- Error type mapping
- **Deliverable**: Full tool chain with approval and security hooks

### Phase 3: UI [depends on Phase 1]
- Preferences "Remote" category (xhtml + css)
- Machine list (renderGroupedList pattern)
- Machine editor modal (Agent modal pattern)
- Test connection UI (MinerU pattern)
- i18n (zh-CN + en-US FTL)
- **Deliverable**: User can manage machines through Preferences

### Phase 4: Agent Experience [depends on Phase 2+3]
- System prompt injection (machine list + usage guidance)
- ApprovalCard customization for remote execution
- Audit trail logging
- Language detection on remote machines
- **Deliverable**: Agents can discover and use remote machines

### Phase 5: Polish [depends on Phase 4]
- File upload/download tool integration
- Connection health monitoring in background
- Machine status indicator in toolbar/status bar
- Error recovery and retry logic
- **Deliverable**: Production-ready multi-machine orchestration

---

## 16. Risks and Mitigations

| Risk | Mitigation |
|------|-----------|
| Daemon crash during execution | Detect via ping failure, show error, offer restart |
| SSH key passphrase in memory | Use LoginManager, minimize memory lifetime |
| Remote process orphaned on daemon kill | Zombie prevention (Section 13) |
| Token sniffing on localhost | CSPRNG token + 0600 file permissions |
| Command injection via agent | Write-to-temp-file-then-execute pattern (Section 12) |
| Approval fatigue (every remote call) | Session-level allow_session caching |
| Large output consuming context | maxOutputLength truncation (reuse codeExec pattern) |
| Node.js not installed | Detect on init, show clear error message |
| ssh2 npm dependency not available | Bundle node_modules in addon (like design decision) |
| Port conflict with other services | Configurable port, fallback to random port |
