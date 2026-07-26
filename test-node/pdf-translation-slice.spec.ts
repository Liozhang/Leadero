/* eslint-disable no-undef */
/**
 * PDF 布局保留翻译 — 端到端切片测试（Phase 1）
 *
 * 验证 A→B→C 全链路：对 a.pdf 第1页，跑通「解析→layout 检测→段落组装→翻译→排版→输出」，
 * 产出一个可解析的译文 PDF。研究文档 §13.4 的集成测试在真实 Zotero 里跑；
 * 本测试在 Node(vitest)里跑，用注入的 stub 替代 AI 翻译和 PDF 栅格化，聚焦验证
 * pipeline 逻辑正确性（段落组装、坐标对齐、PDF 输出有效），不验证翻译质量。
 *
 * 注入策略：
 *   - rasterizePage：用 PyMuPDF（fitz）把 PDF 页栅格化成 RGB（绕过 Zotero 无 Canvas 限制）
 *   - translate：stub，做简单的 en→zh 映射或原样返回，保留 {vn} 占位符
 *
 * 前置：需 ONNX 模型（见 doclayout-onnx-gate.spec.ts 的下载说明）+ fixtures/a.pdf。
 * 缺失时 skip。
 */

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { PDFDocument } from "pdf-lib";

import { formulaPreservingPrompt } from "../src/core/pdf/translation/translatePdfLayout";
import type { ParagraphTranslator } from "../src/core/pdf/translation/translatePdfLayout";
import { buildLayoutArray } from "../src/core/pdf/translation/LayoutArrayBuilder";
import { assembleParagraphs } from "../src/core/pdf/translation/ParagraphAssembler";
import { translateParagraphs } from "../src/core/pdf/translation/translateParagraphs";
import { renderLayoutPreserving } from "../src/core/pdf/translation/LayoutPreservingRenderer";
import { DocLayoutOnnxDetector } from "../src/core/pdf/layout/DocLayoutOnnxDetector";
import type { RawTextItem } from "../src/core/pdf/PdfIR";
import type { LineSegment } from "../src/core/pdf/PdfStructAnalyzer";

const MODEL_PATH = path.join(
  __dirname,
  "..",
  "test",
  "fixtures",
  "doclayout_yolo_docstructbench_imgsz1024.onnx",
);
const FIXTURE_PDF = path.join(__dirname, "..", "test", "fixtures", "a.pdf");

function hasModel(): boolean {
  try {
    return fs.existsSync(MODEL_PATH);
  } catch {
    return false;
  }
}
function hasFixture(): boolean {
  try {
    return fs.existsSync(FIXTURE_PDF);
  } catch {
    return false;
  }
}

/**
 * PyMuPDF 复合提取器：一次 python 调用同时产出 (a) 栅格化 RGB 像素，(b) 文本块
 * 转 RawTextItem[]，(c) 矢量线条 LineSegment[]。用 base64 传像素避免管道问题。
 *
 * 为什么不用 pdf.js：pdf.js 在 Node 需 legacy build 且依赖 DOMMatrix，主 build 在
 * Node 报错（见 PdfJsEngine.ts:48）。生产代码在 Zotero 里用 pdf.js；本 Node 切片
 * 用 PyMuPDF 提取等价数据，验证 A→B→C 算法逻辑正确性，pdf.js 集成留给 §13.4。
 */
