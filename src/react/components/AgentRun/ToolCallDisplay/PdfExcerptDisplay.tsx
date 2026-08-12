/**
 * PdfExcerptDisplay — Renders PDF text extraction results.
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
    <div className="tool-result-pdf">
      {title && <div className="tool-result-pdf-title">{title}</div>}
      {pageCount > 0 && (
        <div className="tool-result-pdf-meta">
          {pageCount} {getString("tool-result-pages")}
        </div>
      )}
      <pre className="tool-result-code-output">{display}</pre>
      {isTruncatable && (
        <Button
          variant="ghost"
          size="sm"
          className="pdf-excerpt-toggle"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? getString("btn-show-less") : getString("btn-show-more")}
        </Button>
      )}
    </div>
  );
};
