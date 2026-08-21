import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import { toErrorMessage } from "../../utils/error";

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
  machineName?: string;
  credentials?: {
    authType: string;
    authRef: string;
    host: string;
    port: number;
    user: string;
    passphrase?: string;
    password?: string;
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
  private baseUrl = "";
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

    const resp = await Zotero.HTTP.request(method, url, {
      body: body ? JSON.stringify(body) : undefined,
      headers,
      responseType: "json",
      timeout: timeout ?? 10000,
    });

    return (resp.response) as T;
  }

  async ping(): Promise<DaemonHealth> {
    try {
      return await this.request<DaemonHealth>("GET", "/ping");
    } catch (e: any) {
      return { status: "error", error: toErrorMessage(e, "Daemon not reachable") };
    }
  }

  async exec(request: ExecRequest): Promise<ExecResult> {
    try {
      return await this.request<ExecResult>(
        "POST", "/exec", request,
        (request.timeout ?? 120) * 1000,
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
        error: toErrorMessage(e, "Daemon request failed"),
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
      return { success: false, error: toErrorMessage(e, "Connection test failed") };
    }
  }

  async shutdown(): Promise<void> {
    try {
      await this.request("POST", "/shutdown", {}, 5000);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\remote\daemonClient: " + e);
      // best-effort
    }
  }
}

export default new DaemonClient();
