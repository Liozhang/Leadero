import machineRegistry from "./MachineRegistry";
import daemonClient from "./daemonClient";
import type { ExecResult } from "./daemonClient";
import type { Machine } from "./types";
import { getPref } from "../../utils/prefs";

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
  private authToken = "";

  static getInstance(): RemoteExecutor {
    if (!RemoteExecutor._instance) {
      RemoteExecutor._instance = new RemoteExecutor();
    }
    return RemoteExecutor._instance;
  }

  setAuthToken(token: string): void {
    this.authToken = token;
  }

  async execute(options: RemoteExecOptions): Promise<ExecResult> {
    const { machineId, tags, language, code, timeout, workingDir } = options;

    // 1. Resolve target machine
    const machine = await this.resolveMachine(machineId, tags);
    if (!machine) {
      return {
        success: false, stdout: "", stderr: "", exitCode: -1, timedOut: false,
        machineId: machineId || "", machineName: "",
        error: machineId
          ? `Machine "${machineId}" not found`
          : tags
            ? `No machine matching tags: ${tags.join(", ")}`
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

    // 2. Fetch credentials from LoginManager
    const credentials = await this.getCredentials(machine);

    // 3. Build exec request
    const execTimeout = timeout ?? (getPref("remote.timeout" as any) as number) ?? 120;

    // 4. Delegate to daemon
    const port = (getPref("remote.daemonPort" as any) as number) || 19521;
    daemonClient.setConnection(`http://127.0.0.1:${port}`, this.authToken);

    const result = await daemonClient.exec({
      machineId: machine.id,
      language,
      code,
      timeout: execTimeout,
      workingDir: workingDir || machine.workingDir,
      credentials: {
        authType: credentials.authType,
        authRef: credentials.authRef,
      },
    });

    // Fill in machineName if daemon didn't
    if (result && !result.machineName) {
      result.machineName = machine.name;
    }

    return result;
  }

  private async resolveMachine(machineId?: string, tags?: string[]): Promise<Machine | null> {
    if (machineId) {
      return await machineRegistry.getMachine(machineId);
    }
    if (tags && tags.length > 0) {
      const candidates = await machineRegistry.getByTags(tags);
      candidates.sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return 0;
      });
      return candidates[0] || null;
    }
    // Fall back to default machine
    const all = await machineRegistry.listMachines();
    return all.find((m) => m.isDefault && m.enabled) || null;
  }

  private async getCredentials(machine: Machine): Promise<{
    authType: string;
    authRef: string;
    host: string;
    port: number;
    user: string;
    [key: string]: string | number;
  }> {
    const creds: Record<string, string | number> = {
      authType: machine.authType,
      authRef: machine.authRef,
      host: machine.host,
      port: machine.port,
      user: machine.user,
    };

    if (machine.authType === "key" || machine.authType === "password") {
      try {
        const Services = (globalThis as any).Services;
        const logins = await Services.logins.searchLoginsAsync({
          origin: "chrome://leadero",
          httpRealm: `Leadero SSH: ${machine.id}`,
        });
        const login = logins.find((l: any) => l.username === machine.id);
        if (login?.password) {
          if (machine.authType === "key") {
            creds.passphrase = login.password;
          } else {
            creds.password = login.password;
          }
        }
      } catch { /* no stored credential */ }
    }

    return creds as any;
  }
}

export default RemoteExecutor.getInstance();