function extractViaPyMuPDF(
  pageNum: number,
  targetWidth: number,
): {
  rgb: Uint8Array;
  imgW: number;
  imgH: number;
  pageW: number;
  pageH: number;
  items: RawTextItem[];
  lines: LineSegment[];
} {
  const script = `
import fitz, base64, json
doc = fitz.open(${JSON.stringify(FIXTURE_PDF)})
page = doc[${pageNum} - 1]
pw, ph = page.rect.width, page.rect.height
zoom = ${targetWidth} / pw
pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
items = []
d = page.get_text("dict")
for blk in d.get("blocks", []):
    if blk.get("type") != 0: continue  # 只取文本块
    for ln in blk.get("lines", []):
        for sp in ln.get("spans", []):
            t = sp.get("text","")
            if not t.strip(): continue
            bbox = sp["bbox"]  # x0,y0,x1,y1, PDF 坐标 y-down(fitz)
            size = sp.get("size", 12)
            font = sp.get("font","")
            # fitz bbox y-down；RawTextItem 用 PDF y-up transform[5]=baseline
            items.append({
                "str": t, "dir":"ltr",
                "transform":[size,0,0,size,bbox[0], ph-bbox[3]],
                "width": bbox[2]-bbox[0], "height": bbox[3]-bbox[1],
                "fontName": font, "hasEOL": False,
            })
# 矢量线条
lines = []
for drw in page.get_drawings():
    for item in drw.get("items", []):
        if item[0] == "l":  # line
            p1, p2 = item[1], item[2]
            dx, dy = abs(p2.x-p1.x), abs(p2.y-p1.y)
            lines.append({"x1":p1.x,"y1":ph-p1.y,"x2":p2.x,"y2":ph-p2.y,
                          "isHorizontal": dy<1.0 and dx>5.0,
                          "isVertical": dx<1.0 and dy>5.0})
print(json.dumps({
    "imgW": pix.width, "imgH": pix.height, "pageW": pw, "pageH": ph,
    "rgb": base64.b64encode(pix.samples).decode("ascii"),
    "items": items[:200], "lines": lines[:100],
}))
doc.close()
`;
  const out = execFileSync("python", ["-c", script], {
    maxBuffer: 200 * 1024 * 1024,
  });
  const r = JSON.parse(out.toString());
  return {
    rgb: new Uint8Array(Buffer.from(r.rgb, "base64")),
    imgW: r.imgW,
    imgH: r.imgH,
    pageW: r.pageW,
    pageH: r.pageH,
    items: r.items as RawTextItem[],
    lines: r.lines as LineSegment[],
  };
}

/**
 * Stub 翻译器：把英文文本替换为真实中文（常见词映射 + 兜底中文化），保留 {vn} 占位符。
 * 用真中文而非伪标记，是为了验证 CJK 字形能被 Noto Sans SC 正确渲染——这是 Phase 2
 * 字体嵌入的核心验证点。不调真实 AI，翻译质量由真实模型在集成测试验证。
 */
const ZH_MAP: Record<string, string> = {
  the: "该",
  a: "一个",
  an: "一个",
  of: "的",
  and: "与",
  in: "在",
  to: "至",
  is: "是",
  are: "是",
  for: "用于",
  with: "带有",
  on: "关于",
  by: "通过",
  this: "本文",
  we: "我们",
  our: "我们的",
  that: "该",
  model: "模型",
  data: "数据",
  result: "结果",
  method: "方法",
  algorithm: "算法",
  figure: "图",
  table: "表",
  section: "节",
  abstract: "摘要",
  introduction: "引言",
  conclusion: "结论",
  references: "参考文献",
};
const stubTranslator: ParagraphTranslator = async (
  text: string,
): Promise<string> => {
  // 保留 {vn} 占位符原样（formulaPreservingPrompt 已强调，这里 stub 也遵守）
  const placeholders: string[] = [];
  const protected_ = text.replace(/\{\s*v[\d\s]+\}/gi, (m) => {
    placeholders.push(m);
    return `\x00${placeholders.length - 1}\x00`;
  });
  // 逐词映射，未命中的词用「词」包裹表示是中文段
  const zh = protected_
    .split(/(\s+)/)
    .map((tok) => {
      if (/^\s+$/.test(tok)) return tok;
      const lower = tok.toLowerCase().replace(/[^a-z]/g, "");
      return ZH_MAP[lower] ?? `「${tok}」`;
    })
    .join("");
  // eslint-disable-next-line no-control-regex -- \x00 delimiters are intentional placeholder markers
  return zh.replace(/\x00(\d+)\x00/g, (_, i) => placeholders[Number(i)]);
};

/** 加载 Noto Sans SC 字体（Phase 2 CJK 渲染验证）。缺失时返回 undefined。 */
function loadCjkFont(): ArrayBuffer | Uint8Array | undefined {
  const p = path.join(__dirname, "..", "test", "fixtures", "NotoSansSC.ttf");
  try {
    if (!fs.existsSync(p)) return undefined;
    return fs.readFileSync(p);
  } catch {
    return undefined;
  }
}

