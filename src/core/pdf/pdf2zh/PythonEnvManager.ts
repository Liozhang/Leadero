/**
 * PythonEnvManager — Manages a dedicated Python venv for pdf2zh.
 *
 * Detects system Python, creates a venv under {DataDir}/leadero/pdf2zh-venv/,
 * installs pdf2zh via pip (with configurable mirror), and checks readiness.
 *
 * Subprocess execution uses nsIProcess directly (not CodeExecutor) for finer
 * control: we need to run arbitrary commands (venv creation, pip install) with
 * specific working directories and timeout handling, without CodeExecutor's
 * temp-file script + timeout-dialog overhead.
 *
 * @module core/pdf/pdf2zh/PythonEnvManager
 */

// ─── Types ────────────────────────────────────────────────────────────

export interface PythonInfo {
  path: string;
  version: string; // e.g. "3.12.1"
  major: number;
  minor: number;
  patch: number;
}

export interface ReadinessStatus {
  ready: boolean;
  python?: PythonInfo;
  pdf2zhVersion?: string;
  venvPath?: string;
  error?: string;
}

// ─── Path helpers ────────────────────────────────────────────────────

function getDataDir(): string {
  return (Zotero as any).DataDirectory?.dir as string;
}

/** venv 根目录：{DataDir}/leadero/pdf2zh-venv/ */
export function getVenvDir(): string {
  const { join } = (globalThis as any).PathUtils || {};
  if (join) return join(getDataDir(), "leadero", "pdf2zh-venv");
  return `${getDataDir()}/leadero/pdf2zh-venv`;
}

/** venv 内的 python 可执行路径 */
export function getVenvPython(): string {
  const venv = getVenvDir();
  // Windows: venv/Scripts/python.exe, Unix: venv/bin/python
  if (Zotero.platform === "win32") {
    return `${venv}/Scripts/python.exe`;
  }
  return `${venv}/bin/python`;
}

// ─── nsIProcess execution ─────────────────────────────────────────────

interface ExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/**
 * Execute a command with arguments, capturing stdout/stderr via temp file
 * redirection (nsIProcess doesn't support pipes). Mirrors CodeExecutor's
 * approach but simplified — no timeout dialog, just kill on timeout.
 */
async function execCommand(
  exePath: string,
  args: string[],
  opts: { timeout?: number; env?: Record<string, string> } = {},
): Promise<ExecResult> {
  const Cc = (Components as any).classes;
  const Ci = (Components as any).interfaces;
  const timeout = opts.timeout ?? 120000;
  const IOUtils = (globalThis as any).IOUtils;

  // Create temp files for stdout/stderr
  const tmpDir = (Zotero as any).getTempDirectory();
  const ts = Date.now();
  const stdoutFile = tmpDir.clone();
  stdoutFile.append(`leadero-py-${ts}-out.txt`);
  const stderrFile = tmpDir.clone();
  stderrFile.append(`leadero-py-${ts}-err.txt`);

  // Build wrapper command (redirect to temp files, set env vars on Windows)
  const isWin = Zotero.platform === "win32";
  let wrapperExe: any;
  let wrapperArgs: string[];

  if (isWin) {
    // Use cmd.exe to redirect + set env vars
    const envSets = opts.env
      ? Object.entries(opts.env).map(([k, v]) => `set "${k}=${v}"`).join(" && ")
      : "";
    const cmd = `${envSets ? envSets + " && " : ""}"${exePath}" ${args.map((a) => `"${a}"`).join(" ")} > "${stdoutFile.path}" 2> "${stderrFile.path}"`;
    wrapperExe = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    wrapperExe.initWithPath(Cc["@mozilla.org/environment;1"]
      .getService(Ci.nsIEnvironment).get("ComSpec") || "C:\\Windows\\System32\\cmd.exe");
    wrapperArgs = ["/c", cmd];
  } else {
    // Use /bin/sh
    const envPrefix = opts.env
      ? Object.entries(opts.env).map(([k, v]) => `${k}="${v.replace(/"/g, '\\"')}"`).join(" ") + " "
      : "";
    const cmd = `${envPrefix}"${exePath}" ${args.map((a) => `'${a.replace(/'/g, "'\\''")}'`).join(" ")} > '${stdoutFile.path}' 2> '${stderrFile.path}'`;
    wrapperExe = "/bin/sh";
    wrapperArgs = ["-c", cmd];
  }

  // Init process
  const procFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  if (isWin) {
    procFile.initWithPath(wrapperExe);
  } else {
    procFile.initWithPath(wrapperExe);
  }

  const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
  proc.init(procFile);
  if (isWin) (proc as any).startHidden = true;

  return new Promise<ExecResult>((resolve) => {
    let settled = false;
    const finish = (result: Partial<ExecResult>) => {
      if (settled) return;
      settled = true;
      // Read output files
      Promise.all([
        IOUtils.readUTF8(stdoutFile.path).catch(() => ""),
        IOUtils.readUTF8(stderrFile.path).catch(() => ""),
      ]).then(([stdout, stderr]) => {
        // Cleanup temp files
        IOUtils.remove(stdoutFile.path).catch(() => {});
        IOUtils.remove(stderrFile.path).catch(() => {});
        resolve({
          exitCode: result.exitCode ?? -1,
          stdout: stdout || "",
          stderr: stderr || "",
          timedOut: result.timedOut ?? false,
        });
      });
    };

    // Timeout
    const timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    timer.initWithCallback(
      { notify: () => {
        if (proc.isRunning) {
          proc.kill();
          finish({ exitCode: -1, timedOut: true });
        }
      }},
      timeout,
      Ci.nsITimer.TYPE_ONE_SHOT,
    );

    // Run
    const observer = {
      observe: (_subject: any, topic: string) => {
        if (topic === "process-finished" || topic === "process-failed") {
          timer.cancel();
          finish({ exitCode: proc.exitValue });
        }
      },
      QueryInterface: (iid: any) => {
        if (iid.equals(Ci.nsIObserver) || iid.equals(Ci.nsISupports)) return observer;
        throw Components.results.NS_NOINTERFACE;
      },
    };
    proc.runwAsync(wrapperArgs, wrapperArgs.length, observer);
  });
}

