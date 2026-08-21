/**
 * PDF Image Extraction Atomic Capability
 *
 * Extracts images from PDF using pdf-lib's internal context API.
 * Supports both JPEG (DCTDecode) and PNG-like (FlateDecode) images.
 * Returns images as base64 data URLs ready for vision model consumption.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 * Dependencies: pdf-lib (pure JS), pako (via pdf-lib dependency)
 *
 * How it works:
 * 1. Load PDF with pdf-lib
 * 2. Enumerate all indirect objects via context.enumerateIndirectObjects()
 * 3. Find PDFRawStream objects with Subtype=Image:
 *    - DCTDecode → raw JPEG bytes, direct base64
 *    - FlateDecode → pako.inflate() → raw pixels → encode to PNG
 * 4. Map images to pages via each page's Resources/XObject dictionary
 * 5. Associate images with figure captions (same-page heuristic)
 * 6. Filter out decorative icons (< 50×50 px or < 1KB)
 *
 * Why not pdf.js operator list?
 * pdf.js's image decoding pipeline requires Canvas/OffscreenCanvas internally.
 * In Zotero's SpiderMonkey (fake-worker mode, no Canvas), page.objs.get()
 * always returns null data regardless of isOffscreenCanvasSupported setting.
 * Zotero itself never uses operator list for image extraction — it only
 * renders page regions via page.render() in an iframe with Canvas access.
 */

import { PDFDocument, asPDFName } from "pdf-lib";
import pako from "pako";
import { uint8ArrayToBase64 } from "../../../../utils/encoding";
import {
  extractAllCaptions,
  matchCaptionsToImages,
  cleanCaption,
} from "./figure-caption-extractor";

// ─── Filtering thresholds ────────────────────────────────────────────

const MIN_IMAGE_DIMENSION = 50;
const MIN_IMAGE_SIZE_BYTES = 1024; // 1KB
const MAX_ASPECT_RATIO = 10;
const MAX_DECOMPRESSED_SIZE = 50 * 1024 * 1024; // 50MB — prevent OOM from small compressed payload

// Export for testing
export { isDecorativeImage, encodePng };

// ─── Public types ────────────────────────────────────────────────────

export interface ExtractedImage {
  /** Image as base64 data URL (e.g., data:image/jpeg;base64,...) */
  dataUrl: string;
  /** Image format: "jpeg" or "png" */
  format: string;
  /** Page number where image was found (1-indexed) */
  pageNumber: number;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
  /** Raw size in bytes (compressed) */
  size: number;
  /** Associated figure caption (if found) */
  caption?: string;
  /** Figure label (e.g., "Figure 1") */
  label?: string;
}

export interface ExtractImagesResult {
  success: boolean;
  itemId: number;
  totalImages: number;
  images: ExtractedImage[];
  error?: string;
  /** Diagnostic info populated when extraction yields 0 images */
  diagnostics?: {
    totalObjects: number;
    hasStreamData: number;
    isImageSubtype: number;
    passedFilters: number;
    filterTypes: string[];
    pagesWithResources: number;
    xobjectsFound: number;
    identityMatches: number;
    refMatches: number;
    contextRefMatches: number;
    nestedMatches: number;
    fallbackAssigned: number;
    sampleRefTags: string[];
    sampleXobjRefs: string[];
  };
}

// ─── Internal image data during extraction ───────────────────────────

interface ImageEntry {
  width: number;
  height: number;
  size: number;
  contents: Uint8Array;
  format: "jpeg" | "png";
  colorSpace?: string;
  /** Reference to original PDFRawStream for identity-based page mapping */
  _src: any;
}

// ─── PNG encoding ────────────────────────────────────────────────────

/**
 * Encode raw pixel data as a PNG file.
 *
 * Minimal PNG: signature + IHDR + IDAT + IEND.
 * Uses pako.deflate for IDAT compression.
 */
