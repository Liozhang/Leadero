/**
 * CollapsibleBlock — wraps children and auto-collapses when rendered height
 * exceeds COLLAPSE_HEIGHT. Shows a gradient fade + "Expand full text" toggle.
 * One-time measurement on mount.
 *
 * Extracted from MarkdownRenderer.tsx.
 */

import React, { useRef, useState, useEffect } from "react";
import { ChevronDownIcon } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { getString } from "../../../utils/locale";
import Button from "@/components/ui/button";

const COLLAPSE_HEIGHT = 400;

export function CollapsibleBlock({
  children,
  streaming,
}: {
  children: React.ReactNode;
  streaming?: boolean;
}) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [needsCollapse, setNeedsCollapse] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    // Skip height measurement during streaming to avoid layout thrashing
    if (streaming) return;
    const el = innerRef.current;
    if (el && el.scrollHeight > COLLAPSE_HEIGHT) {
      setNeedsCollapse(true);
    }
  }, [children, streaming]);

  if (!needsCollapse) return <>{children}</>;

  return (
    <div
      className={`leadero-collapsible-wrapper${expanded ? " expanded" : ""}`}
    >
      <div
        ref={innerRef}
        className="leadero-collapsible-content relative"
        style={expanded ? undefined : { maxHeight: COLLAPSE_HEIGHT }}
      >
        {children}
      </div>
      {!expanded && (
        <Button
          variant="ghost"
          size="sm"
          className="leadero-collapsible-toggle"
          onClick={() => setExpanded(true)}
        >
          <ChevronDownIcon size={ICON.xs} />
          {getString("markdown-expand-full")}
        </Button>
      )}
    </div>
  );
}
