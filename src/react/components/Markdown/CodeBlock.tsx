/**
 * CodeBlock — Enhanced code block for MarkdownRenderer.
 * Features: language label, copy button, collapsible for long blocks.
 */

import React, { useState, useMemo, useCallback } from "react";
import { CopyIcon, CheckIcon, ChevronDownIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import { copyText } from "../../utils/clipboard";
import { getStore } from "../../store";
import { addToastAtom } from "../../atoms/chat";
import Button from "@/components/ui/button";

interface CodeBlockProps {
  children: string;
  className?: string;
  language?: string;
}

const COLLAPSE_THRESHOLD = 20;

export const CodeBlock: React.FC<CodeBlockProps> = ({
  children,
  className,
  language,
}) => {
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const lang = useMemo(() => {
    if (!className) return language || "";
    const match = className.match(/language-(\w+)/);
    return match ? match[1] : language || "";
  }, [className, language]);

  const lines = useMemo(() => children.split("\n"), [children]);
  const isLong = lines.length > COLLAPSE_THRESHOLD;

  const visibleCode = useMemo(() => {
    if (!isLong || !collapsed) return children;
    return lines.slice(0, COLLAPSE_THRESHOLD).join("\n");
  }, [children, lines, isLong, collapsed]);

  const handleCopy = useCallback(() => {
    void copyText(children).then((ok) => {
      if (!ok) {
        getStore().set(addToastAtom, {
          message: getString("copy-failed"),
          severity: "error",
        });
        return;
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [children]);

  return (
    <div className="relative my-[var(--space-4)]">
      {/* Header always renders so the copy button is available even for
          unlabeled short blocks (models frequently emit bare fences). */}
      <div className="flex justify-between items-center py-[var(--space-1)] px-[var(--space-3)] bg-[var(--fill-quinary)] border-none rounded-t-[var(--radius-md)]">
        <span className="font-[var(--font-mono)] text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)] uppercase tracking-[var(--tracking-wider)]">
          {lang || getString("ux3-input-codeblock-code")}
        </span>
        <div className="flex gap-[var(--space-1)]">
          {isLong && (
            <Button
              variant="ghost"
              size="sm"
              className="flex items-center gap-[var(--space-0-75)] py-[var(--space-0-5)] px-[var(--space-1-5)] border-none rounded-sm bg-transparent text-[color:var(--fill-tertiary)] text-[length:var(--text-2xs)] cursor-pointer leading-[var(--leading-tight)] transition-colors hover:text-[color:var(--fill-primary)]"
              onClick={() => setCollapsed(!collapsed)}
            >
              <ChevronDownIcon
                size={ICON.xs}
                className={`chevron-toggle${collapsed ? "" : " expanded"}`}
              />
              {collapsed
                ? getString("codeblock-show-all", { count: lines.length })
                : getString("codeblock-collapse")}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="flex items-center gap-[var(--space-0-75)] py-[var(--space-0-5)] px-[var(--space-1-5)] border-none rounded-sm bg-transparent text-[color:var(--fill-tertiary)] text-[length:var(--text-2xs)] cursor-pointer leading-[var(--leading-tight)] transition-colors hover:text-[color:var(--fill-primary)]"
            onClick={handleCopy}
          >
            {copied ? (
              <CheckIcon size={ICON.xs} />
            ) : (
              <CopyIcon size={ICON.xs} />
            )}
            {copied ? getString("common-copied") : getString("btn-copy")}
          </Button>
        </div>
      </div>
      <pre className="m-0 p-[var(--space-4)] overflow-x-auto max-w-full text-[length:var(--text-xs)] leading-[var(--leading-code)] font-[family-name:var(--font-mono)] bg-[var(--fill-senary)] border-none rounded-b-[var(--radius-md)] relative [&_code]:bg-none [&_code]:border-none [&_code]:p-0 [&_code]:text-[length:inherit]">
        <code>{visibleCode}</code>
        {collapsed && isLong && (
          <span className="block h-[2em] -mt-[2em] relative bg-[var(--fill-senary)] opacity-70 pointer-events-none" />
        )}
      </pre>
    </div>
  );
};
