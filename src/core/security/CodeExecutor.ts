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
  /** Bare command name — resolved to full path by resolveExecutable() at runtime */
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
    let stdoutPath: string | null = null;
    let stderrPath: string | null = null;
    try {
      tempPath = this.writeTempFile(options.code, config.ext);

      // Write inputArgs to a temp JSON file so the script can read them
      if (inputArgs && Object.keys(inputArgs).length > 0) {
        argsPath = this.writeTempFile(JSON.stringify(inputArgs), "json");
      }

      // Create temp files for stdout/stderr capture via shell redirection
      stdoutPath = this.createEmptyTempFile("stdout");
      stderrPath = this.createEmptyTempFile("stderr");

      const procArgs = [
        ...config.args,
        ...(!options.args ? [] : options.args),
        tempPath,
        ...(argsPath ? [argsPath] : []),
      ];
      const result = await this.runProcess(
        config.command, procArgs, timeout, options.workingDir,
        stdoutPath, stderrPath,
      );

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
      if (stdoutPath) {
        this.cleanupTempFile(stdoutPath);
      }
      if (stderrPath) {
        this.cleanupTempFile(stderrPath);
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

    // Use platform-specific separator: ; on Windows, : on Unix
    const separator = (navigator.platform || "").startsWith("Win") ? ";" : ":";
    for (const dir of pathStr.split(separator)) {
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

  /**
   * Run an external process via nsIProcess, capturing stdout/stderr through
   * shell redirection to temp files.
   *
   * nsIProcess.runw() only accepts (blocking, args, count) — callback-based
   * output capture is NOT supported. We work around this by wrapping the
   * command in a platform shell (cmd.exe / sh) that redirects stdout/stderr
   * to temp files, then reading those files after the process exits.
   */
  private runProcess(
    command: string,
    args: string[],
    timeout: number,
    workingDir: string | undefined,
    stdoutPath: string,
    stderrPath: string,
  ): Promise<ExecutionResult> {
    return new Promise((resolve) => {
      try {
        const Cc = (Components.classes as any);
        const Ci = (Components.interfaces as any);

        const isWindows = (navigator.platform || "").startsWith("Win");

        // Resolve the executable to an absolute path
        const resolved = this.resolveExecutable(command);
        if (!resolved) {
          resolve({
            success: false,
            stdout: "",
            stderr: `Executable not found: ${command}. Ensure it is installed and in your system PATH.`,
            exitCode: -1,
            timedOut: false,
            language: "",
          });
          return;
        }
        const resolvedPath = (resolved as any).path as string;

        // Build the full command line that the shell will execute
        const fullCommand = this.buildShellCommand(
          resolvedPath, args, stdoutPath, stderrPath, isWindows,
        );

        // Resolve the shell executable
        const shellCommand = isWindows ? "cmd.exe" : "/bin/sh";
        const shellExe = this.resolveExecutable(shellCommand);
        if (!shellExe) {
          resolve({
            success: false,
            stdout: "",
            stderr: `Shell not found (${shellCommand}) for output redirection.`,
            exitCode: -1,
            timedOut: false,
            language: "",
          });
          return;
        }

        const shellArgs = isWindows
          ? ["/s", "/c", fullCommand]
          : ["-c", fullCommand];

        const proc = Cc["@mozilla.org/process/util;1"]
          .createInstance(Ci.nsIProcess);
        proc.init(shellExe);

        // Note: nsIProcess JS API does not expose a working-directory setter.
        // The workingDir parameter is accepted for future compatibility but
        // currently cannot be applied via nsIProcess.runw().

        // Non-blocking: runw(false) keeps UI responsive
        proc.runw(false, shellArgs, shellArgs.length);

        let settled = false;
        let extraTime = 0; // additional time granted by user

        const finish = (timedOut: boolean) => {
          if (settled) return;
          settled = true;
          timer.cancel();

          let stdout = "";
          let stderr = "";
          try { stdout = this.readOutputFile(stdoutPath); } catch { /* empty */ }
          try { stderr = this.readOutputFile(stderrPath); } catch { /* empty */ }

          resolve({
            success: !timedOut && proc.exitValue === 0,
            stdout,
            stderr,
            exitCode: timedOut ? -1 : (proc.exitValue || 0),
            timedOut,
            language: "",
          });
        };

        let elapsed = 0;
        const pollInterval = 500;
        const timer = Cc["@mozilla.org/timer;1"]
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

  /**
   * Build a shell command string that runs the target command with arguments
   * and redirects stdout/stderr to the given file paths.
   */
  private buildShellCommand(
    command: string,
    args: string[],
    stdoutPath: string,
    stderrPath: string,
    isWindows: boolean,
  ): string {
    if (isWindows) {
      // cmd.exe /s /c: strips outer quotes, executes inner verbatim.
      // Wrap each path in double quotes to handle spaces.
      const q = (s: string) => `"${s}"`;
      const cmdLine = `${q(command)} ${args.map(a => q(a)).join(" ")} > ${q(stdoutPath)} 2> ${q(stderrPath)}`;
      return `"${cmdLine}"`;
    }

    // Unix /bin/sh: single-quote arguments (escape internal single quotes)
    const esc = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'";
    const argStr = args.map(a => esc(a)).join(" ");
    return `${esc(command)} ${argStr} > ${esc(stdoutPath)} 2> ${esc(stderrPath)}`;
  }

  /**
   * Create an empty temp file and return its absolute path.
   */
  private createEmptyTempFile(label: string): string {
    const Cc = (Components.classes as any);
    const Ci = (Components.interfaces as any);

    const tmpDir = (Zotero as any).getTempDirectory?.()
      || Cc["@mozilla.org/file/directory-service;1"]
        .getService(Ci.nsIProperties)
        .get("TmpD", Ci.nsIFile);

    const file = tmpDir.clone();
    file.append(`leadero-${label}-${Date.now()}.txt`);

    // Touch the file so it exists for shell redirection
    const stream = Cc["@mozilla.org/network/file-output-stream;1"]
      .createInstance(Ci.nsIFileOutputStream);
    stream.init(file, -1, -1, 0);
    stream.close();

    return file.path;
  }

  /**
   * Read the contents of a temp output file, returning "" if the file
   * does not exist or is empty.
   */
  private readOutputFile(path: string): string {
    const Cc = (Components.classes as any);
    const Ci = (Components.interfaces as any);

    const file = Cc["@mozilla.org/file/local;1"]
      .createInstance(Ci.nsIFile);
    file.initWithPath(path);

    if (!file.exists() || file.fileSize === 0) {
      return "";
    }

    // Use Zotero.File.getContents when available; fall back to manual read
    const Z = (globalThis as any).Zotero;
    if (Z?.File?.getContents) {
      return Z.File.getContents(file);
    }

    const stream = Cc["@mozilla.org/network/file-input-stream;1"]
      .createInstance(Ci.nsIFileInputStream);
    stream.init(file, -1, -1, 0);

    const converter = Cc["@mozilla.org/intl/converter-input-stream;1"]
      .createInstance(Ci.nsIConverterInputStream);
    converter.init(stream, "UTF-8", 0, 0);

    const parts: string[] = [];
    let out: any;
    while (converter.readString(4096, (out = {}))) {
      parts.push(out.value);
    }
    converter.close();

    return parts.join("");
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

    // Write using XPCOM stream API (works on all Zotero versions)
    const stream = Cc["@mozilla.org/network/file-output-stream;1"]
      .createInstance(Ci.nsIFileOutputStream);
    stream.init(file, -1, -1, 0);
    // BOM-less UTF-8
    const converter = Cc["@mozilla.org/intl/converter-output-stream;1"]
      .createInstance(Ci.nsIConverterOutputStream);
    converter.init(stream, "UTF-8", 0, 0);
    converter.writeString(code);
    converter.close();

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