function encodePng(
  pixels: Uint8Array,
  width: number,
  height: number,
  channels: number,
): Uint8Array {
  // PNG signature
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk (13 bytes data)
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = channels === 4 ? 6 : channels === 3 ? 2 : 0; // color type
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  // Prepare scanlines with filter byte (0 = None)
  const rowBytes = width * channels;
  const rawData = new Uint8Array(height * (1 + rowBytes));
  for (let y = 0; y < height; y++) {
    const offset = y * (1 + rowBytes);
    rawData[offset] = 0; // filter: None
    rawData.set(pixels.subarray(y * rowBytes, (y + 1) * rowBytes), offset + 1);
  }

  const compressed = pako.deflate(rawData);

  // Build PNG
  const chunks: Uint8Array[] = [signature];
  chunks.push(makeChunk("IHDR", ihdr));
  chunks.push(makeChunk("IDAT", compressed));
  chunks.push(makeChunk("IEND", new Uint8Array(0)));

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const len = 4 + 4 + data.length + 4; // length + type + data + crc
  const chunk = new Uint8Array(len);
  const dv = new DataView(chunk.buffer);

  // Length (data only)
  dv.setUint32(0, data.length);

  // Type
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);

  // Data
  chunk.set(data, 8);

  // CRC32 over type + data
  const crc = crc32(chunk.slice(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc);

  return chunk;
}

/** CRC32 lookup table (PNG spec) */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ─── Decorative image filter ─────────────────────────────────────────

function isDecorativeImage(width: number, height: number, size: number): boolean {
  if (width < MIN_IMAGE_DIMENSION && height < MIN_IMAGE_DIMENSION) return true;
  if (size < MIN_IMAGE_SIZE_BYTES) return true;
  if (width > 0 && height > 0) {
    const ratio = width / height;
    if (ratio > MAX_ASPECT_RATIO || ratio < 1 / MAX_ASPECT_RATIO) return true;
  }
  return false;
}

// ─── PDF dict helpers ────────────────────────────────────────────────

/**
 * Normalize Filter entry to an array of filter name strings.
 *
 * PDF Filter can be:
 * - A single PDFName (e.g., /FlateDecode)
 * - A PDFArray of PDFNames (e.g., [/FlateDecode /DCTDecode])
 * - Missing (no filter)
 */
function normalizeFilters(filter: any): string[] {
  if (!filter) return [];
  try {
    // PDFArray — iterate keys
    if (typeof filter.asArray === "function") {
      const arr = filter.asArray();
      const names: string[] = [];
      for (const entry of arr) {
        try { names.push(entry.decodeText()); } catch (e) {
          Zotero.debug('[Leadero] pdf-image-extractor: decode filter entry failed: ' + e);
        }
      }
      return names;
    }
    // Single PDFName
    return [filter.decodeText()];
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\atomic\pdf-image-extractor: " + e);
    return [];
  }
}

/**
 * Resolve ColorSpace from PDF dict to a canonical name.
 *
 * ColorSpace can be a name (DeviceRGB), an array ([/ICCBased stream]),
 * or an indirect reference. For ICCBased, we inspect the ICC profile's
 * N (number of components) to determine actual color space.
 */
function resolveColorSpace(dict: any): string {
  try {
    const cs = dict.lookup(asPDFName("ColorSpace"));
    if (!cs) return "DeviceRGB";

    // Array form: [/ICCBased stream] or [/DeviceN names ...]
    if (typeof cs.asArray === "function") {
      const arr = cs.asArray();
      if (arr.length > 0) {
        try {
          const baseName = arr[0].decodeText();
          if (baseName === "DeviceRGB" || baseName === "CalRGB") return "DeviceRGB";
          if (baseName === "DeviceGray" || baseName === "CalGray") return "DeviceGray";
          if (baseName === "DeviceCMYK") return "DeviceCMYK";
          if (baseName === "ICCBased") {
            // ICCBased: inspect the stream's N field (number of components)
            if (arr.length >= 2) {
              try {
                const iccStream = arr[1];
                const n = iccStream?.lookup?.(asPDFName("N"))?.numberValue;
                if (n === 1) return "DeviceGray";
                if (n === 4) return "DeviceCMYK";
              } catch (e) {
                Zotero.debug('[Leadero] pdf-image-extractor: inspect ICCBased N field failed: ' + e);
              }
            }
            return "DeviceRGB"; // default ICCBased = RGB
          }
          return baseName;
        } catch (e) {
          Zotero.debug('[Leadero] pdf-image-extractor: resolve ColorSpace array failed: ' + e);
        }
      }
      return "DeviceRGB";
    }

    return cs.decodeText();
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\atomic\pdf-image-extractor: " + e);
    return "DeviceRGB";
  }
}

