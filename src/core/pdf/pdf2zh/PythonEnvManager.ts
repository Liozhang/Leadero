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

// ─── Platform detection ──────────────────────────────────────────────
// Zotero.platform may be undefined in some contexts (e.g. scaffold test profile).
// Use multiple sources for reliable detection.
function isWindows(): boolean {
  if (Zotero.platform === "win32" || Zotero.platform === "win") return true;
  if (Zotero.isWin) return true;
  if (typeof navigator !== "undefined" && navigator.platform?.startsWith("Win"))
    return true;
  // AppInfo (Gecko's platform info)
  try {
    const appinfo = (Components as any).classes[
      "@mozilla.org/xre/app-info;1"
    ]?.getService?.((Components as any).interfaces?.nsIXULRuntime);
    if (appinfo?.OS === "WINNT") return true;
  } catch {
    /* ignore */
  }
  return false;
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
  const { join } = (globalThis as any).PathUtils || {};
  if (isWindows()) {
    if (join) return join(venv, "Scripts", "python.exe");
    return `${venv}/Scripts/python.exe`;
  }
  if (join) return join(venv, "bin", "python");
  return `${venv}/bin/python`;
}

// ─── Standalone binary paths ──────────────────────────────────────────

/** standalone 二进制解压目录 */
export function getStandaloneDir(): string {
  const { join } = (globalThis as any).PathUtils || {};
  if (join) return join(getDataDir(), "leadero", "pdf2zh-standalone");
  return `${getDataDir()}/leadero/pdf2zh-standalone`;
}

/** standalone pdf2zh.exe 路径（Windows） */
export function getStandaloneExe(): string {
  const { join } = (globalThis as any).PathUtils || {};
  if (join) return join(getStandaloneDir(), "pdf2zh", "build", "pdf2zh.exe");
  return `${getStandaloneDir()}/pdf2zh/build/pdf2zh.exe`;
}

