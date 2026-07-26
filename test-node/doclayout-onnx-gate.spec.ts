/* eslint-disable no-undef */
/**
 * DocLayout-YOLO 算子兼容性闸门测试（Phase 0）
 *
 * 这是方案 A「自包含 ORT-web」的存在性闸门（见 docs/split-view-translation-research.md §13.2）。
 * 目的：验证 DocLayout-YOLO DocStructBench ONNX 能否在 onnxruntime-web 的 wasm
 * backend 下成功加载并跑通一次前向——若导出图含未注册算子（如 GridSample/特定 Resize），
 * 这里会直接抛 "not a registered operator"，方案 A 需降级。
 *
 * 用 vitest（Node）运行，刻意脱离 Zotero/SpiderMonkey 环境，只验证 ORT-web 本身的算子覆盖。
 * WASM 单线程性能/Canvas 栅格化等 Zotero 特有问题留给 §13.4 集成测试。
 *
 * ── 运行方式 ──────────────────────────────────────────────────────────
 * 前置：把模型放到本地（71.8MB，来源见研究文档 §12.7）：
 *   test/fixtures/doclayout_yolo_docstructbench_imgsz1024.onnx
 * 或通过环境变量指定路径：
 *   DOCLAYOUT_ONNX_PATH=/path/to/model.onnx npm run test:unit -- doclayout-onnx-gate
 *
 * 模型获取（任选其一，本环境 huggingface.co 被沙箱屏蔽，ModelScope 可用）：
 *   curl -L -o model.onnx "https://www.modelscope.cn/models/AI-ModelScope/DocLayout-YOLO-DocStructBench-onnx/resolve/master/doclayout_yolo_docstructbench_imgsz1024.onnx"
 *   # 或 HF：https://huggingface.co/wybxc/DocLayout-YOLO-DocStructBench-onnx/resolve/main/doclayout_yolo_docstructbench_imgsz1024.onnx
 *
 * 缺失模型时，加载用例会 skip（而非 fail）——因为没有模型无法测算子，这是环境问题不是代码问题。
 */

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// vitest 直接 import TS 源（内置 TS 转译），不走构建产物
import { DocLayoutOnnxDetector } from "../src/core/pdf/layout/DocLayoutOnnxDetector";

const MODEL_PATH_CANDIDATES = [
  process.env.DOCLAYOUT_ONNX_PATH,
  path.join(
    __dirname,
    "..",
    "test",
    "fixtures",
    "doclayout_yolo_docstructbench_imgsz1024.onnx",
  ),
].filter(Boolean) as string[];

function resolveModelPath(): string | null {
  return (
    MODEL_PATH_CANDIDATES.find((p) => {
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    }) ?? null
  );
}

// 模型缺失时整组跳过 —— vitest 4 原生支持 describe.skipIf。
// 缺模型是环境问题，不应表现为失败（CI 会因没下载模型而红）。
const modelPath = resolveModelPath();
const hasModel = modelPath !== null;

describe.skipIf(!hasModel)("DocLayout-YOLO 算子兼容性闸门", () => {
  // 首次加载 72MB 模型 + wasm 编译，每个用例给足时间（vitest 用 it 第三参传超时）
  const LOAD_TIMEOUT = 120000;

  // 用例 1：加载（核心 —— 算子注册验证）
  it(
    "应成功加载 InferenceSession（所有算子被 ORT-web 注册）",
    async () => {
      const detector = new DocLayoutOnnxDetector();
      try {
        await detector.load(modelPath!);
        // 加载成功本身就意味着所有算子已注册 —— ORT 在 create() 阶段会校验整张图
        expect(detector.isLoaded).toBe(true);
      } finally {
        detector.dispose();
      }
    },
    LOAD_TIMEOUT,
  );

  // 用例 2：前向（dummy 零张量，验证执行图无断点）
  it(
    "应跑通一次前向（dummy [1,3,1024,1024] 零张量）",
    async () => {
      const detector = new DocLayoutOnnxDetector();
      try {
        await detector.load(modelPath!);
        // 1024×1024 全零 RGB（黑图）。YOLO 对黑图不会报错，只是检测不到高置信框。
        const black = new Uint8Array(1024 * 1024 * 3); // 全 0
        const result = await detector.predict(black, 1024, 1024);
        expect(result.classNames.length).toBeGreaterThan(0);
        expect(Array.isArray(result.boxes)).toBe(true);
        // 黑图可能 0 框，不强制断言框数；能返回结构即说明前向链路通
      } finally {
        detector.dispose();
      }
    },
    LOAD_TIMEOUT,
  );
});

