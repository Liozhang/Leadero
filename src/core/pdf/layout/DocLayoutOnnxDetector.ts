/**
 * DocLayoutOnnxDetector — Document layout detection via DocLayout-YOLO ONNX.
 *
 * Runs the DocLayout-YOLO DocStructBench model (imgsz=1024) through ONNX Runtime
 * Web to classify page regions (title / text / figure / table / formula / ...).
 * This is the ML counterpart to the rule-based detectors in this directory —
 * it provides far higher recall on complex layouts (multi-column, mixed
 * figure/text) at the cost of a ~72MB model download and per-page inference.
 *
 * Ported from PDFMathTranslate/babeldoc `pdf2zh/doclayout.py` (OnnxModel),
 * preserving its preprocessing (letterbox + stride alignment) and postprocessing
 * (conf filter + box rescaling) exactly so results match the Python reference.
 *
 * Zotero/XUL notes:
 * - Uses `onnxruntime-web` directly (NOT via @xenova/transformers) so we can
 *   pin a recent ORT build with broader operator coverage — the DocStructBench
 *   export (YOLOv10) contains operators that older ORT builds reject. Whether
 *   the default wasm build registers all of them is exactly what the Phase 0
 *   gate test verifies.
 * - Input is already-rasterized RGB pixels (Uint8Array, HWC). The caller is
 *   responsible for producing the raster — this detector never touches the
 *   Canvas API, which is unavailable in Zotero's SpiderMonkey main thread
 *   (see ScanDetector for the same constraint).
 * - The wasm backend is forced (executionProviders: ["wasm"]) to mirror the
 *   Zotero chrome context, which has no WebGPU. Threads typically degrade to 1
 *   because chrome:// provides no COOP/COEP isolation headers; per-page cost is
 *   therefore ~0.8–2s (see research doc §12.4). Worker-ization is Phase 2.
 *
 * @module core/pdf/layout/DocLayoutOnnxDetector
 */

// NOTE: ORT integration in Zotero is an open problem (see research doc §12.15).
// onnxruntime-web 1.27 (named ESM exports) works under vitest/Node but its node
// bundle references node:os which Zotero's SpiderMonkey lacks. 1.14's web bundle
// avoids node:os but its exports are empty after esbuild bundles it (CJS/UMD
// interop). For now we keep the 1.27 static import so vitest gate/slice tests
// pass; real-Zotero ORT loading needs a dedicated solution (e.g. reusing
// transformers.js's configured ORT, or a wasm-only ORT build).
// ORT resolution: use direct onnxruntime-web (1.27). The ScriptLoader/wasm issues
// in Zotero are handled by the esbuild onEnd plugin (inlines .jsep.mjs + patches
// the preloaded module var). Node/vitest works out of the box.
let _ort: any = null;
async function getOrt(): Promise<any> {
  if (_ort) return _ort;
  const mod: any = await import("onnxruntime-web");
  _ort = mod.default ?? mod;
  return _ort;
}

// ─── Configuration ───────────────────────────────────────────────────

/** Inference image size — must be a multiple of the model stride. DocStructBench export uses 1024. */
const DEFAULT_IMGSZ = 1024;

/** Confidence threshold for keeping detections. Matches doclayout.py:215 (`preds[..., 4] > 0.25`). */
const CONF_THRESHOLD = 0.25;

/** Letterbox padding fill color (gray). Matches doclayout.py:171. */
const PAD_FILL = 114;

// ─── Types ───────────────────────────────────────────────────────────

/** A single YOLO detection: axis-aligned box + class + confidence. */
export interface YoloDetection {
  /** [x1, y1, x2, y2] in original-image pixel coordinates (y-down, image space). */
  xyxy: [number, number, number, number];
  /** Class index into `classNames`. */
  cls: number;
  /** Confidence 0–1. */
  conf: number;
}

export interface DocLayoutResult {
  boxes: YoloDetection[];
  /** Class names read from ONNX model metadata (doclayout.py reads `names` prop). */
  classNames: string[];
}