describe.skipIf(!hasModel() || !hasFixture())(
  "PDF 布局保留翻译 — 端到端切片",
  () => {
    // 模型加载 + 栅格化 + 推理 + 渲染，每用例给足时间（vitest 用 it 第三参传 timeout）

    it("应跑通 A→B→C 并产出有效的译文 PDF", async () => {
      // 用 PyMuPDF 提取文本+栅格化+线条（绕过 pdf.js 的 Node DOM 依赖）
      const extracted = extractViaPyMuPDF(1, Math.round(612)); // ~US Letter 宽

      // ── layout 检测（DocLayout-YOLO）──
      const detector = new DocLayoutOnnxDetector();
      await detector.load(MODEL_PATH);
      const detection = await detector.predict(
        extracted.rgb,
        extracted.imgH,
        extracted.imgW,
      );
      detector.dispose();

      const layout = buildLayoutArray(
        detection,
        extracted.imgW,
        extracted.imgH,
        extracted.pageW,
        extracted.pageH,
      );

      // ── A: 组装段落 ──
      const assembly = assembleParagraphs(
        extracted.items,
        layout,
        extracted.pageW,
        extracted.lines,
      );
      expect(assembly.paragraphs.length, "应组装出段落").toBeGreaterThan(0);

      // ── B: 翻译（stub）──
      const { results: translated, status } = await translateParagraphs(
        assembly.texts,
        stubTranslator,
        "zh-CN",
      );
      expect(status.filter((s) => s.failed).length, "stub 翻译不应失败").toBe(
        0,
      );

      // ── C: 排版渲染（带 CJK 字体）──
      const cjkFont = loadCjkFont();
      const render = await renderLayoutPreserving(assembly, translated, {
        targetLanguage: "zh-CN",
        pageWidth: extracted.pageW,
        pageHeight: extracted.pageH,
        cjkFontBytes: cjkFont,
      });

      // 输出是有效 PDF
      expect(render.bytes.byteLength, "译文 PDF 应非空").toBeGreaterThan(1000);
      const reloaded = await PDFDocument.load(render.bytes as any, {
        ignoreEncryption: true,
      });
      expect(reloaded.getPageCount(), "切片应产出 1 页").toBe(1);
      // CJK 字体嵌入后，PDF 应包含嵌入字体对象（非 Standard Helvetica）
      const hasEmbeddedFont = reloaded.context
        .enumerateIndirectObjects()
        .some(([, obj]) => {
          const s = obj.toString();
          return (
            s.includes("FontFile") ||
            s.includes("NotoSans") ||
            s.includes("CIDFont")
          );
        });
      if (cjkFont) {
        expect(hasEmbeddedFont, "应嵌入 CJK 字体").toBe(true);
      }
      expect(render.stats.paragraphsRendered, "应渲染了段落").toBeGreaterThan(
        0,
      );

      // 诊断（切片质量本就粗粝，打日志便于人工审视）
      // eslint-disable-next-line no-console
      console.log(
        "[slice stats]",
        JSON.stringify({
          paragraphs: assembly.paragraphs.length,
          formulas: assembly.formulas.length,
          formulasDropped: render.stats.formulasDropped,
          rendered: render.stats.paragraphsRendered,
          overflowed: render.stats.overflowed,
          cjkFontEmbedded: !!cjkFont,
        }),
      );

      // 存盘：把译文 PDF 写到 fixtures，方便人工打开审视版面保留效果。
      // 文字是 stub 伪中文（"the"→"该"、未命中词「xxx」），但段落坐标/字号/版面
      // 重建是真实的——对照原文 a.pdf 能看出译文落在了原文段落的位置上。
      const outPath = path.join(
        __dirname,
        "..",
        "test",
        "fixtures",
        "translated-output.pdf",
      );
      try {
        fs.writeFileSync(outPath, render.bytes);
        // eslint-disable-next-line no-console
        console.log("[slice output] 译文 PDF 已存盘: " + outPath);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.log("[slice output] 存盘失败: " + e);
      }
    }, 180000);

    it("formulaPreservingPrompt 应包含明确的 {vn} 保留指令", () => {
      const prompt = formulaPreservingPrompt("Simplified Chinese", "English");
      expect(prompt).toMatch(/\{v0\}/);
      expect(prompt.toLowerCase()).toContain("preserve");
      expect(prompt.toLowerCase()).toContain("only the translated text");
    });

    it("stub 翻译器应保留 {vn} 占位符并产出中文", async () => {
      const out = await stubTranslator("The value {v0} is given by {v1}");
      expect(out).toContain("{v0}");
      expect(out).toContain("{v1}");
      expect(out).toContain("该"); // "the" → "该"
      expect(out).toContain("「value」"); // 未命中词被中文括号包裹
    });
  },
);

// 单独测 stub 翻译器逻辑（不依赖模型，始终运行）
describe("stub translator 占位符保留", () => {
  it("保留多个 {vn} 且产出中文", async () => {
    const out = await stubTranslator("a {v0} b {v1} c");
    expect(out).toContain("{v0}");
    expect(out).toContain("{v1}");
    // "a" → "一个"，未命中的 b/c 被中文括号包裹
    expect(out).toContain("一个");
    expect(out).toContain("「b」");
  });
});
