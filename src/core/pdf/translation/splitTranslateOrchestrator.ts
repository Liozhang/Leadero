/**
 * splitTranslateOrchestrator — One-click "translate this PDF and open it split
 * against the original".
 *
 * Wires the three already-verified components into a single flow:
 *   translatePdfPage (A→B→C pipeline) + zoteroPdfRasterizer + openSplitView
 *
 * Flow (order matters — rasterizer needs the source open in a reader):
 *   1. Open the source PDF in a reader (so rasterizer can reuse its pdf.js).
 *   2. Wait for the reader's pdf.js to be ready.
 *   3. For each page: translatePdfPage → collect per-page bytes.
 *   4. mergePageBytes → one multi-page translated PDF.
 *   5. importTranslatedBytes → save as a Zotero attachment under the source's
 *      parent (so split-view sibling lookup finds it).
 *   6. openSplitView(win, source, translated).
 *
 * Translation uses modelRouter.resolve("translate.reader") DIRECTLY (not
 * LeaderoAPI.translate.translateText), because the formula-preserving prompt is
 * a hard constraint — {vn} placeholders must survive translation or Stage C
 * can't stitch formulas back. translateText's default prompt is too loose.
 *
 * Model + font assets (DocLayout ONNX 71.8MB, Noto Sans SC 17.7MB) are resolved
 * from a local cache dir; if absent, the orchestrator reports a clear error
 * pointing the user to download them (first version doesn't auto-download —
 * the download UI / ModelDownloadManager hookup is a follow-up; tests pre-place
 * the files).
 *
 * @module core/pdf/translation/splitTranslateOrchestrator
 */

import {
  translatePdfPage,
} from "./translatePdfLayout";
import type { ParagraphTranslator } from "./translateParagraphs";
import { zoteroPdfRasterizer } from "./ZoteroPdfRasterizer";
import { DocLayoutOnnxDetector } from "../layout/DocLayoutOnnxDetector";
import { mergePageBytes } from "./pdfMerge";
import { importTranslatedBytes } from "./translatedAttachment";
import { openSplitView } from "../splitview/splitViewFactory";
import { getPrefDynamic } from "../../../utils/prefs";
import {
  systemChineseFontPaths,
  fontLangForTarget,
  isCjkTarget,
  readFontBytesForLang,
} from "../platform";

// ─── Asset cache resolution ───────────────────────────────────────────

/**
 * Resolve a cached asset. Tries, in order:
 *   1. {DataDir}/leadero/translation-assets/<filename>  (production)
 *   2. D:\github_code\leadero\test\fixtures\<filename>  (dev/test fallback)
 *
 * The dev fallback exists because zotero-plugin-scaffold's `test` command uses
 * an isolated profile under .scaffold/test/data that is RESET each run, so any
 * files placed under {DataDir} there are wiped. The test fixtures dir persists.
 *
 * First version uses fixed local dirs rather than ModelDownloadManager —
 * DocLayout's HF/ModelScope repo ids differ, and ModelDownloadManager's mirrors
 * don't support per-model overrides. Wiring real download UI is a follow-up.
 */
function assetCandidatePaths(filename: string): string[] {
  const candidates: string[] = [];
  try {
    const dataDir = (Zotero as any).DataDirectory?.dir;
    if (dataDir)
      candidates.push(`${dataDir}/leadero/translation-assets/${filename}`);
  } catch {
    /* ignore */
  }
  // System Chinese fonts (same list as opendataloaderSplitAdapter).
  try {
    const sys = systemChineseFontPaths();
    if (sys.length) candidates.push(...sys);
  } catch {
    /* ignore */
  }
  return candidates;
}

async function assetExists(filename: string): Promise<string | null> {
  const IOUtils = (globalThis as any).IOUtils;
  if (!IOUtils) return null;
  for (const p of assetCandidatePaths(filename)) {
    try {
      if (await IOUtils.exists(p)) return p;
    } catch {
      /* try next */
    }
  }
  return null;
}