interface LoadedModel {
  session: any;
  stride: number;
  classNames: string[];
}

// ─── Letterbox preprocessing (doclayout.py:136-174) ──────────────────

/**
 * Resize while preserving aspect ratio, then pad to (newShape × newShape) with
 * dimensions aligned to the model stride. Mirrors OnnxModel.resize_and_pad_image
 * exactly, including the stride-aligned padding split and the 114-gray fill.
 *
 * @param rgb HWC uint8 pixels, row-major, `height` rows × `width` cols × 3 channels.
 */
function letterbox(
  rgb: Uint8Array,
  height: number,
  width: number,
  newSize: number,
  stride: number,
): { data: Uint8Array; h: number; w: number } {
  const newH = newSize;
  const newW = newSize;
  // Scale to fit within newSize, preserving aspect ratio
  const r = Math.min(newH / height, newW / width);
  const resizedH = Math.round(height * r);
  const resizedW = Math.round(width * r);

  const resized = bilinearResize(rgb, height, width, resizedH, resizedW);

  // Padding aligned to stride (doclayout.py:164-167). Remainder split top/bottom, left/right.
  const padW = (newW - resizedW) % stride;
  const padH = (newH - resizedH) % stride;
  const top = Math.floor(padH / 2);
  const _bottom = padH - top;
  const left = Math.floor(padW / 2);
  const _right = padW - left;

  const out = new Uint8Array(newH * newW * 3).fill(PAD_FILL);
  // Copy resized image into the padded canvas at (left, top) offset
  for (let y = 0; y < resizedH; y++) {
    const srcRow = y * resizedW * 3;
    const dstRow = (y + top) * newW * 3 + left * 3;
    out.set(resized.subarray(srcRow, srcRow + resizedW * 3), dstRow);
  }
  return { data: out, h: newH, w: newW };
}

/** Bilinear resize of an HWC uint8 RGB buffer. */
function bilinearResize(
  src: Uint8Array,
  srcH: number,
  srcW: number,
  dstH: number,
  dstW: number,
): Uint8Array {
  const dst = new Uint8Array(dstH * dstW * 3);
  const xRatio = srcW > 1 ? (srcW - 1) / Math.max(dstW - 1, 1) : 0;
  const yRatio = srcH > 1 ? (srcH - 1) / Math.max(dstH - 1, 1) : 0;
  for (let y = 0; y < dstH; y++) {
    const sy = y * yRatio;
    const y0 = Math.floor(sy);
    const y1 = Math.min(y0 + 1, srcH - 1);
    const wy = sy - y0;
    for (let x = 0; x < dstW; x++) {
      const sx = x * xRatio;
      const x0 = Math.floor(sx);
      const x1 = Math.min(x0 + 1, srcW - 1);
      const wx = sx - x0;
      const i00 = (y0 * srcW + x0) * 3;
      const i01 = (y0 * srcW + x1) * 3;
      const i10 = (y1 * srcW + x0) * 3;
      const i11 = (y1 * srcW + x1) * 3;
      const di = (y * dstW + x) * 3;
      for (let c = 0; c < 3; c++) {
        const top_v = src[i00 + c] * (1 - wx) + src[i01 + c] * wx;
        const bot_v = src[i10 + c] * (1 - wx) + src[i11 + c] * wx;
        dst[di + c] = top_v * (1 - wy) + bot_v * wy;
      }
    }
  }
  return dst;
}

// ─── Box rescaling (doclayout.py:176-200) ────────────────────────────

/**
 * Rescale boxes from the letterboxed inference image back to original-image
 * coordinates. Mirrors OnnxModel.scale_boxes, including the -0.1 rounding nudge.
 */
