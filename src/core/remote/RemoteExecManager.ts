import { getPref } from "../../utils/prefs";
import daemonClient from "./daemonClient";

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
   */
  async startup(): Promise<void> {
    this.daemonReady = false;

    const port = this.getPort();

    // Check if already running
    daemonClient.setConnection(`http://127.0.0.1:${port}`, "");
    const health = await daemonClient.ping();
    if (health.status === "ok") {
      this.daemonReady = true;
      return;
    }

    // Resolve node path
    const nodeExe = this.resolveNodePath();
    if (!nodeExe) {
      throw new Error("Node.js not found. SSH daemon requires Node.js.");
    }

    // Generate auth token
    this.authToken = this.generateToken();

    // Spawn daemon: node index.js --port <port> --token <token>
    const daemonDir = this.getDaemonDir();
    const daemonEntry = daemonDir +
      (daemonDir.endsWith("/") || daemonDir.endsWith("\\") ? "" : "/") + "index.js";

    try {
      const Cc = (Components.classes as any);
      const Ci = (Components.interfaces as any);

      const nodeFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      nodeFile.initWithPath(nodeExe);

      const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
      proc.init(nodeFile);
      try { proc.startHidden = true; } catch (e) {         Zotero.debug("[Leadero] src\core\remote\RemoteExecManager: " + e);  /* older runtime */ }

      const observer = {
        observe: (_subject: any, topic: string) => {
          if (topic === "process-finished" || topic === "process-failed") {
            // Daemon exited unexpectedly — will be detected by ping
          }
        },
      };

      const args = [daemonEntry, "--port", String(port), "--token", this.authToken];
      proc.runwAsync(args, args.length, observer);
      this.processRef = proc;

      // Start background polling for readiness
      this.startPolling(port);
    } catch (e: any) {
      throw new Error(`Failed to spawn SSH daemon: ${e.message}`, { cause: e });
    }
  }

  private startPolling(port: number): void {
    if (this.pingTimer) clearInterval(this.pingTimer);

    let attempts = 0;
    const maxAttempts = 10;

    this.pingTimer = (setInterval(() => {
      attempts++;
      if (attempts > maxAttempts) {
        clearInterval(this.pingTimer as any);
        this.pingTimer = null;
        return;
      }

      daemonClient.setConnection(`http://127.0.0.1:${port}`, this.authToken);
      daemonClient.ping().then((health) => {
        if (health.status === "ok") {
          this.daemonReady = true;
          if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
          }
        }
      }).catch(() => {
        // keep polling
      });
    }, 500) as unknown as number);
  }

  async destroy(): Promise<void> {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }

    this.daemonReady = false;

    try {
      await daemonClient.shutdown();
    } catch (e) {       Zotero.debug("[Leadero] src\core\remote\RemoteExecManager: " + e);  /* best-effort */ }

    if (this.processRef) {
      try {
        if (this.processRef.isRunning) {
          this.processRef.kill();
        }
      } catch (e) {         Zotero.debug("[Leadero] src\core\remote\RemoteExecManager: " + e);  /* already exited */ }
      this.processRef = null;
    }
  }

  private resolveNodePath(): string | null {
    const Cc = (Components.classes as any);
    const Ci = (Components.interfaces as any);
    const Services = (globalThis as any).Services as any;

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
        } catch (e) {           Zotero.debug("[Leadero] src\core\remote\RemoteExecManager: " + e);  /* skip */ }
      }
    }
    return null;
  }

  private getDaemonDir(): string {
    const dir = (Components.classes as any)["@mozilla.org/file/directory-service;1"]
      .getService((Components.interfaces as any).nsIProperties)
      .get("ProfD", (Components.interfaces as any).nsIFile);
    const extDir = dir.clone();
    extDir.append("extensions");
    extDir.append("leadero");
    return extDir.path;
  }

  private getPort(): number {
    return (getPref("remote.daemonPort" as any) as number) ?? 19521;
  }

  private generateToken(): string {
    const Cc = (Components.classes as any);
    const Ci = (Components.interfaces as any);
    const rng = Cc["@mozilla.org/security/random-generator;1"]
      .createInstance(Ci.nsIRandomGenerator);
    const bytes = new Uint8Array(32);
    rng.nextBytes(bytes);
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
}

export default RemoteExecManager.getInstance();
