/**
 * backendSelector — Priority + fallback cascade for PDF parsing backends.
 *
 * Architecture:
 *   1. Try the PRIMARY backend (pdfParser.backend).
 *   2. On INFRASTRUCTURE error (Java missing, network timeout, auth failed,
 *      quota exhausted), fall back to the SECONDARY backend.
 *   3. On CONTENT error (parse succeeded but no text) or when fallback is
 *      disabled, throw immediately.
 *   4. If both fail, throw a combined error with both messages.
 *
 * The selector returns a unified PdfDocumentAnalysis regardless of which
 * backend succeeded — the downstream pipeline (odlAnalysisToAssembly →
 * translate → render → split) doesn't need to know which engine was used.
 */

import type { PdfDocumentAnalysis } from "./PdfIR";
import { getPrefDynamic } from "../../utils/prefs";

import { adaptOpenDataLoaderJson } from "./OpenDataLoaderJsonAdapter";
import { parsePdfToJson, checkHealth } from "./OpenDataLoaderPdfClient";
import { PdfParseError } from "./PdfParseError";

import {
  parsePdfWithMinerU,
  MinerUInfraError,
  MinerUContentError,
  loadMinerUConfig,
} from "./MinerUApiClient";
import { adaptMinerULayout } from "./MinerUJsonAdapter";

export type PdfBackend = "opendataloader" | "mineru";

export interface BackendParseOptions {
  startPage?: number;
  endPage?: number;
  signal?: AbortSignal;
  /** "embedded" for the translate pipeline (figures recovered); "off" otherwise. */
  imageOutput?: "off" | "embedded";
  onProgress?: (msg: string) => void;
}

export interface BackendParseResult {
  analysis: PdfDocumentAnalysis;
  /** The backend that actually produced the result (may differ from primary if fallback). */
  backend: PdfBackend;
  /** True if the primary backend failed and the secondary was used. */
  fellBack: boolean;
}

/**
 * Parse a PDF with priority + fallback cascade.
 */
export async function parsePdfWithFallback(
  filePath: string,
  options?: BackendParseOptions,
): Promise<BackendParseResult> {
  const primary =
    (getPrefDynamic("pdfParser.backend") as string) || "opendataloader";
  const fallbackEnabled =
    (getPrefDynamic("pdfParser.backendFallback") as boolean) ?? true;

  const onProgress = options?.onProgress ?? (() => {});

  // 1. Try primary backend.
  try {
    const analysis = await tryBackend(primary as PdfBackend, filePath, options);
    return { analysis, backend: primary as PdfBackend, fellBack: false };
  } catch (e) {
    // Content errors don't trigger fallback.
    if (!isInfraError(e)) throw e;

    if (!fallbackEnabled) throw e;

    const primaryLabel = backendLabel(primary as PdfBackend);
    const secondary: PdfBackend =
      primary === "mineru" ? "opendataloader" : "mineru";
    const secondaryLabel = backendLabel(secondary);

    onProgress(
      `${primaryLabel} 解析失败（${errorMessage(e)}），正在切换到 ${secondaryLabel}…`,
    );

    // Check if secondary is available before trying.
    if (!(await isBackendAvailable(secondary))) {
      throw new Error(
        `${primaryLabel} 失败（${errorMessage(e)}），且 ${secondaryLabel} 不可用`,
        { cause: e },
      );
    }

    // 2. Try fallback backend.
    try {
      const analysis = await tryBackend(secondary, filePath, options);
      return { analysis, backend: secondary, fellBack: true };
    } catch (e2) {
      throw new Error(
        `${primaryLabel} 失败（${errorMessage(e)}）；${secondaryLabel} 也失败（${errorMessage(e2)}）`,
        { cause: e2 },
      );
    }
  }
}

// ─── Backend dispatch ────────────────────────────────────────────────────

async function tryBackend(
  backend: PdfBackend,
  filePath: string,
  options?: BackendParseOptions,
): Promise<PdfDocumentAnalysis> {
  if (backend === "mineru") {
    return tryMinerU(filePath, options);
  }
  return tryOpenDataLoader(filePath, options);
}