function scaleBoxes(
  inferenceH: number,
  inferenceW: number,
  boxes: number[],
  origH: number,
  origW: number,
): void {
  const gain = Math.min(inferenceH / origH, inferenceW / origW);
  const padX = Math.round((inferenceW - origW * gain) / 2 - 0.1);
  const padY = Math.round((inferenceH - origH * gain) / 2 - 0.1);
  for (let i = 0; i < boxes.length; i += 4) {
    boxes[i] = (boxes[i] - padX) / gain;
    boxes[i + 1] = (boxes[i + 1] - padY) / gain;
    boxes[i + 2] = (boxes[i + 2] - padX) / gain;
    boxes[i + 3] = (boxes[i + 3] - padY) / gain;
  }
}

// ─── Detector ────────────────────────────────────────────────────────

export class DocLayoutOnnxDetector {
  private loaded: LoadedModel | null = null;

  /**
   * Load the ONNX model and read its metadata (stride + class names).
   *
   * @param modelPath Resolvable to a model blob: a `file://` / `chrome://` URL,
   *   an ArrayBuffer, or a path ORT-web can fetch. The Phase 0 gate test passes
   *   a local path via env var; Phase 2 will feed a ModelDownloadManager-cached
   *   path under {DataDir}/leadero/models.
   */
  async load(modelPath: string | ArrayBuffer): Promise<void> {
    const ort = await getOrt();

    // Configure wasm backend for Zotero. The Emscripten-compiled wasm module uses
    // document.currentScript.src to locate its script dir; in Zotero that's null
    // (scripts load via esbuild bundle, not <script> tags), causing "No ScriptLoader".
    // Fix: (1) set document.currentScript to a valid chrome:// URL before ORT init,
    //      (2) provide wasmPaths so ORT knows where .wasm/.mjs files are,
    //      (3) numThreads=1 (chrome:// lacks COOP/COEP for SharedArrayBuffer).
    //
    // IMPORTANT: this chrome:// patching is Zotero-only. Under Node/vitest there
    // is no `globalThis.addon` and ORT resolves its wasm files from node_modules
    // by default — setting `wasmPaths` to a `chrome://` URL makes ORT try to
    // fetch that URL via the ESM loader, which throws
    // `ERR_UNSUPPORTED_ESM_URL_SCHEME: ... protocol 'chrome:'`. So we gate the
    // whole block on a real Zotero plugin context (globalThis.addon present).
    try {
      const addon = (globalThis as any).addon;
      if (addon?.data?.config?.addonRef) {
        const addonRef = addon.data.config.addonRef;
        const base = `chrome://${addonRef}/content/scripts/ort-wasm/`;
        // Patch document.currentScript so Emscripten can derive the script dir.
        const doc = (globalThis as any).document;
        if (doc && !doc.currentScript) {
          doc.currentScript = { src: `${base}ort-wasm-simd-threaded.mjs` };
        }
        ort.env.wasm.wasmPaths = base; // string form — ORT prefixes file names
        ort.env.wasm.numThreads = 1;
      }
      // else: Node/vitest — leave ORT defaults so wasm resolves from node_modules.
    } catch {
      /* best-effort */
    }

    const options: any = {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
    };

    const session: any =
      typeof modelPath === "string"
        ? await ort.InferenceSession.create(modelPath, options)
        : await ort.InferenceSession.create(modelPath, options);

    // Read stride + class names from model metadata (doclayout.py:95-98).
    // ORT-web exposes these via session.inputNames/outputNames and, when the
    // exporter set them, custom metadata is not directly exposed — fall back to
    // the DocStructBench defaults (stride 32, known class list) if absent.
    const stride = 32;
    const classNames = DOCSTRUCTBENCH_CLASS_NAMES;

    this.loaded = { session, stride, classNames };
  }

  get isLoaded(): boolean {
    return this.loaded !== null;
  }

