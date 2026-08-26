/**
 * PdfExcerptDisplay — Renders PDF text extraction results.
 *
 * v1.73（2026-08-26 用户裁决「按原型」）：页文档形态——灰线模拟上下文行 +
 * 高亮摘录（衬线）+ 底部注脚行（标题左 · 页数右），对照原型 kit .pdfx。
 * 灰线为 aria-hidden 装饰（真实数据只有摘录本身，无上下文行文本）。
 */

import React, { useState } from "react";
import { getString } from "../../../utils/locale";
import { truncate } from "../../../../utils/truncate";
import Button from "@/components/ui/button";

const PREVIEW_LENGTH = 500;

interface PdfExcerptDisplayProps {
  result: any;
}

export const PdfExcerptDisplay: React.FC<PdfExcerptDisplayProps> = ({
  result,
}) => {
  const [expanded, setExpanded] = useState(false);

  let text = "";
  let title = "";
  let pageCount = 0;

  if (typeof result === "string") {
    text = result;
  } else if (result) {
    text = result.text || result.content || result.pages || "";
    title = result.title || "";
    pageCount = result.pageCount ?? result.pages?.length ?? 0;
  }

  if (!text) {
    return (
      <div className="tool-result-text">{getString("tool-result-no-text")}</div>
    );
  }

  const rawText = typeof text === "string" ? text : JSON.stringify(text);
  const isTruncatable = rawText.length > PREVIEW_LENGTH;
  const display =
    expanded || !isTruncatable ? rawText : truncate(rawText, PREVIEW_LENGTH);

  return (
    <div className="tool-result-pdfx">
      <div className="tool-result-pdfx-page">
        <i aria-hidden="true" className="tool-result-pdfx-l" style={{ width: "80%" }} />
        <i aria-hidden="true" className="tool-result-pdfx-l" style={{ width: "95%" }} />
        <div className="tool-result-pdfx-hl">{display}</div>
        <i aria-hidden="true" className="tool-result-pdfx-l" style={{ width: "88%" }} />
        {isTruncatable && (
          <Button
            variant="ghost"
            size="xs"
            className="pdf-excerpt-toggle self-start"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? getString("btn-show-less") : getString("btn-show-more")}
          </Button>
        )}
      </div>
      {(title || pageCount > 0) && (
        <div className="tool-result-pdfx-cap">
          {title && <span className="tool-result-pdfx-cap-title">{title}</span>}
          {pageCount > 0 && (
            <span className="tool-result-pdfx-cap-pages">
              {pageCount} {getString("tool-result-pages")}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