async function tryOpenDataLoader(
  filePath: string,
  options?: BackendParseOptions,
): Promise<PdfDocumentAnalysis> {
  // Preflight: Java + JAR health.
  const health = await checkHealth();
  // debug 级：常规 preflight 记录不该占错误通道，路径只在调试开关下可见
  const dbg =
    typeof (globalThis as any).Zotero?.debug === "function"
      ? (m: string) => (globalThis as any).Zotero.debug(m)
      : (m: string) => console.debug(m);
  dbg(
    `[Leadero ODL] tryOpenDataLoader: health=${health.healthy} error="${health.error ?? ""}"`,
  );
  if (!health.healthy) {
    throw new PdfParseError(
      "java-missing",
      `Java 不可用：${health.error ?? ""}`,
    );
  }

  const jsonResult = await parsePdfToJson(filePath, {
    startPage: options?.startPage,
    endPage: options?.endPage,
    format: "json",
    signal: options?.signal,
    imageOutput: options?.imageOutput ?? "off",
  });

  if (!jsonResult.success || !jsonResult.data) {
    // Classify: timeout vs parse-failed vs no-text
    const err = jsonResult.error || "";
    throw classifyOdlRuntimeError(err);
  }

  const analysis = adaptOpenDataLoaderJson(jsonResult.data);
  if (!analysis.pages || analysis.pages.length === 0) {
    throw new PdfParseError("no-text", "解析完成但无页面");
  }
  return analysis;
}

async function tryMinerU(
  filePath: string,
  options?: BackendParseOptions,
): Promise<PdfDocumentAnalysis> {
  const result = await parsePdfWithMinerU(filePath, {
    signal: options?.signal,
    onProgress: options?.onProgress,
  });

  const analysis = adaptMinerULayout(result.layoutJson, result.images);
  if (!analysis.pages || analysis.pages.length === 0) {
    throw new MinerUContentError("MinerU 解析完成但未返回任何页面");
  }
  return analysis;
}

// ─── Availability check ──────────────────────────────────────────────────

async function isBackendAvailable(backend: PdfBackend): Promise<boolean> {
  if (backend === "mineru") {
    const config = loadMinerUConfig();
    if (config.mode === "cloud") return !!config.apiToken;
    return !!config.serverUrl; // local mode just needs a URL
  }
  // ODL: check Java availability (quick, no JAR spawn).
  try {
    const health = await checkHealth();
    return health.healthy;
  } catch (e) {
    Zotero.debug("[Leadero] backendSelector: " + e);
    return false;
  }
}

// ─── Error classification ────────────────────────────────────────────────

/**
 * Determine whether an error is an "infrastructure" error that should
 * trigger fallback, vs. a "content" error that should propagate directly.
 */
function isInfraError(e: any): boolean {
  const msg = String(e?.message || e);

  // M-20: user cancellation is NOT an infrastructure error — an AbortError
  // (or 已取消/cancelled wording) must never trigger the secondary-backend
  // fallback, which would restart a parse the user just cancelled.
  if (e?.name === "AbortError" || /abort|已取消|cancelled/i.test(msg)) {
    return false;
  }

  // MinerU infra errors → fallback
  if (e instanceof MinerUInfraError) return true;
  // MinerU content errors → no fallback
  if (e instanceof MinerUContentError) return false;

  // ODL PdfParseError
  if (e instanceof PdfParseError) {
    const reason = (e as any).reason as string;
    // Infrastructure reasons: can be fixed by switching backends
    if (
      reason === "java-missing" ||
      reason === "jar-missing" ||
      reason === "timeout"
    ) {
      return true;
    }
    // Content reasons: switching backends likely won't help
    return false;
  }

  // Generic network errors → infra
  if (e instanceof TypeError) return true;
  // M-20: "abort" removed from the infra pattern — see the cancellation
  // guard at the top of this function.
  if (/network|fetch|timeout|ECONN|socket/i.test(msg)) return true;

  return false;
}

function classifyOdlRuntimeError(error: string): PdfParseError {
  const lower = error.toLowerCase();
  if (lower.includes("timeout") || lower.includes("timed out")) {
    return new PdfParseError("timeout", error);
  }
  // M-25: match Java *launch-failure* signatures instead of the bare "java"
  // substring — a java.lang.* stack trace from a RUNNING JVM (e.g.
  // NullPointerException) is a runtime error, not "Java is not installed".
  const javaLaunchFailure =
    /java.*(is not recognized|not found|command not found|no such file|无法找到|找不到)|(no such file|无法找到|找不到).*java/i.test(
      lower,
    ) ||
    (lower.includes("jvm") && lower.includes("not found"));
  if (javaLaunchFailure) {
    return new PdfParseError("java-missing", error);
  }
  return new PdfParseError("parse-failed", error);
}

// ─── Utilities ───────────────────────────────────────────────────────────

function backendLabel(backend: PdfBackend): string {
  return backend === "mineru" ? "MinerU" : "OpenDataLoader";
}

function errorMessage(e: any): string {
  return e?.message || String(e);
}
