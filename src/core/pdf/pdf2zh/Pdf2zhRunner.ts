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

import { getVenvPython, execCommand } from "./PythonEnvManager";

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
  const venvPython = getVenvPython();
  const IOUtils = (globalThis as any).IOUtils;
  const { join } = (globalThis as any).PathUtils;

  if (!(await IOUtils.exists(venvPython))) {
    throw new Error("pdf2zh venv 不存在，请在设置中安装");
  }

  // Write launcher script + env JSON to temp files
  const tmpDir = (Zotero as any).getTempDirectory();
  const ts = Date.now();
  const launcherFile = tmpDir.clone();
  launcherFile.append(`leadero-pdf2zh-${ts}.py`);
  const envFile = tmpDir.clone();
  envFile.append(`leadero-pdf2zh-${ts}-env.json`);

  // Build pdf2zh CLI args
  // Note: pdf2zh 1.7.x has no -o flag; output goes to the input file's directory.
  // We work around by running from the output directory.
  const serviceArg = opts.service;
  const pdf2zhArgs = [
    opts.inputPdfPath,
    "-li", opts.langIn,
    "-lo", opts.langOut,
    "-s", serviceArg,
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
  const inputDir = opts.inputPdfPath.replace(/[\\/]/g, "/").split("/").slice(0, -1).join("/") || ".";
  // Try multiple possible output names (1.7.x: *-{lang}.pdf, newer: *-mono.pdf/*-dual.pdf)
  const possibleOutputs = [
    join(inputDir, `${basename}-${opts.langOut}.pdf`),
    join(inputDir, `${basename}-mono.pdf`),
    join(opts.outputDir, `${basename}-${opts.langOut}.pdf`),
    join(opts.outputDir, `${basename}-mono.pdf`),
  ];

  try {
    // Write launcher + env
    await IOUtils.writeUTF8(launcherFile.path, LAUNCHER_SCRIPT);
    await IOUtils.writeUTF8(envFile.path, JSON.stringify(opts.envVars));

    opts.onProgress?.("启动 pdf2zh 翻译…");

    // Execute: venvPython launcher.py env.json <pdf2zh args>
    const result = await execCommand(
      venvPython,
      [launcherFile.path, envFile.path, ...pdf2zhArgs],
      { timeout: opts.timeout ?? 1800000, env: {} },
    );

    if (result.timedOut) {
      throw new Error("pdf2zh 翻译超时（30 分钟）");
    }

    // Parse launcher output (last line of stdout is JSON)
    let launcherResult: { returncode: number; stdout: string; stderr: string };
    try {
      const lines = result.stdout.trim().split("\n");
      launcherResult = JSON.parse(lines[lines.length - 1]);
    } catch {
      // If JSON parse fails, use raw output
      launcherResult = {
        returncode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
      };
    }

    if (launcherResult.returncode !== 0) {
      const tail = (launcherResult.stderr || launcherResult.stdout || "").slice(-500);
      throw new Error(`pdf2zh 翻译失败 (exit ${launcherResult.returncode}): ${tail}`);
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
        `pdf2zh 翻译完成但未找到输出文件。预期: ${possibleOutputs.join(" 或 ")}。\nstdout: ${launcherResult.stdout.slice(-500)}`,
      );
    }

    // dualPdfPath: try to find, fall back to mono
    const dualCandidates = [
      join(inputDir, `${basename}-dual.pdf`),
      join(inputDir, `${basename}-${opts.langIn}.pdf`),
    ];
    let dualPdfPath = monoPdfPath;
    for (const c of dualCandidates) {
      if (await IOUtils.exists(c)) { dualPdfPath = c; break; }
    }

    opts.onProgress?.("翻译完成");

    return {
      monoPdfPath,
      dualPdfPath,
      stdout: launcherResult.stdout,
      stderr: launcherResult.stderr,
    };
  } finally {
    // Cleanup temp files
    try { await IOUtils.remove(launcherFile.path); } catch { /* best-effort */ }
    try { await IOUtils.remove(envFile.path); } catch { /* best-effort */ }
  }
}