// ─── FlateDecode pixel decoding ──────────────────────────────────────

interface DecodedFlate {
  pixels: Uint8Array;
  channels: number;
}

/**
 * Decode a FlateDecode image stream into raw pixels.
 *
 * FlateDecode streams may have predictor filters. We handle:
 * - Predictor=1: no prediction (raw rows)
 * - Predictor=2: TIFF predictor (horizontal differencing, no filter byte)
 * - Predictor=10-15: PNG predictor (sub / up / average / paeth per row)
 */
function decodeFlatePixels(
  rawCompressed: Uint8Array,
  width: number,
  height: number,
  colorSpace: string,
  bitsPerComponent: number,
  predictor: number = 1,
): DecodedFlate | null {
  try {
    // Guard against OOM from heavily compressed small payloads
    if (width * height * 4 > MAX_DECOMPRESSED_SIZE) return null;

    const decompressed = pako.inflate(rawCompressed);

    const channels = colorSpace === "DeviceGray" ? 1
      : colorSpace === "DeviceCMYK" ? 4
      : 3; // DeviceRGB or default

    // BPC might not be 8 — only handle 8-bit
    if (bitsPerComponent !== 8) return null;

    const rowBytes = width * channels;
    const expectedRawSize = height * rowBytes;
    const expectedPngPredictorSize = height * (1 + rowBytes);

    let pixels: Uint8Array;

    if (decompressed.length === expectedRawSize) {
      // No predictor (Predictor=1) or TIFF predictor (Predictor=2)
      if (predictor === 2) {
        // TIFF predictor: horizontal differencing per row, no filter byte
        pixels = new Uint8Array(decompressed);
        for (let y = 0; y < height; y++) {
          const rowStart = y * rowBytes;
          for (let x = channels; x < rowBytes; x++) {
            pixels[rowStart + x] = (pixels[rowStart + x] + pixels[rowStart + x - channels]) & 0xff;
          }
        }
      } else {
        // Raw pixel data — no predictor
        pixels = decompressed;
      }
    } else if (decompressed.length === expectedPngPredictorSize) {
      // PNG predictor (Predictor=10-15) — each row starts with a filter byte
      pixels = new Uint8Array(expectedRawSize);
      const prevRow = new Uint8Array(rowBytes);

      for (let y = 0; y < height; y++) {
        const srcOffset = y * (1 + rowBytes);
        const filterType = decompressed[srcOffset];
        const dstOffset = y * rowBytes;

        for (let x = 0; x < rowBytes; x++) {
          const raw = decompressed[srcOffset + 1 + x];
          let val: number;

          switch (filterType) {
            case 0: // None
              val = raw;
              break;
            case 1: // Sub
              val = raw + (x >= channels ? pixels[dstOffset + x - channels] : 0);
              break;
            case 2: // Up
              val = raw + (y > 0 ? prevRow[x] : 0);
              break;
            case 3: // Average
              val = raw + Math.floor(
                ((x >= channels ? pixels[dstOffset + x - channels] : 0) +
                 (y > 0 ? prevRow[x] : 0)) / 2,
              );
              break;
            case 4: { // Paeth
              const a = x >= channels ? pixels[dstOffset + x - channels] : 0;
              const b = y > 0 ? prevRow[x] : 0;
              const c = x >= channels && y > 0 ? prevRow[x - channels] : 0;
              val = raw + paethPredictor(a, b, c);
              break;
            }
            default:
              val = raw;
          }

          pixels[dstOffset + x] = val & 0xff;
        }

        // Save current row for next iteration
        prevRow.set(pixels.subarray(dstOffset, dstOffset + rowBytes));
      }
    } else {
      // Unexpected size — try treating as raw anyway
      if (decompressed.length >= expectedRawSize) {
        pixels = decompressed.subarray(0, expectedRawSize);
      } else {
        return null;
      }
    }

    // CMYK → RGB conversion
    if (channels === 4 && colorSpace === "DeviceCMYK") {
      pixels = cmykToRgb(pixels, width, height);
      return { pixels, channels: 3 };
    }

    return { pixels, channels };
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\atomic\pdf-image-extractor: " + e);
    return null;
  }
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function cmykToRgb(cmyk: Uint8Array, width: number, height: number): Uint8Array {
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const c = cmyk[i * 4] / 255;
    const m = cmyk[i * 4 + 1] / 255;
    const y = cmyk[i * 4 + 2] / 255;
    const k = cmyk[i * 4 + 3] / 255;
    rgb[i * 3] = Math.round(255 * (1 - c) * (1 - k));
    rgb[i * 3 + 1] = Math.round(255 * (1 - m) * (1 - k));
    rgb[i * 3 + 2] = Math.round(255 * (1 - y) * (1 - k));
  }
  return rgb;
}