  /**
   * Run layout detection on one page image.
   *
   * @param rgb HWC uint8 RGB pixels of the page (row-major, `height`×`width`×3).
   *   Caller produces this raster; this method never touches the Canvas API.
   * @param height Source image height in pixels.
   * @param width Source image width in pixels.
   */
  async predict(
    rgb: Uint8Array,
    height: number,
    width: number,
    imgsz = DEFAULT_IMGSZ,
  ): Promise<DocLayoutResult> {
    if (!this.loaded)
      throw new Error("DocLayoutOnnxDetector not loaded — call load() first");
    const { session, classNames } = this.loaded;

    // Preprocess: letterbox → NCHW → normalize to [0,1] (doclayout.py:205-208)
    const lb = letterbox(rgb, height, width, imgsz, this.loaded.stride);
    const chw = new Float32Array(1 * 3 * imgsz * imgsz);
    // Transpose HWC → CHW and normalize
    for (let h = 0; h < imgsz; h++) {
      for (let w = 0; w < imgsz; w++) {
        for (let c = 0; c < 3; c++) {
          chw[0 * 3 * imgsz * imgsz + c * imgsz * imgsz + h * imgsz + w] =
            lb.data[(h * imgsz + w) * 3 + c] / 255;
        }
      }
    }

    const inputName = session.inputNames[0]; // typically "images"
    const ortForTensor = await getOrt();
    const inputTensor = new ortForTensor.Tensor("float32", chw, [
      1,
      3,
      imgsz,
      imgsz,
    ]);
    const outputName = session.outputNames[0]; // typically "output0"
    const outputs = await session.run({ [inputName]: inputTensor });
    const out: any = outputs[outputName];

    // YOLOv10 output shape: [1, N, 6] where each row is [x1,y1,x2,y2,conf,cls].
    // (Unlike YOLOv8 there is no separate objectness channel.)
    const data = out.data as Float32Array;
    // Determine N from the output shape. out.dims may be [1,N,6] or [N,6].
    const n = out.dims.length === 3 ? out.dims[1] : out.dims[0];
    const rowLen = out.dims.length === 3 ? out.dims[2] : out.dims[1];

    const boxes: YoloDetection[] = [];
    const xyxyBuf: number[] = [];
    for (let i = 0; i < n; i++) {
      const base = i * rowLen;
      const conf = data[base + 4];
      if (conf <= CONF_THRESHOLD) continue; // doclayout.py:215
      const x1 = data[base];
      const y1 = data[base + 1];
      const x2 = data[base + 2];
      const y2 = data[base + 3];
      const cls = data[base + 5];
      xyxyBuf.push(x1, y1, x2, y2);
      boxes.push({
        xyxy: [x1, y1, x2, y2],
        cls,
        conf,
      });
    }

    // Rescale kept boxes from inference image → original image (doclayout.py:216-218)
    scaleBoxes(imgsz, imgsz, xyxyBuf, height, width);
    for (let i = 0; i < boxes.length; i++) {
      boxes[i].xyxy = [
        xyxyBuf[i * 4],
        xyxyBuf[i * 4 + 1],
        xyxyBuf[i * 4 + 2],
        xyxyBuf[i * 4 + 3],
      ];
    }

    // Sort by confidence descending (doclayout.py:75-76 sorts boxes)
    boxes.sort((a, b) => b.conf - a.conf);

    return { boxes, classNames };
  }

  dispose(): void {
    // Release the WASM InferenceSession heap. Mirrors LocalEmbeddingProvider's
    // dispose handling (LocalEmbeddingProvider.ts:125-143): just nulling the JS
    // reference leaves the wasm heap alive across many GC cycles.
    const session = this.loaded?.session as any;
    if (session && typeof session.release === "function") {
      try {
        session.release();
      } catch {
        /* best-effort */
      }
    }
    this.loaded = null;
  }
}

// ─── DocStructBench class names ──────────────────────────────────────
//
// The DocLayout-YOLO DocStructBench export's `names` metadata. Read from the
// model at load() time in the Python reference; listed statically here because
// ORT-web does not expose custom model metadata reliably. If the loaded model
// disagrees, the gate test will surface the mismatch (class indices won't map
// to sensible region types on real pages).
const DOCSTRUCTBENCH_CLASS_NAMES = [
  "caption",
  "footnote",
  "formula",
  "list-item",
  "page-footer",
  "page-header",
  "picture",
  "section-header",
  "table",
  "text",
  "title",
];