// ─── Python detection ─────────────────────────────────────────────────

/**
 * Detect system Python (python or python3). Returns null if not found.
 * Uses sys.executable to get the real path (avoids Windows Store stub).
 */
async function detectSystemPython(): Promise<PythonInfo | null> {
  const candidates = Zotero.platform === "win32"
    ? ["python", "python3"]
    : ["python3", "python"];

  const Cc = (Components as any).classes;
  const Ci = (Components as any).interfaces;

  // Search PATH for each candidate
  let exePath: string | null = null;
  const env = Cc["@mozilla.org/process/environment;1"].getService(Ci.nsIEnvironment);
  const pathStr = env.get("PATH") || "";
  const separator = Zotero.platform === "win32" ? ";" : ":";
  const suffixes = Zotero.platform === "win32" ? [".exe", ""] : [""];

  for (const cmd of candidates) {
    if (cmd.includes("/") || cmd.includes("\\")) {
      const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      try {
        f.initWithPath(cmd);
        if (f.exists()) { exePath = cmd; break; }
      } catch { /* ignore */ }
      continue;
    }
    for (const dir of pathStr.split(separator)) {
      if (!dir) continue;
      for (const suffix of suffixes) {
        const fullPath = `${dir}/${cmd}${suffix}`;
        const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        try {
          f.initWithPath(fullPath);
          if (f.exists() && (Zotero.platform !== "win32" || f.isExecutable())) {
            exePath = fullPath;
            break;
          }
        } catch { /* ignore */ }
      }
      if (exePath) break;
    }
    if (exePath) break;
  }

  if (!exePath) return null;

  // Verify it's real Python (not a stub) and get version
  const result = await execCommand(exePath, [
    "-c",
    `import sys, json; print(json.dumps({"v": list(sys.version_info[:3]), "exe": sys.executable}))`,
  ], { timeout: 10000 });

  if (result.exitCode !== 0 || result.timedOut) return null;

  try {
    const info = JSON.parse(result.stdout.trim().split("\n").pop()!);
    const [major, minor, patch] = info.v;
    // pdf2zh requires Python ≥3.10
    if (major < 3 || (major === 3 && minor < 10)) {
      return {
        path: info.exe,
        version: `${major}.${minor}.${patch}`,
        major, minor, patch,
      };
    }
    return {
      path: info.exe || exePath,
      version: `${major}.${minor}.${patch}`,
      major, minor, patch,
    };
  } catch {
    return null;
  }
}

// ─── Public API ───────────────────────────────────────────────────────

class PythonEnvManagerClass {
  /**
   * Check if venv exists and pdf2zh is installed.
   * Lightweight check — just tries to import pdf2zh in the venv python.
   */
  async checkReady(): Promise<ReadinessStatus> {
    const venvPython = getVenvPython();
    const IOUtils = (globalThis as any).IOUtils;
    if (!(await IOUtils.exists(venvPython))) {
      return { ready: false, error: "venv 不存在" };
    }
    const result = await execCommand(venvPython, [
      "-c", `import pdf2zh; print(pdf2zh.__version__)`,
    ], { timeout: 15000 });

    if (result.exitCode === 0 && !result.timedOut) {
      return {
        ready: true,
        pdf2zhVersion: result.stdout.trim(),
        venvPath: getVenvDir(),
      };
    }
    return {
      ready: false,
      venvPath: getVenvDir(),
      error: result.stderr?.trim() || "pdf2zh 未安装或导入失败",
    };
  }

