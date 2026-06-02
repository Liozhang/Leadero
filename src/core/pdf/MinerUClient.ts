/**
 * MinerU PDF-to-Markdown Client
 *
 * Supports both local MinerU API server and cloud API (mineru.net).
 * Uses async task pattern: POST /tasks → poll GET /tasks/{id} → fetch result.
 *
 * Local API: No authentication required (default http://127.0.0.1:8000)
 * Cloud API: Requires API key, sent via Authorization header
 */

import { getPref } from "../../utils/prefs";

// ─── Types ───────────────────────────────────────────────────────────────

export interface MinerUConfig {
  serverUrl: string;
  apiKey: string;
  backend: string;
  parseMethod: string;
  lang: string;
  formulaEnable: boolean;
  tableEnable: boolean;
  returnImages: boolean;
  timeout: number; // seconds
}

export interface MinerUParseOptions {
  startPage?: number;
  endPage?: number;
}

export interface MinerUParseResult {
  success: boolean;
  markdown: string;
  images: Record<string, string>; // filename → data:image/... base64
  source: "mineru";
  taskId?: string;
  error?: string;
}

interface HealthResult {
  healthy: boolean;
  version?: string;
  error?: string;
}

// ─── Config loader ───────────────────────────────────────────────────────

function localeToMineruLang(): string {
  const locale = (Zotero.locale || 'en-US').toLowerCase();
  if (locale.startsWith('zh')) return 'ch';
  if (locale.startsWith('ja')) return 'japan';
  if (locale.startsWith('ko')) return 'korean';
  return 'en';
}

function loadConfig(): MinerUConfig {
  return {
    serverUrl: (getPref("pdfParser.mineru.serverUrl") as string) || "http://127.0.0.1:8000",
    apiKey: (getPref("pdfParser.mineru.apiKey") as string) || "",
    backend: (getPref("pdfParser.mineru.backend") as string) || "hybrid-auto-engine",
    parseMethod: (getPref("pdfParser.mineru.parseMethod") as string) || "auto",
    lang: localeToMineruLang(),
    formulaEnable: (getPref("pdfParser.mineru.formulaEnable") as boolean) ?? true,
    tableEnable: (getPref("pdfParser.mineru.tableEnable") as boolean) ?? true,
    returnImages: (getPref("pdfParser.mineru.returnImages") as boolean) ?? false,
    timeout: (getPref("pdfParser.mineru.timeout") as number) || 300,
  };
}

function buildHeaders(config: MinerUConfig): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Plugin-Name": "leadero",
    "X-Leadero-Version": "0.1.0",
    "X-Addon-ID": "leadero@leadero.dev",
  };
  if (config.apiKey) {
    headers["Authorization"] = `Bearer ${config.apiKey}`;
  }
  return headers;
}

// ─── Health check ────────────────────────────────────────────────────────

/**
 * Check MinerU server health via GET /health.
 * Uses Zotero.HTTP.request (standard project pattern).
 */
export async function checkHealth(serverUrl?: string): Promise<HealthResult> {
  const url = (serverUrl || loadConfig().serverUrl).replace(/\/+$/, "");
  try {
    const resp = await Zotero.HTTP.request("GET", `${url}/health`, {
      headers: {
        "X-Plugin-Name": "leadero",
        "X-Leadero-Version": "0.1.0",
        "X-Addon-ID": "leadero@leadero.dev",
      },
      responseType: "json",
      timeout: 5000,
    });
    const data = resp.response as any;
    return {
      healthy: data?.status === "healthy",
      version: data?.version,
    };
  } catch (e: any) {
    return { healthy: false, error: e.message || "Connection failed" };
  }
}

// ─── Multipart body builder (fallback for XUL environments) ──────────────

function concatArrayBuffers(buffers: ArrayBuffer[]): ArrayBuffer {
  const totalLen = buffers.reduce((sum, buf) => sum + buf.byteLength, 0);
  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (const buf of buffers) {
    result.set(new Uint8Array(buf), offset);
    offset += buf.byteLength;
  }
  return result.buffer as ArrayBuffer;
}