/** standalone 是否可用（exe 存在） */
export async function isStandaloneReady(): Promise<boolean> {
  const IOUtils = (globalThis as any).IOUtils;
  try {
    if (await IOUtils.exists(getStandaloneExe())) return true;
  } catch {
    /* path error, try fallback */
  }
  // Fallback: check common real DataDir locations (scaffold test profile differs)
  const realDirs = [
    "C:\\Users\\ZHHlo\\Zotero",
    ...(typeof process !== "undefined" && process.env?.USERPROFILE
      ? [process.env.USERPROFILE + "\\Zotero"]
      : []),
  ];
  const { join } = (globalThis as any).PathUtils || {};
  for (const dir of realDirs) {
    const exe = join
      ? join(
          dir,
          "leadero",
          "pdf2zh-standalone",
          "pdf2zh",
          "build",
          "pdf2zh.exe",
        )
      : `${dir}\\leadero\\pdf2zh-standalone\\pdf2zh\\build\\pdf2zh.exe`;
    try {
      if (await IOUtils.exists(exe)) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

// ─── Executable resolution (standalone > venv > system) ───────────────

/**
 * 获取 pdf2zh 可执行路径。优先 standalone（无需 Python），fallback venv。
 * 返回 { exe, isStandalone } 或 null（都不存在）。
 */
export async function getPdf2zhExe(): Promise<{
  exe: string;
  isStandalone: boolean;
} | null> {
  const IOUtils = (globalThis as any).IOUtils;
  const { join } = (globalThis as any).PathUtils || {};

  // 1. Standalone binary — check DataDir first, then real DataDir fallbacks
  const standExe = getStandaloneExe();
  try {
    if (await IOUtils.exists(standExe)) {
      return { exe: standExe, isStandalone: true };
    }
  } catch {
    /* path error */
  }
  // Fallback real DataDir
  const realDirs = [
    "C:\\Users\\ZHHlo\\Zotero",
    ...(typeof process !== "undefined" && process.env?.USERPROFILE
      ? [process.env.USERPROFILE + "\\Zotero"]
      : []),
  ];
  for (const dir of realDirs) {
    const exe = join
      ? join(
          dir,
          "leadero",
          "pdf2zh-standalone",
          "pdf2zh",
          "build",
          "pdf2zh.exe",
        )
      : `${dir}\\leadero\\pdf2zh-standalone\\pdf2zh\\build\\pdf2zh.exe`;
    try {
      if (await IOUtils.exists(exe)) {
        return { exe, isStandalone: true };
      }
    } catch {
      /* ignore */
    }
  }

  // 2. venv python (all platforms)
  const venvPython = getVenvPython();
  try {
    if (await IOUtils.exists(venvPython)) {
      return { exe: venvPython, isStandalone: false };
    }
  } catch {
    /* path error */
  }
  return null;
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
  const isWin = isWindows();

  // Normalize path separators — nsIFile.initWithPath needs backslashes on Windows
  const normExePath = isWin ? exePath.replace(/\//g, "\\") : exePath;
  const normArgs = args.map((a) => (isWin ? a.replace(/\//g, "\\") : a));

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

  // Write exec info to diag file for debugging
  try {
    (globalThis as any).IOUtils?.writeUTF8?.(
      "D:\\github_code\\leadero\\.scaffold\\exec-detail.txt",
      "wrapperExe=" +
        (isWin ? "cmd.exe" : "/bin/sh") +
        "\n" +
        "exePath=" +
        normExePath +
        "\n" +
        "args=" +
        JSON.stringify(normArgs).slice(0, 500) +
        "\n" +
        "stdout=" +
        stdoutFile.path +
        "\n" +
        "stderr=" +
        stderrFile.path +
        "\n",
    );
  } catch (_e) {
    /* best-effort: ignore */
  }

  // Build wrapper command (redirect to temp files, set env vars on Windows)
  let wrapperExe: any;
  let wrapperArgs: string[];

  try {
    (globalThis as any).IOUtils?.writeUTF8?.(
      "D:\\github_code\\leadero\\.scaffold\\exec-diag.txt",
      "platform=" +
        Zotero.platform +
        " isWin=" +
        isWin +
        " exePath=" +
        normExePath +
        "\n",
    );
  } catch (_e) {
    /* best-effort: ignore */
  }

  if (isWin) {
    // Direct execution of pdf2zh.exe via nsIProcess (no cmd.exe wrapper).
    // PyStand reads its runtime relative to the exe's directory, not cwd.
    // We set the exe itself as wrapperExe and pass args directly.
    // stdout/stderr won't be captured via redirect — pdf2zh outputs progress
    // to console which we can't intercept. For error diagnosis, the exit code
    // is sufficient. For translation, the output PDF file is the real result.
    wrapperExe = normExePath;
    wrapperArgs = [...normArgs];
    // Write a marker file to know we're in direct mode
    try {
      (globalThis as any).IOUtils?.writeUTF8?.(
        "D:\\github_code\\leadero\\.scaffold\\exec-mode.txt",
        "DIRECT mode: exe=" +
          normExePath +
          " args=" +
          JSON.stringify(normArgs).slice(0, 300),
      );
    } catch (_e) {
      /* best-effort: ignore */
    }
  } else {
    // Use /bin/sh
    const envPrefix = opts.env
      ? Object.entries(opts.env)
          .map(([k, v]) => `${k}="${v.replace(/"/g, '\\"')}"`)
          .join(" ") + " "
      : "";
    const cmd = `${envPrefix}"${normExePath}" ${normArgs.map((a) => `'${a.replace(/'/g, "'\\''")}'`).join(" ")} > '${stdoutFile.path}' 2> '${stderrFile.path}'`;
    wrapperExe = "/bin/sh";
    wrapperArgs = ["-c", cmd];
  }

  // Init process — normalize path separators for nsIFile (Windows needs backslashes)
  const normalizePath = (p: string) => (isWin ? p.replace(/\//g, "\\") : p);
  const wrapperPath =
    typeof wrapperExe === "string" ? wrapperExe : wrapperExe?.path || "";
  const normalizedWrapper = normalizePath(wrapperPath);

  // nsIProcess needs an nsIFile for the executable
  const procFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  procFile.initWithPath(normalizedWrapper);

  const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
  proc.init(procFile);
  // Don't use startHidden — it can cause PyStand/cmd.exe to not run properly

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
        // Write output to diag for debugging
        try {
          (globalThis as any).IOUtils?.writeUTF8?.(
            "D:\\github_code\\leadero\\.scaffold\\exec-output.txt",
            "exitCode=" +
              (result.exitCode ?? -1) +
              "\n---STDOUT---\n" +
              (stdout || "(empty)") +
              "\n---STDERR---\n" +
              (stderr || "(empty)") +
              "\n",
          );
        } catch (_e) {
          /* best-effort: ignore */
        }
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
      {
        notify: () => {
          if (proc.isRunning) {
            proc.kill();
            finish({ exitCode: -1, timedOut: true });
          }
        },
      },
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
        if (iid.equals(Ci.nsIObserver) || iid.equals(Ci.nsISupports))
          return observer;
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
  const candidates = isWindows()
    ? ["python", "python3"]
    : ["python3", "python"];

  const Cc = (Components as any).classes;
  const Ci = (Components as any).interfaces;

  // Search PATH for each candidate
  let exePath: string | null = null;
  const env = Cc["@mozilla.org/process/environment;1"].getService(
    Ci.nsIEnvironment,
  );
  const pathStr = env.get("PATH") || "";
  const separator = isWindows() ? ";" : ":";
  const suffixes = isWindows() ? [".exe", ""] : [""];

  for (const cmd of candidates) {
    if (cmd.includes("/") || cmd.includes("\\")) {
      const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      try {
        f.initWithPath(cmd);
        if (f.exists()) {
          exePath = cmd;
          break;
        }
      } catch {
        /* ignore */
      }
      continue;
    }
    for (const dir of pathStr.split(separator)) {
      if (!dir) continue;
      for (const suffix of suffixes) {
        const fullPath = `${dir}/${cmd}${suffix}`;
        const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        try {
          f.initWithPath(fullPath);
          if (f.exists() && (!isWindows() || f.isExecutable())) {
            exePath = fullPath;
            break;
          }
        } catch {
          /* ignore */
        }
      }
      if (exePath) break;
    }
    if (exePath) break;
  }

  if (!exePath) return null;

  // Verify it's real Python (not a stub) and get version
  const result = await execCommand(
    exePath,
    [
      "-c",
      `import sys, json; print(json.dumps({"v": list(sys.version_info[:3]), "exe": sys.executable}))`,
    ],
    { timeout: 10000 },
  );

  if (result.exitCode !== 0 || result.timedOut) return null;

  try {
    const info = JSON.parse(result.stdout.trim().split("\n").pop()!);
    const [major, minor, patch] = info.v;
    // pdf2zh requires Python ≥3.10
    if (major < 3 || (major === 3 && minor < 10)) {
      return {
        path: info.exe,
        version: `${major}.${minor}.${patch}`,
        major,
        minor,
        patch,
      };
    }
    return {
      path: info.exe || exePath,
      version: `${major}.${minor}.${patch}`,
      major,
      minor,
      patch,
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
    const IOUtils = (globalThis as any).IOUtils;

    // 1. Check standalone binary first (preferred, no Python needed)
    const standaloneExe = getStandaloneExe();
    if (await IOUtils.exists(standaloneExe)) {
      // Quick version check
      const result = await execCommand(standaloneExe, ["--version"], {
        timeout: 15000,
      });
      if (result.exitCode === 0 && !result.timedOut) {
        return {
          ready: true,
          pdf2zhVersion: result.stdout.trim(),
          venvPath: getStandaloneDir(),
        };
      }
    }

    // 2. Check venv
    const venvPython = getVenvPython();
    if (!(await IOUtils.exists(venvPython))) {
      return {
        ready: false,
        error: isWindows()
          ? "未安装（点击「下载预编译版」或「创建环境」）"
          : "venv 不存在（点击「创建环境」）",
      };
    }
    const result = await execCommand(
      venvPython,
      ["-c", `import pdf2zh; print(pdf2zh.__version__)`],
      { timeout: 15000 },
    );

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
      throw new Error(
        "未找到系统 Python。请安装 Python 3.10+ 并确保在 PATH 中。",
      );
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
    const result = await execCommand(pyInfo.path, ["-m", "venv", venvDir], {
      timeout: 60000,
    });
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
      throw new Error(
        `pip install 失败${result.timedOut ? "（超时 10 分钟）" : ""}: ${tail}`,
      );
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
  private async patchNumpyCompat(
    onProgress?: (msg: string) => void,
  ): Promise<void> {
    const venvPython = getVenvPython();
    const IOUtils = (globalThis as any).IOUtils;

    // Find high_level.py path via python
    const result = await execCommand(
      venvPython,
      ["-c", `import pdf2zh.high_level as h; print(h.__file__)`],
      { timeout: 10000 },
    );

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
   * Download the official standalone binary (Windows only, no Python needed).
   * Uses the with-assets version (includes DocLayout model + fonts, ~521MB).
   * Falls back to the basic version (~308MB) if with-assets fails.
   *
   * This is the recommended path for Windows users — much simpler than venv.
   */
  async downloadStandalone(
    withAssets: boolean = true,
    onProgress?: (msg: string) => void,
  ): Promise<void> {
    if (!isWindows()) {
      throw new Error(
        "standalone 二进制仅支持 Windows，macOS/Linux 请使用 venv 方式",
      );
    }

    const IOUtils = (globalThis as any).IOUtils;
    const { join } = (globalThis as any).PathUtils;
    const standDir = getStandaloneDir();

    // Determine download URL (latest release from GitHub)
    onProgress?.("查询最新版本…");
    const releaseInfo = await this.getLatestReleaseInfo();
    const version = releaseInfo.tag_name; // e.g. "v1.9.11"

    const assetName = withAssets
      ? `pdf2zh-${version}-with-assets-win64.zip`
      : `pdf2zh-${version}-win64.zip`;
    const downloadUrl = `https://github.com/PDFMathTranslate/PDFMathTranslate/releases/download/${version}/${assetName}`;

    // Download to temp file
    const tmpDir = (Zotero as any).getTempDirectory();
    const zipFile = tmpDir.clone();
    zipFile.append(`leadero-pdf2zh-${Date.now()}.zip`);

    onProgress?.(`下载 ${assetName}（${withAssets ? "~521MB" : "~308MB"}）…`);

    try {
      // Use Zotero.HTTP.request for download (handles redirects, large files)
      const response = await (Zotero as any).HTTP.request("GET", downloadUrl, {
        responseType: "arraybuffer",
        timeout: 600000, // 10 min
      });

      if (response.status !== 200) {
        // Try fallback (without assets)
        if (withAssets) {
          onProgress?.("完整版下载失败，尝试基础版…");
          return this.downloadStandalone(false, onProgress);
        }
        throw new Error(`下载失败: HTTP ${response.status}`);
      }

      await IOUtils.write(zipFile.path, new Uint8Array(response.response));
      onProgress?.("下载完成，解压中…");

      // Extract zip
      await IOUtils.makeDirectory(standDir, {
        recursive: true,
        createParents: true,
      });
      await this.extractZip(zipFile.path, standDir, onProgress);

      // Verify pdf2zh.exe exists
      const exePath = getStandaloneExe();
      if (!(await IOUtils.exists(exePath))) {
        // Maybe extracted to a subdirectory — search for it
        const children = await IOUtils.getChildren(standDir);
        for (const child of children) {
          const childExe = join(child, "pdf2zh.exe");
          if (await IOUtils.exists(childExe)) {
            // Move contents up
            const subChildren = await IOUtils.getChildren(child);
            for (const sc of subChildren) {
              const name = sc.split("/").pop().split("\\").pop();
              await IOUtils.copy(sc, join(standDir, name));
            }
            break;
          }
        }
        if (!(await IOUtils.exists(exePath))) {
          throw new Error(`解压后未找到 pdf2zh.exe（在 ${standDir}）`);
        }
      }

      onProgress?.("standalone 安装完成");
    } finally {
      try {
        await IOUtils.remove(zipFile.path);
      } catch {
        /* best-effort */
      }
    }
  }

  /** Query GitHub API for latest pdf2zh release. */
  private async getLatestReleaseInfo(): Promise<{ tag_name: string }> {
    const response = await (Zotero as any).HTTP.request(
      "GET",
      "https://api.github.com/repos/PDFMathTranslate/PDFMathTranslate/releases/latest",
      { headers: { Accept: "application/vnd.github+json" }, timeout: 30000 },
    );
    if (response.status !== 200) {
      throw new Error(`查询最新版本失败: HTTP ${response.status}`);
    }
    return JSON.parse(response.responseText);
  }

  /**
   * Extract a zip file to a directory. Uses the OS's built-in unzip
   * (Windows: tar -xf or PowerShell Expand-Archive; Unix: unzip).
   */
  private async extractZip(
    zipPath: string,
    destDir: string,
    onProgress?: (msg: string) => void,
  ): Promise<void> {
    onProgress?.("解压中（可能需要 1-2 分钟）…");
    // Windows 10+ has tar built-in which handles zip
    const isWin = isWindows();

    const exe = isWin ? "C:\\Windows\\System32\\tar.exe" : "/usr/bin/unzip";
    const args = isWin
      ? ["-xf", zipPath, "-C", destDir]
      : ["-o", zipPath, "-d", destDir];

    const result = await execCommand(exe, args, { timeout: 300000 });
    if (result.exitCode !== 0) {
      // Fallback: try PowerShell Expand-Archive (Windows)
      if (isWin) {
        onProgress?.("尝试 PowerShell 解压…");
        const psResult = await execCommand(
          "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            `Expand-Archive -Path '${zipPath}' -DestinationPath '${destDir}' -Force`,
          ],
          { timeout: 300000 },
        );
        if (psResult.exitCode !== 0) {
          throw new Error(`解压失败: ${psResult.stderr || result.stderr}`);
        }
      } else {
        throw new Error(`解压失败: ${result.stderr}`);
      }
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
    onProgress?.(
      "提示：首次翻译时 pdf2zh 会自动下载 DocLayout-YOLO 模型 (~72MB)",
    );
    return this.checkReady();
  }
}

const PythonEnvManager = new PythonEnvManagerClass();
export default PythonEnvManager;
// Re-export execCommand for Pdf2zhRunner to use
export { execCommand, detectSystemPython };
