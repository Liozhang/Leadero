import { toErrorMessage } from '../../utils/error';

/**
 * Code execution engine for Leadero.
 * JavaScript execution strategy:
 *   1. Prefer Node.js subprocess — can be killed on timeout.
 *      Note: fallback sandbox cannot interrupt synchronous infinite loops.
 *   2. Fallback: Cu.Sandbox with null principal (no file/network/XPCOM access).
 * Other languages spawn external processes via runwAsync + observer pattern.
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
  /** M-2: cancellation from the tool-executor race timeout (or engine cancel)
   * — aborts the underlying process tree instead of letting it run on. */
  signal?: AbortSignal;
}

// ── Language config ──────────────────────────────────────

interface LanguageConfig {
  /** Bare command name — resolved to full path by resolveExecutable() at runtime.
   *  First entry is primary; subsequent entries are fallbacks (e.g. python3). */
  commands: string[];
  /** Arguments before the temp-file path */
  args: string[];
  /** Temp file extension */
  ext: string;
}

const LANGUAGE_CONFIG: Record<string, LanguageConfig> = {
  python: { commands: ["python", "python3"], args: [], ext: "py" },
  node: { commands: ["node"], args: [], ext: "js" },
  powershell: { commands: ["powershell.exe"], args: ["-NoProfile", "-NonInteractive", "-File"], ext: "ps1" },
  bash: { commands: ["bash"], args: [], ext: "sh" },
  rscript: { commands: ["Rscript"], args: [], ext: "R" },
};

