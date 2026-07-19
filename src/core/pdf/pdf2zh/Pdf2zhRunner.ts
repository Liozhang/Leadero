/**
 * Pdf2zhRunner — Execute pdf2zh CLI to translate a PDF.
 *
 * Uses the venv python from PythonEnvManager to run a launcher script that:
 * 1. Injects API keys via environment variables (not command line — security)
 * 2. Calls `python -m pdf2zh <args>`
 * 3. Outputs JSON result (returncode, stdout, stderr)
 *
 * pdf2zh CLI: `pdf2zh <input.pdf> -o <outdir> -li <lang> -lo <lang> -s <service:model>`
 * Output: `<outdir>/<basename>-mono.pdf` (translation only) + `<basename>-dual.pdf` (bilingual)
 *
 * @module core/pdf/pdf2zh/Pdf2zhRunner
 */

import { getPdf2zhExe, execCommand } from "./PythonEnvManager";

export interface TranslateOptions {
  inputPdfPath: string;
  outputDir: string;
  langIn: string;
  langOut: string;
  service: string; // "google" | "openai" | "openai:gpt-4o-mini" | ...
  envVars: Record<string, string>; // API keys (OPENAI_API_KEY etc.)
  pages?: string; // "1-5" or undefined (all pages)
  timeout?: number; // default 1800s
  onProgress?: (msg: string) => void;
}

export interface TranslateResult {
  monoPdfPath: string;
  dualPdfPath: string;
  stdout: string;
  stderr: string;
}

/** Launcher script content — injected as a temp .py file. */
const LAUNCHER_SCRIPT = `"""Leadero pdf2zh launcher — injects env vars then calls pdf2zh CLI."""
import sys, os, json, subprocess

env_file = sys.argv[1]
pdf2zh_args = sys.argv[2:]

with open(env_file) as f:
    env = json.load(f)
for k, v in env.items():
    os.environ[k] = str(v)

result = subprocess.run(
    [sys.executable, "-m", "pdf2zh"] + pdf2zh_args,
    capture_output=True, text=True, timeout=1800,
    cwd=os.path.dirname(pdf2zh_args[0]) if pdf2zh_args else None,
)

print(json.dumps({
    "returncode": result.returncode,
    "stdout": result.stdout[-5000:],
    "stderr": result.stderr[-5000:],
}))
`;

/**
 * Translate a PDF using pdf2zh CLI in the venv.
 *
 * @returns paths to the mono (translation-only) and dual (bilingual) PDFs.
 * @throws if venv not ready, pdf2zh fails, or output files not found.
 */
