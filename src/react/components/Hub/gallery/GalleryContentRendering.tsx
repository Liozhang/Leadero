/**
 * GalleryContentRendering — 组件画廊 §10「内容渲染 · 工具输出 · Markdown 富块」
 * （dev-only）。
 *
 * 对应原型 kit 第十节（2026-08-25 内容渲染批）：diff / codebox / dgm / pdfx /
 * imggrid / atch / dropzone / globe 八件原子形态。全部直接挂真实组件 +
 * mock props（零漂移终审原则：能复用真件的一律复用，绝不做等形仿制）。
 *
 * 本文件全部为展示形态，不发任何 RPC；文案按画廊惯例硬编码英文。
 * MermaidBlock（.dgm 形态）不在本节挂载：mermaid 运行时按需注入（chrome://
 * standalone），画廊静态陈列无法承载其异步渲染，形态锚点以原型 dgm 为准。
 *
 * @module react/components/Hub/gallery/GalleryContentRendering
 */

import * as React from "react";
import { DiffDisplay } from "../../AgentRun/ToolCallDisplay/DiffDisplay";
import { CodeResultDisplay } from "../../AgentRun/ToolCallDisplay/CodeResultDisplay";
import { PdfExcerptDisplay } from "../../AgentRun/ToolCallDisplay/PdfExcerptDisplay";
import { PaperImagesDisplay } from "../../AgentRun/ToolCallDisplay/PaperImagesDisplay";
import { ImageResultDisplay } from "../../AgentRun/ToolCallDisplay/ImageResultDisplay";
import { CodeBlock } from "../../Markdown/CodeBlock";
import { AttachmentPreview } from "../../Input/AttachmentPreview";
import { DragDropOverlay } from "../../Input/DragDropOverlay";
import { GlobeSpinner } from "@/components/ui/GlobeSpinner";

/* 原型 kit imgcard 同款内联 SVG 缩略图（无 RPC、无外部资源） */
const THUMB_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect x='3' y='8' width='12' height='9' fill='%23c9c4bd'/%3E%3Cpath d='M3 17l5-6 4 5 3-4 6 7z' fill='%23908a82'/%3E%3Ccircle cx='17' cy='7' r='2.5' fill='%23b5343a'/%3E%3C/svg%3E";

/* ImageResultDisplay 走裸 SVG 标记分支（svgContent 须以 <svg 开头） */
const THUMB_SVG_RAW =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="3" y="8" width="12" height="9" fill="#c9c4bd"/><path d="M3 17l5-6 4 5 3-4 6 7z" fill="#908a82"/><circle cx="17" cy="7" r="2.5" fill="#b5343a"/></svg>';

/* ── Diff（replace / update 双变体，原型 .diff）── */

export function DiffReplaceDemo(): React.ReactElement {
  return (
    <div className="w-[420px]">
      <DiffDisplay
        toolName="replace-in-note"
        args={{ search: "Transformer architecture", replace: "attention mechanism" }}
        result={{ success: true }}
      />
    </div>
  );
}

export function DiffUpdateDemo(): React.ReactElement {
  return (
    <div className="w-[420px]">
      <DiffDisplay
        toolName="replace-note-content"
        args={{}}
        preState="We propose a new sequence modeling method..."
        result={{
          body: "We propose an attention-based sequence modeling method that captures long-range dependencies without recurrence or convolution...",
        }}
      />
    </div>
  );
}

/* ── 代码块（语言标签 + 复制 + 20 行折叠，原型 .codebox）── */

export function CodeBlockDemo(): React.ReactElement {
  return (
    <div className="w-[420px]">
      <CodeBlock language="python">{[
        "def retrieve(query, k=8):",
        "    \"\"\"Dense retrieval over the paper index.\"\"\"",
        "    q_emb = encoder.encode([query])[0]",
        "    scores = index.search(q_emb, k=k)",
        "    return [hits[i] for i in scores.top]",
      ].join("\n")}</CodeBlock>
    </div>
  );
}

export function CodeResultDemo(): React.ReactElement {
  return (
    <div className="w-[420px]">
      <CodeResultDisplay
        result={{
          success: true,
          stdout: "top-1  score=0.92  Scaling Laws for Retrieval\ntop-2  score=0.87  Attention Is All You Need",
        }}
      />
    </div>
  );
}

/* ── PDF 节选（文档线 + 截断展开，原型 .pdfx）── */

export function PdfExcerptDemo(): React.ReactElement {
  return (
    <div className="w-[300px]">
      <PdfExcerptDisplay
        result={{
          title: "Scaling Laws for Retrieval",
          pageCount: 4,
          text: "Retrieval quality enters a logarithmic plateau after 64 chunks; the marginal gain of adding further chunks falls below improving ranking quality. We therefore fix chunk count at 64 and tune the cross-encoder reranker instead...",
        }}
      />
    </div>
  );
}

/* ── 论文图网格（缩略图 + 页码/标题，原型 .imggrid·.imgcard）── */

export function PaperImagesDemo(): React.ReactElement {
  return (
    <div className="w-[420px]">
      <PaperImagesDisplay
        result={{
          success: true,
          totalImages: 3,
          images: [
            { dataUrl: THUMB_SVG, format: "svg", pageNumber: 6, caption: "Fig. 2 Attention map", label: "Fig. 2" },
            { dataUrl: THUMB_SVG, format: "svg", pageNumber: 8, caption: "Fig. 3 Loss curves", label: "Fig. 3" },
            { dataUrl: THUMB_SVG, format: "svg", pageNumber: 11, caption: "Fig. 5 Ablation grid", label: "Fig. 5" },
          ],
        }}
      />
    </div>
  );
}

export function ImageResultDemo(): React.ReactElement {
  return (
    <div className="w-[300px]">
      <ImageResultDisplay
        result={{
          svgContent: THUMB_SVG_RAW,
          prompt: "concept graph, monochrome, swiss style",
        }}
      />
    </div>
  );
}

/* ── 输入域附件（图缩略 / Zotero 条目 / 文件 chip，原型 .atch·.atchs）── */

export function AttachmentChipsDemo(): React.ReactElement {
  return (
    <div className="w-[420px]">
      <AttachmentPreview
        images={[{ dataUrl: THUMB_SVG, name: "fig-attention.png" }]}
        zoteroItems={[
          {
            id: 1,
            title: "Attention Is All You Need",
            creators: "Vaswani et al.",
            year: "2017",
            itemType: "journalArticle",
          },
        ]}
        files={[{ name: "experiment-data.xlsx", size: 48213, type: "other" }]}
      />
    </div>
  );
}

/* ── 拖放悬浮层（静态可见陈列，原型 .dropzone）── */

export function DragDropDemo(): React.ReactElement {
  return (
    <div className="relative w-[420px] h-[96px]">
      <DragDropOverlay visible dragType="pdf" itemCount={2} />
    </div>
  );
}

/* ── 加载指示（地球 spinner，原型 .globe；OrbitRings 已在 Feedback 节）── */

export function GlobeDemo(): React.ReactElement {
  return (
    <div className="flex items-center gap-[var(--space-3)] py-[var(--space-2)]">
      <GlobeSpinner size={22} />
      <span className="[font:var(--ui-font-meta)] text-muted-foreground">
        searching 3 engines...
      </span>
    </div>
  );
}