// ─── Main extraction function ────────────────────────────────────────

/**
 * Extract images from a PDF attachment.
 *
 * Supports both JPEG (DCTDecode) and PNG-like (FlateDecode) images.
 * Filters out decorative icons and associates images with figure captions.
 *
 * @param itemId - Zotero item ID containing the PDF attachment
 * @param maxImages - Maximum number of images to extract (default: 20)
 * @returns Extraction result with array of image data URLs
 */
export async function extractImagesFromPdf(
  itemId: number,
  maxImages: number = 20
): Promise<ExtractImagesResult> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    return { success: false, itemId, totalImages: 0, images: [], error: "Item not found" };
  }

  // Find PDF attachment — support both parent item and direct attachment ID
  let attachmentIds: number[];
  if (item.isPDFAttachment?.() && item.getFilePath()) {
    attachmentIds = [itemId];
  } else {
    attachmentIds = item.getAttachments().filter((id: number) => {
      const att = Zotero.Items.get(id);
      return att && att.isPDFAttachment();
    });
  }

  if (attachmentIds.length === 0) {
    return { success: false, itemId, totalImages: 0, images: [], error: "No PDF attachment found" };
  }

  const attachment = Zotero.Items.get(attachmentIds[0]);
  if (!attachment) {
    return { success: false, itemId, totalImages: 0, images: [], error: "PDF attachment inaccessible" };
  }

  const filePath = attachment.getFilePath();
  if (!filePath) {
    return { success: false, itemId, totalImages: 0, images: [], error: "PDF file path not available" };
  }

  try {
    // Read PDF binary
    const { default: fileManager } = await import("../../../files/FileManager");
    const pdfBytes = await fileManager.getBinaryContentsAsync(filePath);

    // Load PDF with pdf-lib
    const pdfDoc = await PDFDocument.load(pdfBytes as any, { ignoreEncryption: true });
    const ctx = pdfDoc.context;

    const { getPrefDynamic } = await import("../../../../utils/prefs");
    const maxImageSizeKB = (getPrefDynamic("vision.maxImageSizeKB") as number) ?? 5120;

    // Step 1: Collect all image XObjects
    const imageMap = new Map<string, ImageEntry>();
    let diagTotalObjects = 0;
    let diagHasDictContents = 0;
    let diagIsImage = 0;
    let diagPassedFilters = 0;
    const diagFilterTypes: string[] = [];

    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      diagTotalObjects++;
      // Duck-type check for PDFRawStream: must have .dict (PDFDict) and
      // .contents (ArrayBuffer/Uint8Array). Cannot use constructor.name
      // because esbuild's ESM wrapper renames classes (PDFRawStream → PDFRawStream2).
      const rawStream = obj as any;
      if (!rawStream.dict || !rawStream.contents) continue;
      if (typeof rawStream.contents !== "object") continue;
      // Exclude PDFContentStream (has .contentsCache property unique to PDFFlateStream subclass)
      if (rawStream.contentsCache) continue;
      diagHasDictContents++;

      const dict = rawStream.dict;

      const subtype = dict.lookup(asPDFName("Subtype"));
      if (!subtype || subtype.decodeText() !== "Image") continue;
      diagIsImage++;

      const width = dict.lookup(asPDFName("Width"))?.numberValue ?? 0;
      const height = dict.lookup(asPDFName("Height"))?.numberValue ?? 0;
      const contents = new Uint8Array(rawStream.contents as ArrayBuffer);

      if (width === 0 || height === 0) continue;

      const filter = dict.lookup(asPDFName("Filter"));
      const filters = normalizeFilters(filter);
      for (const f of filters) {
        if (!diagFilterTypes.includes(f)) diagFilterTypes.push(f);
      }

      // Decorative filter: use estimated raw size for FlateDecode (contents is compressed)
      const channels = (() => {
        const cs = resolveColorSpace(dict);
        return cs === "DeviceGray" ? 1 : cs === "DeviceCMYK" ? 4 : 3;
      })();
      const isFlateOnly = filters.length === 1 && filters[0] === "FlateDecode";
      const estimatedRawSize = isFlateOnly ? width * height * channels : contents.length;
      if (isDecorativeImage(width, height, isFlateOnly ? Math.max(contents.length, estimatedRawSize) : contents.length)) continue;
      if (contents.length / 1024 > maxImageSizeKB) continue;
      diagPassedFilters++;

      // Multi-filter handling: [FlateDecode, DCTDecode] means zlib-compressed JPEG
      const isDCT = filters.includes("DCTDecode");
      const isFlate = filters.includes("FlateDecode");
      const hasBoth = isFlate && isDCT;

      if (hasBoth) {
        // Decompress zlib first, then treat as JPEG
        try {
          const rawJpeg = pako.inflate(contents);
          imageMap.set(ref.toString(), {
            width, height, size: rawJpeg.length, contents: rawJpeg, format: "jpeg",
            _src: rawStream,
          });
        } catch (e) {           Zotero.debug("[Leadero] src\core\tool\builtin\atomic\pdf-image-extractor: " + e);  /* skip if decompression fails */ }
      } else if (isDCT) {
        // JPEG — raw bytes, direct use
        imageMap.set(ref.toString(), {
          width, height, size: contents.length, contents, format: "jpeg",
          _src: rawStream,
        });
      } else if (isFlate) {
        // FlateDecode — decompress + re-encode as PNG
        const colorSpace = resolveColorSpace(dict);
        const bpc = dict.lookup(asPDFName("BitsPerComponent"))?.numberValue || 8;

        // Read Predictor from DecodeParms (1=none, 2=TIFF, 10-15=PNG)
        let predictor = 1;
        try {
          const decodeParms = dict.lookup(asPDFName("DecodeParms"));
          predictor = decodeParms?.lookup?.(asPDFName("Predictor"))?.numberValue || 1;
        } catch (e) {           Zotero.debug("[Leadero] src\core\tool\builtin\atomic\pdf-image-extractor: " + e);  /* default to no predictor */ }

        const decoded = decodeFlatePixels(contents, width, height, colorSpace, bpc, predictor);
        if (!decoded) continue;

        const pngBytes = encodePng(decoded.pixels, width, height, decoded.channels);
        imageMap.set(ref.toString(), {
          width, height, size: pngBytes.length, contents: pngBytes, format: "png",
          colorSpace: decoded.channels === 1 ? "Gray" : decoded.channels === 3 ? "RGB" : "CMYK",
          _src: rawStream,
        });
      }
      // Other filters (JPXDecode, CCITTFaxDecode, LZWDecode) — skip
    }

    if (imageMap.size === 0) {
      return {
        success: true, itemId, totalImages: 0, images: [],
        diagnostics: {
          totalObjects: diagTotalObjects,
          hasStreamData: diagHasDictContents,
          isImageSubtype: diagIsImage,
          passedFilters: diagPassedFilters,
          filterTypes: diagFilterTypes,
          pagesWithResources: 0,
          xobjectsFound: 0,
          identityMatches: 0,
          refMatches: 0,
          contextRefMatches: 0,
          nestedMatches: 0,
          fallbackAssigned: 0,
          sampleRefTags: [],
          sampleXobjRefs: [],
        },
      };
    }

    // Step 2: Map images to pages via XObject dictionary
    const extracted: ExtractedImage[] = [];
    const pageCount = pdfDoc.getPageCount();
    let diagPagesWithResources = 0;
    let diagXobjectsFound = 0;
    let diagIdentityMatches = 0;
    let diagRefMatches = 0;
    let diagContextRefMatches = 0;
    const diagNestedMatches = 0;
    const sampleXobjRefs: string[] = [];
    const sampleRefTags = [...imageMap.keys()].slice(0, 5);

    for (let pageNum = 0; pageNum < pageCount && extracted.length < maxImages; pageNum++) {
      const page = pdfDoc.getPage(pageNum);
      const pageNode = (page as any).node as any;
      // Use inheritance-aware Resources() method (pdf-lib traverses parent page tree).
      // Many PDFs store Resources on parent nodes; direct lookup misses them.
      const resources = typeof pageNode.Resources === "function"
        ? pageNode.Resources()
        : pageNode.lookup(asPDFName("Resources"));
      if (!resources) continue;
      diagPagesWithResources++;

      // Collect ALL XObject refs from page + nested Form XObjects
      // Many PDFs (LaTeX, ACM, IEEE) wrap images in Form XObjects:
      //   Page → XObject dict → Form XObject → nested XObject dict → Image
      const allXobjEntries: Array<{ key: any; rawRef: any }> = [];

      const pageXobjects = resources.lookup(asPDFName("XObject"));
      if (pageXobjects) {
        for (const key of pageXobjects.keys()) {
          const rawRef = (pageXobjects as any).get(key);
          allXobjEntries.push({ key, rawRef });

          // If this XObject is a Form (Subtype=Form), check its nested XObjects
          const resolved = pageXobjects.lookup(key);
          if (resolved && resolved.dict) {
            try {
              const subtype = resolved.dict.lookup(asPDFName("Subtype"));
              if (subtype && subtype.decodeText() === "Form") {
                const formResources = resolved.dict.lookup(asPDFName("Resources"));
                if (formResources) {
                  const formXobjects = formResources.lookup(asPDFName("XObject"));
                  if (formXobjects) {
                    for (const fk of formXobjects.keys()) {
                      const fRawRef = (formXobjects as any).get(fk);
                      allXobjEntries.push({ key: fk, rawRef: fRawRef });
                    }
                  }
                }
              }
            } catch (e) {               Zotero.debug("[Leadero] src\core\tool\builtin\atomic\pdf-image-extractor: " + e);  /* not a Form XObject or no nested resources */ }
          }
        }
      }

      for (const entry of allXobjEntries) {
        if (extracted.length >= maxImages) break;
        diagXobjectsFound++;

        // Try matching the raw PDFRef from the XObject dict directly against imageMap.
        // This is the most reliable strategy because enumerateIndirectObjects()
        // uses the same PDFRef pool — ref.toString() keys match exactly.
        let refTag: string | undefined;

        // Strategy A: Match raw PDFRef string directly
        if (entry.rawRef && typeof entry.rawRef.toString === "function") {
          const refStr = entry.rawRef.toString();
          if (sampleXobjRefs.length < 5) sampleXobjRefs.push(refStr);
          if (imageMap.has(refStr)) {
            refTag = refStr;
            diagRefMatches++;
          }
        }

        // Strategy B: Resolve and match by object identity
        if (!refTag) {
          try {
            const xobj = pageXobjects!.lookup(entry.key);
            if (xobj) {
              for (const [tag, img] of imageMap) {
                if (img._src === xobj) {
                  refTag = tag;
                  diagIdentityMatches++;
                  break;
                }
              }
              // Strategy C: Context getObjectRef
              if (!refTag) {
                const objRef = ctx.getObjectRef(xobj);
                if (objRef) {
                  const refStr = objRef.toString();
                  if (imageMap.has(refStr)) {
                    refTag = refStr;
                    diagContextRefMatches++;
                  }
                }
              }
            }
          } catch (e) {             Zotero.debug("[Leadero] src\core\tool\builtin\atomic\pdf-image-extractor: " + e);  /* lookup failed */ }
        }

        if (!refTag) continue;

        const imgData = imageMap.get(refTag);
        if (!imgData) continue;

        const base64 = uint8ArrayToBase64(imgData.contents);
        const mimeType = imgData.format === "png" ? "image/png" : "image/jpeg";

        extracted.push({
          dataUrl: `data:${mimeType};base64,${base64}`,
          format: imgData.format,
          pageNumber: pageNum + 1,
          width: imgData.width,
          height: imgData.height,
          size: imgData.size,
        });

        // Remove from map to avoid duplicates
        imageMap.delete(refTag);
      }
    }

    // Fallback: if XObject matching produced 0 results but images were found,
    // assign them to pages proportionally. Page numbers are approximate but
    // images are still returned for vision model consumption.
    if (extracted.length === 0 && imageMap.size > 0) {
      const remaining = [...imageMap.entries()].slice(0, maxImages);
      const imagesPerPage = Math.max(1, Math.ceil(remaining.length / pageCount));
      for (let i = 0; i < remaining.length; i++) {
        const [refTag, imgData] = remaining[i];
        const assignedPage = Math.min(pageCount, Math.floor(i / imagesPerPage) + 1);
        const base64 = uint8ArrayToBase64(imgData.contents);
        const mimeType = imgData.format === "png" ? "image/png" : "image/jpeg";
        extracted.push({
          dataUrl: `data:${mimeType};base64,${base64}`,
          format: imgData.format,
          pageNumber: assignedPage,
          width: imgData.width,
          height: imgData.height,
          size: imgData.size,
        });
        imageMap.delete(refTag);
      }
    }

    // Caption association is handled externally by associateCaptions()
    // using text content from the pipeline's pdf.js layer.

    const result: ExtractImagesResult = {
      success: true,
      itemId,
      totalImages: extracted.length,
      images: extracted,
    };

    // Include diagnostics when no images were extracted via XObject matching
    if (extracted.length === 0) {
      result.diagnostics = {
        totalObjects: diagTotalObjects,
        hasStreamData: diagHasDictContents,
        isImageSubtype: diagIsImage,
        passedFilters: diagPassedFilters,
        filterTypes: diagFilterTypes,
        pagesWithResources: diagPagesWithResources,
        xobjectsFound: diagXobjectsFound,
        identityMatches: diagIdentityMatches,
        refMatches: diagRefMatches,
        contextRefMatches: diagContextRefMatches,
        nestedMatches: diagNestedMatches,
        fallbackAssigned: 0,
        sampleRefTags,
        sampleXobjRefs,
      };
    }

    return result;
  } catch (e: any) {
    return {
      success: false,
      itemId,
      totalImages: 0,
      images: [],
      error: `PDF parse error: ${e.message}`,
    };
  }
}

/**
 * Associate figure captions with already-extracted images.
 *
 * Called separately after extraction so the pipeline can use its own
 * text content (from pdf.js) rather than requiring a second text extraction.
 *
 * @param images - Already extracted images (pageNumber field required)
 * @param pageTexts - Page text content for caption detection
 */
export function associateCaptions(
  images: ExtractedImage[],
  pageTexts: string[],
): void {
  if (images.length === 0 || pageTexts.length === 0) return;

  const captions = extractAllCaptions(pageTexts);
  const imagePageNumbers = images.map((img) => img.pageNumber);
  const matched = matchCaptionsToImages(captions, imagePageNumbers);

  for (let i = 0; i < images.length; i++) {
    const cap = matched[i];
    if (cap) {
      images[i].caption = cleanCaption(cap.caption);
      images[i].label = cap.label;
    }
  }
}

/**
 * Check if an item has a PDF attachment accessible for image extraction.
 */
export async function canExtractImages(itemId: number): Promise<boolean> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return false;

    return item.getAttachments().some((id: number) => {
      const att = Zotero.Items.get(id);
      return att && att.isPDFAttachment() && att.getFilePath();
    });
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\atomic\pdf-image-extractor: " + e);
    return false;
  }
}