function encode(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

/**
 * Manually build a multipart/form-data body.
 * Used when FormData is unavailable in the XUL runtime.
 */
function buildMultipartBody(
  pdfBytes: ArrayBuffer,
  fileName: string,
  options: {
    backend: string;
    parseMethod: string;
    lang: string;
    formulaEnable: boolean;
    tableEnable: boolean;
    returnImages: boolean;
    startPage: number;
    endPage?: number;
  }
): { body: ArrayBuffer; contentType: string } {
  const boundary = `----LeaderoMinerU${Date.now()}`;
  const parts: ArrayBuffer[] = [];

  // File field
  parts.push(
    encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${fileName}"\r\nContent-Type: application/pdf\r\n\r\n`
    ).buffer as ArrayBuffer
  );
  parts.push(pdfBytes);
  parts.push(encode("\r\n").buffer as ArrayBuffer);

  // Text fields
  const textFields: Record<string, string> = {
    backend: options.backend,
    parse_method: options.parseMethod,
    lang_list: options.lang,
    formula_enable: String(options.formulaEnable),
    table_enable: String(options.tableEnable),
    return_md: "true",
    return_images: String(options.returnImages),
    start_page_id: String(options.startPage),
    ...(options.endPage !== undefined ? { end_page_id: String(options.endPage) } : {}),
  };

  for (const [key, value] of Object.entries(textFields)) {
    parts.push(
      encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`
      ).buffer as ArrayBuffer
    );
  }

  parts.push(encode(`--${boundary}--\r\n`).buffer as ArrayBuffer);

  return {
    body: concatArrayBuffers(parts),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

// ─── Async task submit (XHR) ─────────────────────────────────────────────

/**
 * Submit an async parse task via POST /tasks using XMLHttpRequest.
 * XHR supports multipart/form-data natively on the Mozilla platform.
 */
function submitAsyncTask(
  config: MinerUConfig,
  pdfBytes: ArrayBuffer,
  fileName: string,
  pageOptions: MinerUParseOptions
): Promise<{ task_id: string }> {
  const baseUrl = config.serverUrl.replace(/\/+$/, "");

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${baseUrl}/tasks`, true);
    xhr.timeout = 30000; // Submit timeout (not parse timeout)

    // Set auth header for cloud API
    if (config.apiKey) {
      xhr.setRequestHeader("Authorization", `Bearer ${config.apiKey}`);
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText ?? "");
          resolve({ task_id: data.task_id });
        } catch {
          reject(new Error("Invalid response from MinerU server"));
        }
      } else {
        reject(new Error(`Submit failed: HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during file upload"));
    xhr.ontimeout = () => reject(new Error("Upload timed out (30s)"));

    // Try native FormData first; fall back to manual multipart
    // MinerU uses 0-based page IDs (start_page_id=0 means page 1).
    // When no range is specified, omit the parameters so the server processes all pages.
    const startPage = pageOptions.startPage ?? 0;
    const endPage = pageOptions.endPage;

    try {
      const formData = new FormData();
      formData.append("files", new Blob([pdfBytes], { type: "application/pdf" }), fileName);
      formData.append("backend", config.backend);
      formData.append("parse_method", config.parseMethod);
      formData.append("lang_list", config.lang);
      formData.append("formula_enable", String(config.formulaEnable));
      formData.append("table_enable", String(config.tableEnable));
      formData.append("return_md", "true");
      formData.append("return_images", String(config.returnImages));
      formData.append("start_page_id", String(startPage));
      if (endPage !== undefined) {
        formData.append("end_page_id", String(endPage));
      }
      xhr.send(formData);
    } catch {
      // FormData not available — use manual multipart
      const { body, contentType } = buildMultipartBody(pdfBytes, fileName, {
        backend: config.backend,
        parseMethod: config.parseMethod,
        lang: config.lang,
        formulaEnable: config.formulaEnable,
        tableEnable: config.tableEnable,
        returnImages: config.returnImages,
        startPage,
        endPage,
      });
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.send(body);
    }
  });
}

// ─── Poll for result ─────────────────────────────────────────────────────

/**
 * Poll task status via GET /tasks/{id} and fetch result via GET /tasks/{id}/result.
 * Uses Zotero.HTTP.request (standard project pattern).
 */
async function pollForResult(
  config: MinerUConfig,
  taskId: string
): Promise<MinerUParseResult> {
  const baseUrl = config.serverUrl.replace(/\/+$/, "");
  const headers = buildHeaders(config);
  const deadline = Date.now() + config.timeout * 1000;
  const interval = 2000;

  while (Date.now() < deadline) {
    await (Zotero as any).Promise.delay(interval);

    const resp = await Zotero.HTTP.request("GET", `${baseUrl}/tasks/${taskId}`, {
      headers,
      responseType: "json",
      timeout: 10000,
    });
    const data = resp.response as any;

    if (data.status === "completed") {
      // Fetch full result
      const resultResp = await Zotero.HTTP.request(
        "GET",
        `${baseUrl}/tasks/${taskId}/result`,
        {
          headers,
          responseType: "json",
          timeout: 30000,
        }
      );
      const resultData = resultResp.response as any;

      // Extract markdown from first result entry
      const results = resultData?.results || {};
      const firstKey = Object.keys(results)[0];
      const entry = firstKey ? results[firstKey] : null;

      return {
        success: true,
        markdown: entry?.md_content || "",
        images: entry?.images || {},
        source: "mineru",
        taskId,
      };
    }

    if (data.status === "failed") {
      return {
        success: false,
        markdown: "",
        images: {},
        source: "mineru",
        taskId,
        error: data.error || "MinerU parse failed",
      };
    }

    // status === "pending" | "processing" → continue polling
  }

  return {
    success: false,
    markdown: "",
    images: {},
    source: "mineru",
    taskId,
    error: `Parse timed out (${config.timeout}s)`,
  };
}

// ─── Main parse entry point ──────────────────────────────────────────────

/**
 * Parse a PDF file to Markdown using MinerU.
 *
 * Flow:
 * 1. Read PDF binary from disk
 * 2. Submit async task (POST /tasks) via XHR
 * 3. Poll status (GET /tasks/{id}) until completed
 * 4. Fetch result (GET /tasks/{id}/result)
 *
 * @param filePath - Absolute path to the PDF file
 * @param pageOptions - Optional page range
 * @returns Parsed markdown and extracted images
 */
export async function parsePdfToMarkdown(
  filePath: string,
  pageOptions?: MinerUParseOptions
): Promise<MinerUParseResult> {
  const config = loadConfig();

  // Read PDF binary
  const { default: fileManager } = await import("../files/FileManager");
  const pdfBytes = await fileManager.getBinaryContentsAsync(filePath);

  // Extract filename from path
  const fileName = filePath.split(/[\\/]/).pop() || "document.pdf";

  // Submit async task
  const { task_id } = await submitAsyncTask(config, pdfBytes, fileName, pageOptions || {});

  // Poll for result
  return pollForResult(config, task_id);
}