async function readAssetBytes(filename: string): Promise<ArrayBuffer | null> {
  const p = await assetExists(filename);
  if (!p) return null;
  try {
    const IOUtils = (globalThis as any).IOUtils;
    const bytes: Uint8Array = await IOUtils.read(p);
    return bytes.buffer as ArrayBuffer;
  } catch {
    return null;
  }
}

// ─── Translator ──────────────────────────────────────────────────────

function makeTranslator(
  targetLanguage: string,
  sourceLanguage?: string,
): ParagraphTranslator {
  return async (text, _tgt, _src) => {
    const { createTranslator } = await import("../../translation/translationEngines");
    return createTranslator(targetLanguage, sourceLanguage)(text, targetLanguage, sourceLanguage);
  };
}

// ─── Reader readiness ─────────────────────────────────────────────────

/** Wait up to 15s for the reader's internal _reader to appear (pdf.js ready). */
async function waitForReaderPdf(reader: any): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < 15000) {
    const internal = reader?._internalReader?._primaryView;
    if (internal) return;
    await (Zotero as any).Promise.delay(100);
  }
  throw new Error("reader pdf.js 未在 15s 内就绪");
}

/**
 * Get page count from the already-open reader's pdf.js (PDFViewerApplication.
 * pdfDocument.numPages). Avoids PdfJsEngine.loadDocument, which imports pdf.js
 * on the main thread and crashes on missing DOMMatrix (same root cause as the
 * rasterizer — see ZoteroPdfRasterizer.ts header).
 */
async function getReaderPageCount(reader: any): Promise<number> {
  const start = Date.now();
  while (Date.now() - start < 15000) {
    try {
      const iframe = reader?._internalReader?._primaryView?._iframe;
      const iframeWin = iframe?.contentWindow;
      const wrappedWin = iframeWin?.wrappedJSObject || iframeWin;
      const pdfDocument =
        wrappedWin?.PDFViewerApplication?.pdfViewer?.pdfDocument ||
        wrappedWin?.PDFViewerApplication?.pdfDocument;
      const n = pdfDocument?.numPages;
      if (typeof n === "number" && n > 0) return n;
    } catch {
      /* not ready yet */
    }
    await (Zotero as any).Promise.delay(100);
  }
  throw new Error("无法从 reader 获取页数（pdfDocument 未就绪）");
}

// ─── Public API ───────────────────────────────────────────────────────

export interface OrchestrateOptions {
  /** Source attachment item (the original PDF). */
  sourceItem: any;
  /** Target language code, e.g. "zh-CN". */
  targetLanguage: string;
  /** Optional progress callback (pageNum 1-indexed, total, message). */
  onProgress?: (info: { page: number; total: number; message: string }) => void;
  /** Optional source language hint. */
  sourceLanguage?: string;
}

export interface OrchestrateResult {
  translatedAttachmentId: number;
  splitTabID: string;
  pagesTranslated: number;
}

/**
 * Translate a source PDF end-to-end and open it split against the original.
 *
 * @returns info about the created translated attachment + the split-view tab.
 * @throws if AI not configured, assets missing, or any stage fails.
 */