export async function translatePdfWithPdf2zh(
  opts: TranslateOptions,
): Promise<TranslateResult> {
  const IOUtils = (globalThis as any).IOUtils;
  // On Windows IOUtils.exists needs backslash paths
  const isWin = Zotero.platform === "win32" || Zotero.isWin ||
    (typeof navigator !== "undefined" && navigator.platform?.startsWith("Win"));
  const sep = isWin ? "\\" : "/";
  const joinPath = (...parts: string[]): string => parts.join(sep);

  // Resolve pdf2zh executable (standalone binary preferred over venv)
  const exeInfo = await getPdf2zhExe();
  if (!exeInfo) {
    throw new Error("pdf2zh 未安装，请在设置中点击「下载预编译版」或「创建环境」");
  }
  const { exe: pdf2zhExe, isStandalone } = exeInfo;

  // Write env JSON to temp file (API keys)
  const tmpDir = (Zotero as any).getTempDirectory();
  const ts = Date.now();
  const envFile = tmpDir.clone();
  envFile.append(`leadero-pdf2zh-${ts}-env.json`);

  // Build pdf2zh CLI args
  const serviceArg = opts.service;
  const pdf2zhArgs = [
    opts.inputPdfPath,
    "-li", opts.langIn,
    "-lo", opts.langOut,
    "-s", serviceArg,
    "--output", opts.outputDir,
  ];
  if (opts.pages) {
    pdf2zhArgs.push("-p", opts.pages);
  }

  // pdf2zh 1.7.x outputs {basename}-en.pdf (source lang) and {basename}-zh.pdf (target lang)
  // to the input file's directory. We need to handle both naming conventions.
  const basename = opts.inputPdfPath
    .replace(/[\\/]/g, "/")
    .split("/")
    .pop()!
    .replace(/\.pdf$/i, "");
  const inputDir = opts.inputPdfPath.replace(/\//g, "\\").split("\\").slice(0, -1).join("\\") || ".";
  // Try multiple possible output names (1.7.x: *-{lang}.pdf, newer: *-mono.pdf/*-dual.pdf)
  const possibleOutputs = [
    joinPath(inputDir.replace(/\\/g, "\\"), `${basename}-${opts.langOut}.pdf`),
    joinPath(inputDir.replace(/\\/g, "\\"), `${basename}-mono.pdf`),
    joinPath(opts.outputDir, `${basename}-${opts.langOut}.pdf`),
    joinPath(opts.outputDir, `${basename}-mono.pdf`),
  ];

  try {
    // Write env JSON
    await IOUtils.writeUTF8(envFile.path, JSON.stringify(opts.envVars));

    opts.onProgress?.("启动 pdf2zh 翻译…");

    let result;
    if (isStandalone) {
      // Standalone: run pdf2zh.exe directly with env vars injected
      result = await execCommand(
        pdf2zhExe,
        [...pdf2zhArgs],
        { timeout: opts.timeout ?? 1800000, env: opts.envVars },
      );
    } else {
      // venv: use launcher script to inject env vars then call pdf2zh
      const launcherFile = tmpDir.clone();
      launcherFile.append(`leadero-pdf2zh-${ts}.py`);
      await IOUtils.writeUTF8(launcherFile.path, LAUNCHER_SCRIPT);
      result = await execCommand(
        pdf2zhExe,
        [launcherFile.path, envFile.path, ...pdf2zhArgs],
        { timeout: opts.timeout ?? 1800000, env: {} },
      );
      try { await IOUtils.remove(launcherFile.path); } catch { /* best-effort */ }
    }

    if (result.timedOut) {
      throw new Error("pdf2zh 翻译超时（30 分钟）");
    }

    // For standalone: result is direct (no JSON wrapper)
    // For venv launcher: parse JSON from stdout's last line
    let exitCode = result.exitCode;
    let stdout = result.stdout;
    let stderr = result.stderr;

    if (!isStandalone) {
      try {
        const lines = result.stdout.trim().split("\n");
        const launcherResult = JSON.parse(lines[lines.length - 1]);
        exitCode = launcherResult.returncode;
        stdout = launcherResult.stdout;
        stderr = launcherResult.stderr;
      } catch {
        // If JSON parse fails, use raw output
      }
    }

    if (exitCode !== 0) {
      const tail = (stderr || stdout || "").slice(-500);
      throw new Error(`pdf2zh 翻译失败 (exit ${exitCode}): ${tail}`);
    }

    // Find the actual output file (try all possible naming conventions)
    let monoPdfPath: string | null = null;
    for (const candidate of possibleOutputs) {
      if (await IOUtils.exists(candidate)) {
        monoPdfPath = candidate;
        break;
      }
    }
    if (!monoPdfPath) {
      // List files in input dir to find any new PDF
      const inputDirFiles = await IOUtils.getChildren(inputDir).catch(() => []);
      const newPdfs = inputDirFiles.filter(
        (f: string) => f.endsWith(".pdf") && f !== opts.inputPdfPath && f.includes(basename)
      );
      if (newPdfs.length > 0) {
        monoPdfPath = newPdfs[0];
      }
    }
    if (!monoPdfPath) {
      throw new Error(
        `pdf2zh 翻译完成但未找到输出文件。预期: ${possibleOutputs.join(" 或 ")}。\nstdout: ${stdout.slice(-500)}`,
      );
    }

    // dualPdfPath: try to find, fall back to mono
    const dualCandidates = [
      joinPath(inputDir.replace(/\\/g, "\\"), `${basename}-dual.pdf`),
      joinPath(inputDir.replace(/\\/g, "\\"), `${basename}-${opts.langIn}.pdf`),
    ];
    let dualPdfPath = monoPdfPath;
    for (const c of dualCandidates) {
      if (await IOUtils.exists(c)) { dualPdfPath = c; break; }
    }

    opts.onProgress?.("翻译完成");

    return {
      monoPdfPath,
      dualPdfPath,
      stdout,
      stderr,
    };
  } finally {
    // Cleanup env file (launcherFile only exists in venv path, cleaned there)
    try { await IOUtils.remove(envFile.path); } catch { /* best-effort */ }
  }
}