// H-9: hard ceiling for any execution timeout, regardless of source (LLM
// tool args, prefs, or programmatic callers). Without it the guard-timer kill
// dialog can be deferred indefinitely while a hidden process keeps running.
const HARD_TIMEOUT_CAP_MS = 600_000;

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
      // L-34: the early return used to skip the maxOutputLength truncation —
      // JS results were returned unbounded (memory spike on huge strings).
      const jsResult = await this.executeJavaScript(
        options.code, inputArgs, options.timeout, options.signal,
      );
      const maxLen =
        (getPref("security.codeExec.maxOutputLength") as number) ?? 100000;
      if (jsResult.stdout.length > maxLen) {
        jsResult.stdout =
          jsResult.stdout.substring(0, maxLen) + "\n... [output truncated]";
      }
      if (jsResult.stderr.length > maxLen) {
        jsResult.stderr =
          jsResult.stderr.substring(0, maxLen) + "\n... [output truncated]";
      }
      return jsResult;
    }

    // Known languages get precise config (fallback commands, pre-args);
    // unknown languages get a generic config — try the name as a command.
    const config = LANGUAGE_CONFIG[language] || {
      commands: [language],
      args: [],
      ext: language,
    };

    const timeout = options.timeout ?? (getPref("security.codeExec.timeout") as number) ?? 300000;
    const maxLen = (getPref("security.codeExec.maxOutputLength") as number) ?? 100000;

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

      // Create temp files for stdout/stderr capture
      stdoutPath = this.createEmptyTempFile("stdout");
      stderrPath = this.createEmptyTempFile("stderr");

      const procArgs = [
        ...config.args,
        ...(!options.args ? [] : options.args),
        tempPath,
        ...(argsPath ? [argsPath] : []),
      ];

      // Resolve executable with fallback support (native → WSL on Windows)
      const resolved = this.resolveExecutableWithFallback(config.commands);
      if (!resolved) {
        // WSL fallback on Windows for non-Windows-native languages
        const Svc = (globalThis as any).Services;
        const isWin = (Svc.appinfo?.OS?.toUpperCase?.() || "").startsWith("WIN");
        if (isWin && language !== "powershell") {
          const wslExe = this.resolveExecutable("wsl.exe");
          if (wslExe) {
            // Convert Windows paths in procArgs to WSL format (/mnt/c/...)
            // so Linux tools can access temp files written by Zotero.
            const wslProcArgs = procArgs.map(a => this.windowsToWSLPath(a));
            const result = await this.runProcess(
              wslExe, ["-e", config.commands[0], ...wslProcArgs],
              timeout, options.workingDir, stdoutPath, stderrPath, language,
              options.signal,
            );
            if (result.stdout.length > maxLen) {
              result.stdout = result.stdout.substring(0, maxLen) + "\n... [output truncated]";
            }
            if (result.stderr.length > maxLen) {
              result.stderr = result.stderr.substring(0, maxLen) + "\n... [output truncated]";
            }
            return result;
          }
        }

        const names = config.commands.join(" or ");
        return {
          success: false,
          stdout: "",
          stderr: `Executable not found: ${names}. Ensure it is installed and in your system PATH.`,
          exitCode: -1,
          timedOut: false,
          language,
        };
      }

      const result = await this.runProcess(
        resolved, procArgs, timeout, options.workingDir,
        stdoutPath, stderrPath,
        language,
        options.signal,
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

  // ── JavaScript execution ──

  /**
   * Execute JavaScript with security hardening.
   *
   * Strategy: prefer Node.js subprocess (can be killed on timeout / infinite loop),
   * fall back to Cu.Sandbox with null principal (no file/network/XPCOM access).
   */
  private async executeJavaScript(code: string, inputArgs?: Record<string, any>, timeout?: number, signal?: AbortSignal): Promise<ExecutionResult> {
    // H-9 layer 2: clamp here too — custom skills and programmatic callers
    // bypass the execute-code schema validation.
    const timeoutMs = Math.min(
      timeout ?? (getPref("security.codeExec.timeout") as number) ?? 300000,
      HARD_TIMEOUT_CAP_MS,
    );

    // M-35: without node, the Cu.Sandbox fallback runs user code on the MAIN
    // thread — a synchronous infinite loop freezes all of Zotero with no
    // escape (Promise.race can't preempt sync code). Refuse JS instead of
    // risking a UI freeze; other languages are separate processes and safe.
    if (!this.resolveExecutable("node")) {
      return {
        success: false,
        stdout: "",
        stderr: "JavaScript execution requires Node.js (killable subprocess). Install Node.js or use another language.",
        exitCode: -1,
        timedOut: false,
        language: "javascript",
      };
    }

    // Try Node.js first — external process can be killed on timeout / infinite loop
    const nodeResult = await this.executeJavaScriptViaNode(code, inputArgs, timeoutMs, signal);
    if (nodeResult !== null) return nodeResult;

    // Fallback: sandbox execution (cannot interrupt infinite loops)
    return this.executeJavaScriptInSandbox(code, inputArgs, timeoutMs);
  }

  /**
   * Execute JS via a Node.js subprocess.
   * Returns null if node is not available on the system.
   */
  private async executeJavaScriptViaNode(
    code: string, inputArgs: Record<string, any> | undefined, timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<ExecutionResult | null> {
    const nodeExe = this.resolveExecutable("node");
    if (!nodeExe) return null;

    // Build a self-contained Node.js script that:
    //   1. Evaluates user code inside an EMPTY vm realm (its own intrinsics)
    //   2. Passes args as a JSON literal — no host-realm object ever crosses
    //   3. Prints the result to stdout (JSON-encoded)
    // C-2 security model: the previous version injected host-realm objects
    // (JSON/Math/console:{…}) into the context AND referenced `sandbox`
    // inside the vm (always ReferenceError → the whole Node path was dead).
    // Any host object gives the sandbox `obj.constructor.constructor` = the
    // HOST Function → `Function('return process')()` → full escape. A fresh
    // realm's own builtins (JSON/Math/Date/Promise/…) are per-realm and safe.
    // Inert `console` is defined INSIDE the sandbox so plain user code doesn't
    // crash on console.log (its functions belong to the sandbox realm).
    const argsJson = JSON.stringify(inputArgs || {});
    const nodeScript = `
"use strict";
const vm = require('vm');
const __timeout__ = ${timeoutMs};

const wrappedCode =
  '(function(__args__) {\\n' +
  'var console = { log: function(){}, error: function(){}, warn: function(){}, info: function(){}, debug: function(){} };\\n' +
  ${JSON.stringify(code)} + '\\n' +
  '})(' + ${JSON.stringify(argsJson)} + ')';

let __result__;
try {
  __result__ = vm.runInContext(wrappedCode, vm.createContext(), {
    timeout: __timeout__,
    displayErrors: true,
  });
} catch (__syncErr__) {
  if (__syncErr__) {
    process.stderr.write(String(__syncErr__));
    process.exit(1);
  }
}
Promise.resolve(__result__).then(function(v) {
  if (v !== undefined) process.stdout.write(String(v));
  process.exit(0);
}, function(__asyncErr__) {
  process.stderr.write(String(__asyncErr__));
  process.exit(1);
});
`;

    const tempPath = this.writeTempFile(nodeScript, "js");
    const stdoutPath = this.createEmptyTempFile("js-stdout");
    const stderrPath = this.createEmptyTempFile("js-stderr");

    try {
      const result = await this.runProcess(
        nodeExe, [tempPath], timeoutMs, undefined,
        stdoutPath, stderrPath, "javascript",
        signal,
      );
      return result;
    } finally {
      this.cleanupTempFile(tempPath);
      this.cleanupTempFile(stdoutPath);
      this.cleanupTempFile(stderrPath);
    }
  }

  /**
   * Execute JS in a Cu.Sandbox with null principal — no XPCOM, file system,
   * or network access. Safe globals are explicitly injected.
   *
   * WARNING: synchronous infinite loops (while(true){}) will freeze the main
   * thread and cannot be interrupted. The Node.js path above is preferred.
   */
  private async executeJavaScriptInSandbox(
    code: string, inputArgs: Record<string, any> | undefined, timeoutMs: number,
  ): Promise<ExecutionResult> {
    try {
      const Cu = Components.utils as any;
      const Services = (globalThis as any).Services;

      // Use null principal — no file system, network, or XPCOM access
      const nullPrincipal = Services.scriptSecurityManager
        .createNullPrincipal(Services.scriptSecurityManager
          .getSystemPrincipal().originAttributes || {});

      // Sandbox with only safe computation globals.
      // Intentionally EXCLUDED: XMLHttpRequest, Blob, URL, crypto (network/FS side-channels)
      const sandbox = Cu.Sandbox(nullPrincipal, {
        wantComponents: false,
        wantGlobalProperties: [
          "JSON", "Map", "Math", "Promise",
          "Proxy", "Set", "TextDecoder", "TextEncoder", "URLSearchParams",
          "atob", "btoa",
          "clearInterval", "clearTimeout", "parseInt", "parseFloat",
          "setInterval", "setTimeout", "structuredClone",
          "Array", "Boolean", "Date", "Error", "EvalError",
          "Float32Array", "Float64Array", "Int8Array", "Int16Array",
          "Int32Array", "Number", "Object", "RangeError",
          "ReferenceError", "RegExp", "String", "SyntaxError",
          "TypeError", "URIError", "Uint8Array", "Uint16Array",
          "Uint32Array", "ArrayBuffer", "DataView",
          "isNaN", "isFinite", "encodeURI",
          "decodeURI", "encodeURIComponent", "decodeURIComponent",
        ],
        sandboxName: "leadero://sandbox",
      });

      // Inject inputArgs into the sandbox scope
      (sandbox as any).__args__ = inputArgs || {};

      // Wrap as async function to support Promise.race timeout
      const wrappedCode = `(async function(__args__) {
        const __deadline__ = Date.now() + ${timeoutMs};
        const __checkTimeout__ = () => { if (Date.now() > __deadline__) throw new Error('Execution timeout (${timeoutMs}ms)'); };
        ${code}
      })(__args__)`;

      const resultPromise = Cu.evalInSandbox(
        wrappedCode,
        sandbox,
        "1.8",
        "leadero://sandbox",
        1,
      );

      // Race the eval result against a timeout
      let timeoutId: any;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error(`JavaScript execution timeout (${timeoutMs}ms)`));
        }, timeoutMs);
      });

      let value: any;
      try {
        value = await Promise.race([resultPromise, timeoutPromise]);
      } finally {
        clearTimeout(timeoutId);
      }

      return {
        success: true,
        stdout: value !== undefined ? String(value) : "",
        stderr: "",
        exitCode: 0,
        timedOut: false,
        language: "javascript",
      };
    } catch (e: any) {
      const msg = toErrorMessage(e);
      const isTimeout = msg.includes("timeout");
      return {
        success: false,
        stdout: "",
        stderr: msg,
        exitCode: 1,
        timedOut: isTimeout,
        language: "javascript",
      };
    }
  }

  // ── External process via nsIProcess ───────────────────

  /**
   * Convert a Windows path (C:\Users\foo\bar) to WSL format (/mnt/c/Users/foo/bar).
   * Used when falling back to WSL execution so Linux tools can access temp files.
   */
  private windowsToWSLPath(winPath: string): string {
    const match = winPath.match(/^([A-Za-z]):\\(.+)$/);
    if (!match) return winPath;
    return `/mnt/${match[1].toLowerCase()}/${match[2].replace(/\\/g, '/')}`;
  }

  /**
   * Try resolving each command name in order; return the first that exists.
   */
  private resolveExecutableWithFallback(commands: string[]): any {
    for (const cmd of commands) {
      const file = this.resolveExecutable(cmd);
      if (file) return file;
    }
    return null;
  }

  /**
   * Resolve a command name (e.g. "python") to an nsIFile by searching PATH.
   * Returns null if the executable cannot be found.
   */
  private resolveExecutable(command: string): any {
    const Cc = (Components.classes as any);
    const Ci = (Components.interfaces as any);
    const Services = (globalThis as any).Services;

    const createFile = (path: string) => {
      try {
        const file = Cc["@mozilla.org/file/local;1"]
          .createInstance(Ci.nsIFile);
        file.initWithPath(path);
        return file;
      } catch (e) {
        Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);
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

    const isWindows = (Services.appinfo?.OS?.toUpperCase?.() || (navigator as any)?.platform || "").startsWith("WIN");
    const extensions = isWindows ? [".exe", ".cmd", ".bat", ""] : [""];
    const separator = isWindows ? ";" : ":";

    for (const dir of pathStr.split(separator)) {
      const dirTrimmed = dir.trim();
      if (!dirTrimmed) continue;

      for (const ext of extensions) {
        const candidate = dirTrimmed + (isWindows ? "\\" : "/") + command + ext;
        const file = createFile(candidate);
        if (file && file.exists() && file.isExecutable()) return file;
      }
    }

    return null;
  }

  /**
   * Run an external process via nsIProcess.runwAsync + observer pattern.
   *
   * If workingDir is specified, the process is launched through a thin shell
   * wrapper that performs a `cd` before executing the target command.
   * Otherwise the target executable is launched directly — no shell wrapping,
   * no quote-nesting issues.
   *
   * stdout/stderr are captured by writing to temp files from the shell wrapper
   * (when workingDir is set) or by having the script write to them directly.
   * For the common case (no workingDir), the process writes to stdout/stderr
   * normally and we capture via shell redirection only when needed.
   */
  private runProcess(
    resolvedExe: any,
    args: string[],
    timeout: number,
    workingDir: string | undefined,
    stdoutPath: string,
    stderrPath: string,
    language: string,
    signal?: AbortSignal,
  ): Promise<ExecutionResult> {
    return new Promise((resolve) => {
      try {
        const Cc = (Components.classes as any);
        const Ci = (Components.interfaces as any);
        const Services = (globalThis as any).Services;

        const isWindows = (Services.appinfo?.OS?.toUpperCase?.() || (navigator as any)?.platform || "").startsWith("WIN");

        // M-2: external cancellation (tool race timeout / engine cancel) —
        // kill the process tree and settle with an explicit abort marker so
        // the result is never mistaken for a content error.
        const onAbort = () => {
          if (settled) return;
          CodeExecutor.killProcessTree(proc).catch(() => {}).then(() => {
            if (settled) return;
            settled = true;
            try { guardTimer.cancel(); } catch (e) {               Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);  /* ignore */ }
            cleanup();
            resolve({
              success: false,
              stdout: "",
              stderr: "aborted",
              exitCode: -1,
              timedOut: false,
              language,
            });
          });
        };
        signal?.addEventListener("abort", onAbort, { once: true });

        let proc: any;
        let launchArgs: string[];
        let batPath: string | null = null;

        if (isWindows) {
          // Write .bat script to bypass nsIProcess's assembleCmdLine.
          // assembleCmdLine adds MSVCRT quoting (backslash-escaped quotes)
          // incompatible with cmd.exe's parser. A .bat file as lpFile avoids this.
          const resolvedPath = (resolvedExe as any).path as string;
          const batContent = this.buildBatContent(
            resolvedPath, args, workingDir, stdoutPath, stderrPath,
          );
          batPath = this.writeTempFile(batContent, "bat");

          try {
            const batFile = Cc["@mozilla.org/file/local;1"]
              .createInstance(Ci.nsIFile);
            batFile.initWithPath(batPath);
            proc = Cc["@mozilla.org/process/util;1"]
              .createInstance(Ci.nsIProcess);
            proc.init(batFile);
            // Suppress console window flash (Gecko 115+)
            try { proc.startHidden = true; } catch (e) {               Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);  /* older runtime */ }
            launchArgs = [];
          } catch (e) {
            if (batPath) this.cleanupTempFile(batPath);
            resolve({
              success: false, stdout: "",
              stderr: (e as Error).message || String(e),
              exitCode: -1, timedOut: false, language,
            });
            return;
          }
        } else {
          // Unix/Mac: shell wrapper for stdout/stderr redirection.
          // nsIProcess passes args via execve — no assembleCmdLine on Unix.
          const shellExe = this.resolveExecutable("/bin/sh");
          if (!shellExe) {
            resolve({
              success: false, stdout: "",
              stderr: "Shell not found (/bin/sh) for output redirection.",
              exitCode: -1, timedOut: false, language,
            });
            return;
          }
          const resolvedPath = (resolvedExe as any).path as string;
          const fullCommand = this.buildUnixCommand(
            resolvedPath, args, workingDir, stdoutPath, stderrPath,
          );
          launchArgs = ["-c", fullCommand];
          proc = Cc["@mozilla.org/process/util;1"]
            .createInstance(Ci.nsIProcess);
          proc.init(shellExe);
        }

        // ── runwAsync + observer ──────────────────────────
        let settled = false;
        let extraTime = 0;

        const cleanup = () => {
          if (batPath) {
            try { this.cleanupTempFile(batPath); } catch (e) {
              Zotero.debug('[Leadero] CodeExecutor: cleanup temp bat file failed: ' + e);
            }
            batPath = null;
          }
        };

        const finish = (timedOut: boolean) => {
          if (settled) return;
          settled = true;
          cleanup();

          // Cancel timeout guard timer
          guardTimer.cancel();

          let stdout = "";
          let stderr = "";
          try { stdout = this.readOutputFile(stdoutPath); } catch (e) {             Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);  /* empty */ }
          try { stderr = this.readOutputFile(stderrPath); } catch (e) {             Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);  /* empty */ }

          const exitCode = timedOut ? -1 : (proc.exitValue ?? 0);

          resolve({
            success: !timedOut && exitCode === 0,
            stdout,
            stderr,
            exitCode,
            timedOut,
            language,
          });
        };

        // Observer: notified when the process exits (or fails to start)
        const observer = {
          observe: (_subject: any, topic: string, _data: string) => {
            try {
              if (topic === "process-finished") {
                finish(false);
              } else {
                // "process-failed" — process could not be launched
                cleanup();
                let stderr = "";
                try { stderr = this.readOutputFile(stderrPath); } catch (e) {
                  Zotero.debug('[Leadero] CodeExecutor: read stderr output file failed: ' + e);
                }
                if (!stderr) stderr = "Process failed to launch.";
                resolve({
                  success: false,
                  stdout: "",
                  stderr,
                  exitCode: -1,
                  timedOut: false,
                  language,
                });
              }
            } catch (e) {
              cleanup();
              resolve({
                success: false,
                stdout: "",
                stderr: toErrorMessage(e),
                exitCode: -1,
                timedOut: false,
                language,
              });
            }
          },
        };

        // Single-shot timeout guard timer
        const guardTimer = Cc["@mozilla.org/timer;1"]
          .createInstance(Ci.nsITimer);

        const startGuardTimer = () => {
          const totalMs = timeout + extraTime;
          guardTimer.initWithCallback(
            {
              notify: () => {
                try {
                  if (settled) return;
                  if (!proc.isRunning) {
                    finish(false);
                    return;
                  }
                  // Ask user: wait longer or kill?
                  const choice = this.showTimeoutDialog(
                    totalMs, extraTime > 0,
                  );
                  if (choice === "wait") {
                    // Grant another timeout period and restart guard
                    extraTime += timeout;
                    startGuardTimer();
                    return;
                  }
                  // User chose kill (or dialog was dismissed)
                  CodeExecutor.killProcessTree(proc).then(() => {
                    finish(true);
                  }).catch(() => {
                    /* already exited */
                    finish(true);
                  });
                } catch (e) {
                  cleanup();
                  resolve({
                    success: false,
                    stdout: "",
                    stderr: toErrorMessage(e),
                    exitCode: -1,
                    timedOut: false,
                    language,
                  });
                }
              },
            },
            totalMs,
            Ci.nsITimer.TYPE_ONE_SHOT,
          );
        };

        startGuardTimer();

        // M-2: signal may already be aborted by the time we get here.
        if (signal?.aborted) {
          onAbort();
          return;
        }

        // Launch the process asynchronously
        proc.runwAsync(launchArgs, launchArgs.length, observer);
      } catch (e) {
        resolve({
          success: false,
          stdout: "",
          stderr: (e as Error).message || String(e),
          exitCode: -1,
          timedOut: false,
          language,
        });
      }
    });
  }

  // M-19: nsIProcess.kill() only terminates the direct child. On Windows this
  // is a .bat host (cmd.exe); on Unix it's /bin/sh. The real interpreter/JVM
  // becomes an orphan and keeps running (plus the JVM semaphore is already
  // released, so the orphan can respawn). Use taskkill /T /F on Windows to
  // take down the whole tree; on other platforms fall back to plain kill()
  // (signal-based tree kill is not available via nsIProcess).
  private static async killProcessTree(proc: any): Promise<void> {
    const Cc = (Components as any).classes;
    const Ci = (Components as any).interfaces;
    try {
      if (!proc?.isRunning) return;
      const pid: number | undefined = proc.pid;
      const isWindows = (globalThis as any).Zotero?.isWin;
      if (isWindows && pid) {
        const env = Cc["@mozilla.org/process/environment;1"]?.getService(
          Ci.nsIEnvironment,
        );
        const sysRoot = env?.get("SystemRoot") || "C:\\Windows";
        const taskkillPath = `${sysRoot}\\System32\\taskkill.exe`;
        const tkFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        tkFile.initWithPath(taskkillPath);
        if (!tkFile.exists()) {
          proc.kill();
          return;
        }
        const tkProc = Cc["@mozilla.org/process/util;1"].createInstance(
          Ci.nsIProcess,
        );
        tkProc.init(tkFile);
        await new Promise<void>((resolve) => {
          const obs = {
            observe: () => resolve(),
            QueryInterface: (iid: any) => {
              if (iid.equals(Ci.nsIObserver) || iid.equals(Ci.nsISupports))
                return obs;
              throw Components.results.NS_NOINTERFACE;
            },
          };
          try {
            tkProc.runwAsync(["/T", "/F", "/PID", String(pid)], 4, obs);
          } catch (e) {
            Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);
            resolve();
          }
          setTimeout(resolve, 10_000);
        });
        return;
      }
      proc.kill();
    } catch (e) {
      Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);
      try { proc.kill(); } catch (e) {         Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);  /* already dead */ }
    }
  }

  /**
   * Build a .bat script for Windows execution.
   * Using a .bat file instead of passing the command as an argument to cmd.exe /c
   * avoids nsIProcess's assembleCmdLine which adds MSVCRT quoting incompatible
   * with cmd.exe's syntax.
   */
  private buildBatContent(
    command: string,
    args: string[],
    workingDir: string | undefined,
    stdoutPath: string,
    stderrPath: string,
  ): string {
    const q = (s: string) => `"${s}"`;
    let lines = "@echo off\r\n";
    if (workingDir) {
      lines += `cd /d ${q(workingDir)}\r\n`;
    }
    lines += `${q(command)} ${args.map(a => q(a)).join(" ")} > ${q(stdoutPath)} 2> ${q(stderrPath)}\r\n`;
    return lines;
  }

  /**
   * Build a /bin/sh command string for Unix execution.
   * On Unix, nsIProcess passes args directly via execve — no assembleCmdLine.
   */
  private buildUnixCommand(
    command: string,
    args: string[],
    workingDir: string | undefined,
    stdoutPath: string,
    stderrPath: string,
  ): string {
    const esc = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'";
    let cmdLine = "";
    if (workingDir) {
      cmdLine += `cd ${esc(workingDir)} && `;
    }
    cmdLine += `${esc(command)} ${args.map(a => esc(a)).join(" ")} > ${esc(stdoutPath)} 2> ${esc(stderrPath)}`;
    return cmdLine;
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
    // L-33: random suffix — same-millisecond concurrent calls used to
    // overwrite each other's temp files.
    file.append(`leadero-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`);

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
    const Services = (globalThis as any).Services;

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
    // L-33: random suffix — same-millisecond concurrent calls used to
    // overwrite each other's temp files.
    file.append(`leadero-exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);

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
    } catch (e) {
      Zotero.debug("[Leadero] src\core\security\CodeExecutor: " + e);
      // Best-effort cleanup
    }
  }
}

export default CodeExecutor.getInstance();