export async function orchestrateSplitTranslate(
  opts: OrchestrateOptions,
): Promise<OrchestrateResult> {
  const { sourceItem, targetLanguage, sourceLanguage } = opts;
  const attachmentId: number = sourceItem.id;

  // ── Resolve assets (model + font) ──
  const MODEL_FILE = "doclayout_yolo_docstructbench_imgsz1024.onnx";
  const modelPath = await assetExists(MODEL_FILE);
  // CJK font: prefer a user-placed asset for this language's script, then fall
  // through to the OS system-default font for that script (zh/ja/ko). For a
  // non-CJK target, no CJK font is loaded.
  const CJK_FONT_FILES: Record<"zh" | "ja" | "ko", string> = {
    zh: "NotoSansSC.ttf",
    ja: "NotoSansJP.ttf",
    ko: "NotoSansKR.ttf",
  };
  const cjkLang = fontLangForTarget(targetLanguage);
  const FONT_FILE =
    isCjkTarget(targetLanguage) && (cjkLang === "zh" || cjkLang === "ja" || cjkLang === "ko")
      ? CJK_FONT_FILES[cjkLang]
      : null;
  const cjkFontBytes = FONT_FILE ? await readAssetBytes(FONT_FILE) : null;
  // Latin font for the Latin runs in mixed paragraphs (always resolved).
  const latinFontBytes = await readFontBytesForLang("latin");
  if (!modelPath) {
    throw new Error(
      "DocLayout-YOLO 模型未下载。请先下载到以下任一位置：\n  " +
        assetCandidatePaths(MODEL_FILE).join("\n  ") +
        "\n（运行时自动下载功能尚未接入）",
    );
  }

  // ── 1. Open source in a reader (rasterizer needs it) ──
  const win = (Zotero as any).getMainWindow();
  let reader: any = await (Zotero as any).Reader.open(attachmentId);
  if (!reader) {
    // open() returns undefined when already open — find existing.
    reader = (Zotero as any).Reader._readers?.find(
      (r: any) => r.itemID === attachmentId,
    );
  }
  if (!reader) throw new Error("无法打开原文 reader");
  await waitForReaderPdf(reader);

  // ── 2. Page count — from the already-open reader's pdf.js (NOT PdfJsEngine,
  //    which would import pdf.js on the main thread and hit DOMMatrix crash).
  //    The reader's PDFViewerApplication.pdfDocument exposes numPages directly.
  const total = await getReaderPageCount(reader);
  const translate = makeTranslator(targetLanguage, sourceLanguage);

  // ── 3. Translate each page (serial — avoids API rate limits) ──
  const detector = new DocLayoutOnnxDetector();
  try {
    await detector.load(modelPath);
  } catch (e: any) {
    try {
      (globalThis as any).IOUtils?.writeUTF8?.(
        "D:\\github_code\\leadero\\.scaffold\\orch-diag.txt",
        "ORT LOAD FAILED: " +
          (e?.message || String(e)) +
          "\nSTACK: " +
          (e?.stack || "") +
          "\n",
      );
    } catch (_e) {
      /* best-effort: ignore */
    }
    throw e;
  }
  // ORT loaded OK — now translate each page
  try {
    (globalThis as any).IOUtils?.writeUTF8?.(
      "D:\\github_code\\leadero\\.scaffold\\orch-diag.txt",
      "ORT OK, starting pages. total=" + total + "\n",
    );
  } catch (_e) {
    /* best-effort: ignore */
  }
  const pageBytes: Uint8Array[] = [];
  try {
    for (let pageNum = 1; pageNum <= total; pageNum++) {
      opts.onProgress?.({
        page: pageNum,
        total,
        message: `翻译第 ${pageNum}/${total} 页…`,
      });
      const result = await translatePdfPage({
        attachmentId,
        pageNum,
        targetLanguage,
        sourceLanguage,
        rasterizePage: zoteroPdfRasterizer,
        translate,
        detector,
        cjkFontBytes: cjkFontBytes || undefined,
        latinFontBytes: latinFontBytes || undefined,
      });
      pageBytes.push(result.bytes);
    }
  } catch (e: any) {
    try {
      (globalThis as any).IOUtils?.writeUTF8?.(
        "D:\\github_code\\leadero\\.scaffold\\orch-diag.txt",
        "PAGE LOOP FAILED: " +
          (e?.message || String(e)) +
          "\nSTACK: " +
          (e?.stack || "") +
          "\n",
      );
    } catch (_e) {
      /* best-effort: ignore */
    }
    throw e;
  } finally {
    detector.dispose();
  }

  // ── 4. Merge ──
  opts.onProgress?.({ page: total, total, message: "合并译文 PDF…" });
  const merged = await mergePageBytes(pageBytes);

  // ── 5. Save as attachment under source's parent ──
  const parentItemID = sourceItem.parentItemID;
  if (!parentItemID) {
    throw new Error("原文无 parent item，无法挂载译文 attachment");
  }
  opts.onProgress?.({ page: total, total, message: "保存译文…" });
  const title = `Translated (${targetLanguage})`;
  const translatedAtt = await importTranslatedBytes(
    merged,
    parentItemID,
    title,
  );

  // ── 6. Open split view ──
  opts.onProgress?.({ page: total, total, message: "打开分屏…" });
  const splitTabID = await openSplitView(win, sourceItem, translatedAtt);
  if (!splitTabID) throw new Error("分屏打开失败");

  return {
    translatedAttachmentId: translatedAtt.id,
    splitTabID,
    pagesTranslated: total,
  };
}