// 真实页面用例单独成组：无模型 skip，无 PNG fixture 也 skip（不依赖模型）。
describe.skipIf(!hasModel)("DocLayout-YOLO 端到端（需 PNG fixture）", () => {
  const pngPath = path.join(__dirname, "..", "test", "fixtures", "a-page1.png");
  let pngExists: boolean;
  try {
    pngExists = fs.existsSync(pngPath);
  } catch {
    pngExists = false;
  }

  it.skipIf(!pngExists)(
    "对真实 PDF 页图像应检测到文本区域",
    async () => {
      const detector = new DocLayoutOnnxDetector();
      try {
        await detector.load(modelPath!);
        const { rgb, height, width } = decodePngToRgb(fs.readFileSync(pngPath));
        const result = await detector.predict(rgb, height, width);
        // 文本类索引：见 DocLayoutOnnxDetector 的 DOCSTRUCTBENCH_CLASS_NAMES
        // （"text"=9, "section-header"=7, "title"=10, "caption"=0, "list-item"=3）
        const textCls = new Set([0, 3, 7, 9, 10]);
        const textBoxes = result.boxes.filter((b) => textCls.has(b.cls));
        expect(
          textBoxes.length,
          "真实页面至少应检测到1个文本框",
        ).toBeGreaterThan(0);
      } finally {
        detector.dispose();
      }
    },
    120000,
  );
});

/**
 * 最小 PNG→RGB 解码（避免引入 canvas/png 依赖）。
 * 仅支持 8-bit 非隔行 PNG。完整生产栅格化走 Zotero reader iframe（见研究文档 §4）。
 * 这里仅够测试用：用 Node 内置 zlib 解 inflate，处理关键块。
 */
function decodePngToRgb(buf: Buffer): {
  rgb: Uint8Array;
  height: number;
  width: number;
} {
  if (buf[0] !== 0x89 || buf[1] !== 0x50) throw new Error("not a PNG");
  let width = 0,
    height = 0,
    bitDepth = 8,
    colorType = 2;
  const idat: Buffer[] = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    off += 4;
    const type = buf.toString("ascii", off, off + 4);
    off += 4;
    const data = buf.subarray(off, off + len);
    off += len + 4; // +4 CRC
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") break;
  }
  if (colorType !== 2 || bitDepth !== 8) {
    throw new Error(
      `test fixture 仅支持 8-bit RGB PNG (colorType=2)，当前 colorType=${colorType} bitDepth=${bitDepth}`,
    );
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = 3;
  const stride = width * channels + 1; // +1 滤镜字节
  const rgb = new Uint8Array(width * height * channels);
  const prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    const filter = raw[rowStart];
    const row = Buffer.from(raw.subarray(rowStart + 1, rowStart + stride));
    unfilter(filter, row, prev, channels);
    for (let x = 0; x < width * channels; x++)
      rgb[y * width * channels + x] = row[x];
    prev.set(raw.subarray(rowStart, rowStart + stride));
  }
  return { rgb, height, width };
}

function unfilter(
  filter: number,
  row: Buffer,
  prev: Uint8Array,
  channels: number,
): void {
  const bpp = channels;
  switch (filter) {
    case 0:
      break; // None
    case 1: // Sub
      for (let i = bpp; i < row.length; i++)
        row[i] = (row[i] + row[i - bpp]) & 0xff;
      break;
    case 2: // Up
      for (let i = 0; i < row.length; i++)
        row[i] = (row[i] + prev[i + 1]) & 0xff;
      break;
    case 3: // Average
      for (let i = 0; i < row.length; i++) {
        const a = i >= bpp ? row[i - bpp] : 0;
        const b = prev[i + 1];
        row[i] = (row[i] + ((a + b) >> 1)) & 0xff;
      }
      break;
    case 4: // Paeth
      for (let i = 0; i < row.length; i++) {
        const a = i >= bpp ? row[i - bpp] : 0;
        const b = prev[i + 1];
        const c = i >= bpp ? prev[i + 1 - bpp] : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        row[i] = (row[i] + pr) & 0xff;
      }
      break;
  }
}