  /**
   * Create the venv if it doesn't exist. Uses system python (not venv python).
   * @throws if system python not found or venv creation fails.
   */
  async ensureVenv(onProgress?: (msg: string) => void): Promise<PythonInfo> {
    onProgress?.("检测系统 Python…");
    const pyInfo = await detectSystemPython();
    if (!pyInfo) {
      throw new Error("未找到系统 Python。请安装 Python 3.10+ 并确保在 PATH 中。");
    }
    if (pyInfo.major < 3 || (pyInfo.major === 3 && pyInfo.minor < 10)) {
      throw new Error(`Python 版本过低: ${pyInfo.version}，需要 3.10+`);
    }

    const venvDir = getVenvDir();
    const venvPython = getVenvPython();
    const IOUtils = (globalThis as any).IOUtils;

    if (await IOUtils.exists(venvPython)) {
      onProgress?.(`venv 已存在: ${venvDir}`);
      return pyInfo;
    }

    onProgress?.(`创建 venv: ${venvDir}…`);
    const result = await execCommand(pyInfo.path, ["-m", "venv", venvDir], { timeout: 60000 });
    if (result.exitCode !== 0 || result.timedOut) {
      throw new Error(`venv 创建失败: ${result.stderr || "超时"}`);
    }

    // Verify venv python exists
    if (!(await IOUtils.exists(venvPython))) {
      throw new Error(`venv 创建后未找到 ${venvPython}`);
    }

    onProgress?.("venv 创建完成");
    return pyInfo;
  }

  /**
   * Install pdf2zh into the venv using pip. Uses mirror if configured.
   */
  async installPdf2zh(
    mirror?: string,
    onProgress?: (msg: string) => void,
  ): Promise<void> {
    const venvPython = getVenvPython();
    const IOUtils = (globalThis as any).IOUtils;
    if (!(await IOUtils.exists(venvPython))) {
      throw new Error("venv 不存在，请先创建");
    }

    const mirrorUrl = mirror || "https://pypi.org/simple/";
    onProgress?.(`pip install pdf2zh (源: ${mirrorUrl})…`);

    // pdf2zh not on all CN mirrors; use PyPI by default, user can override.
    const args = ["-m", "pip", "install", "pdf2zh", "--index-url", mirrorUrl];
    // pip install can take a long time (large deps like torch, pymupdf, etc.)
    const result = await execCommand(venvPython, args, { timeout: 600000 });

    if (result.exitCode !== 0 || result.timedOut) {
      const tail = (result.stderr || result.stdout || "").slice(-500);
      throw new Error(`pip install 失败${result.timedOut ? "（超时 10 分钟）" : ""}: ${tail}`);
    }

    // Post-install fix: pdf2zh 1.7.x uses np.fromstring (removed in numpy 2.x).
    // Patch high_level.py to use np.frombuffer instead.
    await this.patchNumpyCompat(onProgress);

    onProgress?.("pdf2zh 安装完成");
  }

  /**
   * Patch np.fromstring → np.frombuffer in pdf2zh's high_level.py.
   * numpy 2.x removed fromstring's binary mode; pdf2zh 1.7.x hasn't fixed it.
   */
  private async patchNumpyCompat(onProgress?: (msg: string) => void): Promise<void> {
    const venvPython = getVenvPython();
    const IOUtils = (globalThis as any).IOUtils;

    // Find high_level.py path via python
    const result = await execCommand(venvPython, [
      "-c", `import pdf2zh.high_level as h; print(h.__file__)`,
    ], { timeout: 10000 });

    if (result.exitCode !== 0 || !result.stdout.trim()) return;
    const filePath = result.stdout.trim().split("\n").pop()!;

    if (!(await IOUtils.exists(filePath))) return;
    let content: string = await IOUtils.readUTF8(filePath);

    if (content.includes("np.fromstring")) {
      content = content.replace(/np\.fromstring/g, "np.frombuffer");
      await IOUtils.writeUTF8(filePath, content);
      onProgress?.("已修复 numpy 2.x 兼容性 (fromstring→frombuffer)");
    }
  }

  /**
   * Full setup: detect python → create venv → install pdf2zh.
   */
  async fullSetup(
    mirror?: string,
    onProgress?: (msg: string) => void,
  ): Promise<ReadinessStatus> {
    await this.ensureVenv(onProgress);
    await this.installPdf2zh(mirror, onProgress);
    // Also set HF_ENDPOINT to hf-mirror for model downloads in CN
    // (pdf2zh downloads DocLayout-YOLO model from HuggingFace on first run)
    onProgress?.("提示：首次翻译时 pdf2zh 会自动下载 DocLayout-YOLO 模型 (~72MB)");
    return this.checkReady();
  }
}

const PythonEnvManager = new PythonEnvManagerClass();
export default PythonEnvManager;
// Re-export execCommand for Pdf2zhRunner to use
export { execCommand, detectSystemPython };