// ─── Menu registration (reader context menu) ──────────────────────────

/**
 * Register a "Translate & Split" item in the reader's blank-area context menu.
 * On click: resolves the source attachment, runs orchestrateSplitTranslate with
 * a ProgressWindow showing per-page progress. Errors surface via the progress
 * window's error state + an alert.
 *
 * Mirrors registerSplitViewMenu's pattern (splitViewFactory.ts:290-322) but
 * drives the full translate→split flow.
 */
/**
 * Handler kept at module scope so unregisterSplitTranslateMenu() can revoke it
 * by reference via Reader.unregisterEventListener.
 */
let _splitTranslateMenuHandler: ((event: any) => void) | null = null;

export function registerSplitTranslateMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.registerEventListener !== "function") return;
  const pluginID = (globalThis as any).addon?.data?.config?.addonID;

  try {
    _splitTranslateMenuHandler = (event: any) => {
      const { reader, append } = event;
      if (!append) return;

      append({
        label: "Translate & Split (Leadero)",
        onCommand: async () => {
          const sourceItemID: number = reader?.itemID;
          if (!sourceItemID) return;
          const sourceItem = (Zotero as any).Items.get(sourceItemID);
          if (!sourceItem) return;

          // ProgressWindow — use Zotero's built-in (avoid hard dependency on
          // Leadero's ProgressWindowManager here; the built-in is sufficient
          // and keeps this module decoupled).
          let progress: any = null;
          try {
            progress = new (Zotero as any).ProgressWindow();
            progress.changeHeadline("Leadero: 翻译 PDF 中…");
            progress.addDescription("准备…");
            progress.show();

            const result = await orchestrateSplitTranslate({
              sourceItem,
              targetLanguage:
                (getPrefDynamic("translation.targetLanguage") as string | undefined) ||
                "zh-CN",
              onProgress: ({ page, total, message }) => {
                try {
                  progress.addDescription(message);
                  if (total > 0) {
                    const pct = Math.round((page / total) * 100);
                    (progress as any).setProgress?.(pct);
                  }
                } catch {
                  /* progress UI best-effort */
                }
              },
            });

            try {
              progress.addDescription(
                `完成：${result.pagesTranslated} 页已翻译`,
              );
              (progress as any).startCloseTimer?.(4000);
            } catch {
              /* ignore */
            }
          } catch (e: any) {
            Zotero.debug("[Leadero splitTranslate] failed: " + e);
            const msg = e?.message || String(e);
            try {
              progress?.addDescription("失败: " + msg);
              (progress as any).startCloseTimer?.(8000);
            } catch {
              /* ignore */
            }
            (Zotero as any).alert?.(
              "Translate & Split",
              "翻译分屏失败: " + msg,
            );
          }
        },
      });
    };
    Reader.registerEventListener(
      "createViewContextMenu",
      _splitTranslateMenuHandler,
      pluginID,
    );
  } catch (e) {
    Zotero.debug("[Leadero splitTranslate] menu registration error: " + e);
  }
}

/** Revoke the Translate & Split reader context-menu listener (plugin shutdown / disable). Best-effort. */
export function unregisterSplitTranslateMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.unregisterEventListener !== "function") return;
  if (_splitTranslateMenuHandler) {
    try {
      Reader.unregisterEventListener(
        "createViewContextMenu",
        _splitTranslateMenuHandler,
      );
    } catch (e) {
      Zotero.debug("[Leadero splitTranslate] menu unregister error: " + e);
    }
    _splitTranslateMenuHandler = null;
  }
}
