/**
 * Code execution engine for Leadero.
 *
 * Supports multiple languages via nsIProcess (SpiderMonkey XPCOM).
 * JavaScript runs in a sandbox (evalInSandbox); other languages
 * spawn external processes.
 */

import { getPref } from "../../utils/prefs";

// ── Types ────────────────────────────────────────────────

export interface ExecutionResult {
  success: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
  language: string;
}

export interface ExecutionOptions {
  language: string;
  code: string;
  timeout?: number;
  workingDir?: string;
  args?: string[];
  /** Skill parameters passed by the AI — injected as __args__ variable or CLI arg */
  inputArgs?: Record<string, any>;
}

// ── Language config ──────────────────────────────────────

interface LanguageConfig {
  /** nsIProcess expects an nsIFile; pass the *basename* of the executable */
  command: string;
  /** Arguments before the temp-file path */
  args: string[];
  /** Temp file extension */
  ext: string;
}

const LANGUAGE_CONFIG: Record<string, LanguageConfig> = {
  python: { command: "python", args: [], ext: "py" },
  node: { command: "node", args: [], ext: "js" },
  powershell: { command: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-File"], ext: "ps1" },
  bash: { command: "bash", args: [], ext: "sh" },
  rscript: { command: "Rscript", args: [], ext: "R" },
};

// ── CodeExecutor ─────────────────────────────────────────

export class CodeExecutor {
  private static instance: CodeExecutor;

  static getInstance(): CodeExecutor {
    if (!CodeExecutor.instance) {
      CodeExecutor.instance = new CodeExecutor();
    }
    return CodeExecutor.instance;
  }

  async execute(options: ExecutionOptions): Promise<ExecutionResult> {
    const { language, inputArgs } = options;

    if (language === "javascript") {
      return this.executeJavaScript(options.code, inputArgs);
    }

    const config = LANGUAGE_CONFIG[language];
    if (!config) {
      return {
        success: false,
        stdout: "",
        stderr: `Unsupported language: ${language}`,
        exitCode: -1,
        timedOut: false,
        language,
      };
    }

    const timeout = options.timeout || (getPref("security.codeExec.timeout") as number) || 300000;
    const maxLen = (getPref("security.codeExec.maxOutputLength") as number) || 100000;

    let tempPath: string | null = null;
    let argsPath: string | null = null;
    try {
      tempPath = this.writeTempFile(options.code, config.ext);

      // Write inputArgs to a temp JSON file so the script can read them
      if (inputArgs && Object.keys(inputArgs).length > 0) {
        argsPath = this.writeTempFile(JSON.stringify(inputArgs), "json");
      }

      const procArgs = [
        ...config.args,
        ...(!options.args ? [] : options.args),
        tempPath,
        ...(argsPath ? [argsPath] : []),
      ];
      const result = await this.runProcess(config.command, procArgs, timeout, options.workingDir);

      // Truncate oversized output
      if (result.stdout.length > maxLen) {
        result.stdout = result.stdout.substring(0, maxLen) + "\n... [output truncated]";
      }
      if (result.stderr.length > maxLen) {
        result.stderr = result.stderr.substring(0, maxLen) + "\n... [output truncated]";
      }

      return result;
    } catch (e) {
      return {
        success: false,
        stdout: "",
        stderr: (e as Error).message || String(e),
        exitCode: -1,
        timedOut: false,
        language,
      };
    } finally {
      if (tempPath) {
        this.cleanupTempFile(tempPath);
      }
      if (argsPath) {
        this.cleanupTempFile(argsPath);
      }
    }
  }

  // ── JavaScript via evalInSandbox ──────────────────────

  private executeJavaScript(code: string, inputArgs?: Record<string, any>): ExecutionResult {
    try {
      // Use evalInSandbox to run JS in an isolated scope instead of global eval
      const Cu = Components.utils as any;
      const sandbox: Record<string, any> = { __args__: inputArgs };
      const result = Cu.evalInSandbox(
        `(function(__args__) { ${code} })(__args__)`,
        sandbox,
        "1.8",
        "leadero://sandbox",
        1,
      );
      return {
        success: true,
        stdout: result !== undefined ? String(result) : "",
        stderr: "",
        exitCode: 0,
        timedOut: false,
        language: "javascript",
      };
    } catch (e: any) {
      return {
        success: false,
        stdout: "",
        stderr: e?.message || String(e),
        exitCode: 1,
        timedOut: false,
        language: "javascript",
      };
    }
  }

  // ── External process via nsIProcess ───────────────────

  /**
   * Resolve a command name (e.g. "python") to an nsIFile by searching PATH.
   * Returns null if the executable cannot be found.
   */
  private resolveExecutable(command: string): any {
    const Cc = (Components.classes as any);
    const Ci = (Components.interfaces as any);

    const createFile = (path: string) => {
      try {
        const file = Cc["@mozilla.org/file/local;1"]
          .createInstance(Ci.nsIFile);
        file.initWithPath(path);
        return file;
      } catch {
        return null;
      }
    };

    // If command is already an absolute path, use it directly
    if (command.includes("/") || command.includes("\\")) {
      const file = createFile(command);
      if (file && file.exists()) return file;
      return null;
    }

    // Search system PATH
    const env = Cc["@mozilla.org/process/environment;1"]
      .getService(Ci.nsIEnvironment);
    const pathStr = env.get("PATH") || "";

    const extensions = (navigator.platform || "").startsWith("Win")
      ? [".exe", ".cmd", ".bat", ""] : [""];

    // Split by both ; and : to handle any platform
    for (const dir of pathStr.split(/[;:]/)) {
      const dirTrimmed = dir.trim();
      if (!dirTrimmed) continue;

      for (const ext of extensions) {
        const candidate = dirTrimmed + "/" + command + ext;
        const file = createFile(candidate);
        if (file && file.exists() && file.isExecutable()) return file;
      }
    }

    return null;
  }

  private runProcess(
    command: string,
    args: string[],
    timeout: number,
    workingDir?: string,
  ): Promise<ExecutionResult> {
    return new Promise((resolve) => {
      try {
        const Cc = (Components.classes as any);
        const Ci = (Components.interfaces as any);

        const executable = this.resolveExecutable(command);
        if (!executable) {
          resolve({
            success: false,
            stdout: "",
            stderr: `Executable not found: ${command}. Make sure it is installed and on your PATH.`,
            exitCode: -1,
            timedOut: false,
            language: "",
          });
          return;
        }

        const proc = Cc["@mozilla.org/process/util;1"]
          .createInstance(Ci.nsIProcess);

        proc.init(executable);

        const stdoutBuf: string[] = [];
        const stderrBuf: string[] = [];
        let settled = false;
        let extraTime = 0; // additional time granted by user

        const finish = (timedOut: boolean) => {
          if (settled) return;
          settled = true;
          timer.cancel();
          resolve({
            success: !timedOut && proc.exitValue === 0,
            stdout: stdoutBuf.join(""),
            stderr: stderrBuf.join(""),
            exitCode: timedOut ? -1 : (proc.exitValue || 0),
            timedOut,
            language: "",
          });
        };

        // Non-blocking: runw(false) keeps UI responsive
        proc.runw(
          false,
          args,
          args.length,
          null,
          {
            onData: (data: string) => {
              stdoutBuf.push(data);
            },
          },
          {
            onData: (data: string) => {
              stderrBuf.push(data);
            },
          },
        );

        let elapsed = 0;
        const pollInterval = 500;
        const timer = (Components.classes as any)
          .createInstance(Ci.nsITimer);

        timer.initWithCallback(
          {
            notify: () => {
              try {
                if (proc.isRunning) {
                  elapsed += pollInterval;
                  const totalTime = timeout + extraTime;
                  if (elapsed >= totalTime) {
                    // Ask user: wait longer or kill?
                    const choice = this.showTimeoutDialog(elapsed, extraTime > 0);
                    if (choice === "wait") {
                      // Grant another timeout period
                      extraTime += timeout;
                      return; // keep polling
                    }
                    // User chose kill
                    try { proc.kill(); } catch { /* already exited */ }
                    finish(true);
                  }
                  return;
                }
              } catch {
                // Process already exited
              }
              finish(false);
            },
          },
          pollInterval,
          Ci.nsITimer.TYPE_REPEATING_SLACK,
        );
      } catch (e) {
        resolve({
          success: false,
          stdout: "",
          stderr: (e as Error).message || String(e),
          exitCode: -1,
          timedOut: false,
          language: "",
        });
      }
    });
  }

  // ── Timeout dialog ────────────────────────────────────

  /**
   * Show a dialog when process exceeds timeout.
   * Returns "wait" (continue running) or "kill" (terminate).
   */
  private showTimeoutDialog(elapsed: number, alreadyExtended: boolean): "wait" | "kill" {
    const Ci = Components.interfaces as any;
    const Services = (globalThis as any).Services as any;

    const seconds = Math.round(elapsed / 1000);
    const msg = alreadyExtended
      ? `The process has been running for ${seconds}s (beyond extended timeout). What would you like to do?`
      : `The process has been running for ${seconds}s and exceeded the timeout. What would you like to do?`;

    const flags =
      Ci.nsIPrompt.BUTTON_POS_0 * Ci.nsIPrompt.BUTTON_TITLE_IS_STRING +
      Ci.nsIPrompt.BUTTON_POS_1 * Ci.nsIPrompt.BUTTON_TITLE_IS_STRING;

    const result = Services.prompt.confirmEx(
      null,
      "Leadero — Process Timeout",
      msg,
      flags,
      "Continue Waiting",
      "Terminate Process",
      null, null, {},
    );

    // 0 = Continue Waiting, 1 = Terminate
    return result === 0 ? "wait" : "kill";
  }

  // ── Temp file management ──────────────────────────────

  private writeTempFile(code: string, ext: string): string {
    const Cc = (Components.classes as any);
    const Ci = (Components.interfaces as any);

    const tmpDir = (Zotero as any).getTempDirectory?.()
      || Cc["@mozilla.org/file/directory-service;1"]
        .getService(Ci.nsIProperties)
        .get("TmpD", Ci.nsIFile);

    const file = tmpDir.clone();
    file.append(`leadero-exec-${Date.now()}.${ext}`);

    // Write using Zotero's file utilities
    const { Zotero: Z } = globalThis as any;
    if (Z?.File?.putContentsAsync) {
      // Sync wrapper — write temp files are small so this is acceptable
      const stream = Cc["@mozilla.org/network/file-output-stream;1"]
        .createInstance(Ci.nsIFileOutputStream);
      stream.init(file, -1, -1, 0);
      // BOM-less UTF-8
      const converter = Cc["@mozilla.org/intl/converter-output-stream;1"]
        .createInstance(Ci.nsIConverterOutputStream);
      converter.init(stream, "UTF-8", 0, 0);
      converter.writeString(code);
      converter.close();
    }

    return file.path;
  }

  private cleanupTempFile(path: string): void {
    try {
      const Cc = (Components.classes as any);
      const Ci = (Components.interfaces as any);
      const file = Cc["@mozilla.org/file/local;1"]
        .createInstance(Ci.nsIFile);
      file.initWithPath(path);
      if (file.exists()) {
        file.remove(false);
      }
    } catch {
      // Best-effort cleanup
    }
  }
}

export default CodeExecutor.getInstance();
