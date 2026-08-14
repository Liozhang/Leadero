/**
 * MarkdownRenderer — React-based markdown rendering using react-markdown + plugins.
 * Replaces dangerouslySetInnerHTML + server-side marked pipeline.
 *
 * Features:
 * - GFM tables, task lists, strikethrough
 * - Math (KaTeX) via remark-math + rehype-katex
 * - Raw HTML passthrough (for card blocks) via rehype-raw
 * - XUL-safe component overrides (strong/em/del → span + CSS classes)
 * - Citation preprocessing: [[itemId:123]] and (Author, Year) patterns
 * - Structured card blocks (```card) → inline card rendering
 *
 * This module is the main entry point. Implementation details are split into:
 *   - preprocess/citations.ts        — citation pattern → <span> rewriting
 *   - preprocess/partialContent.ts   — streaming-safe partial markdown fixing
 *   - cards/index.tsx                — structured card renderers (paper/progress/code/error)
 *   - blocks/MermaidBlock.tsx        — mermaid diagram rendering (iframe + legacy)
 *   - blocks/SvgBlock.tsx            — raw SVG block rendering (iframe + legacy)
 *   - blocks/CollapsibleBlock.tsx    — auto-collapse long content
 *   - components.tsx                 — react-markdown component overrides + helpers
 */

import React, { useMemo, useRef, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { sanitizeSchema } from "./sanitizeSchema";
import {
  runningInIframe,
  sendToBackend,
  bridgeRequest,
} from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { loadKatexStyles, hasMathContent } from "../../utils/loadKatexStyles";
import { usePref } from "../../hooks/usePref";

import { preprocessCitations } from "./preprocess/citations";
import { preprocessVerificationTags } from "./preprocess/verificationTags";
import { processPartialContent } from "./preprocess/partialContent";
import { getComponents } from "./components";
import { CollapsibleBlock } from "./blocks/CollapsibleBlock";

// Re-export public components so existing imports from this path keep working.
export { MermaidBlock } from "./blocks/MermaidBlock";
export { SvgBlock } from "./blocks/SvgBlock";

/* ==================== Markdown Theme (GitHub fixed) ==================== */

const GITHUB_CSS = "chrome://leadero/content/css/themes/github.css";

let githubCssLoaded = false;

function useMarkdownTheme(): string {
  useEffect(() => {
    if (githubCssLoaded) return;
    // In iframe mode, github.css is already bundled and injected via index.tsx
    if (runningInIframe()) {
      githubCssLoaded = true;
      return;
    }
    // Legacy XUL mode: load via chrome:// <link>
    const doc = document;
    const head = doc.head;
    if (!head) return;
    const link = doc.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("type", "text/css");
    link.setAttribute("href", GITHUB_CSS);
    link.setAttribute("data-markdown-theme", "github");
    head.appendChild(link);
    githubCssLoaded = true;
  }, []);
  return "markdown-body";
}

/* ==================== CSL in-text citation cache ==================== */

/**
 * Process-wide cache of resolved CSL in-text citations, keyed by `${style}:${itemId}`.
 * Populated by the async resolution effect; read synchronously via the cslMap state.
 * Avoids re-flashing `[N] → (Smith, 2023)` for items already seen, and avoids redundant
 * backend round-trips across messages/reports. (Per-id keying is safe under concurrent
 * mounts with different itemId sets; a few redundant requests for brand-new ids are
 * acceptable and the `cancelled` guard prevents stale state writes.)
 */
const cslTextCache = new Map<string, string>();

async function fetchCitations(
  itemIds: number[],
  style: string,
): Promise<Record<number, string>> {
  try {
    const res = (await bridgeRequest("render.citations", {
      itemIds,
      style,
    })) as Record<number, string> | null;
    return res ?? {};
  } catch {
    return {};
  }
}

/* ==================== (Author, Year) click resolution ==================== */

interface AuthorYearMatch {
  itemId: number;
  title: string;
  firstCreator: string;
  year: string;
}

// Module-level picker singleton. Handles for the delayed listener hookup and
// the listeners themselves are tracked alongside the DOM node so ANY dismiss
// (replacement click, outside mousedown, Escape, component unmount) fully
// tears down stale listeners — otherwise a replaced picker's stale listener
// can dismiss the NEW picker on its first interaction.
interface ActivePickerState {
  el: HTMLDivElement;
  doc: Document;
  anchor: HTMLElement;
  timer: ReturnType<typeof setTimeout> | null;
  onDown: ((ev: MouseEvent) => void) | null;
  onKey: ((ev: KeyboardEvent) => void) | null;
}
let activePicker: ActivePickerState | null = null;

function dismissAuthorYearPicker(): void {
  if (!activePicker) return;
  const { el, doc, timer, onDown, onKey } = activePicker;
  if (timer) clearTimeout(timer);
  if (onDown) doc.removeEventListener("mousedown", onDown, true);
  if (onKey) doc.removeEventListener("keydown", onKey, true);
  el.remove();
  activePicker = null;
}

/** Show a disambiguation picker anchored under (or flipped above) the span. */
function showAuthorYearPicker(
  anchor: HTMLElement,
  matches: AuthorYearMatch[],
): void {
  dismissAuthorYearPicker();
  const doc = anchor.ownerDocument;
  if (!doc) return;
  const root = doc.querySelector(".leadero-root") || doc.body || doc.documentElement;
  if (!root) return;

  const picker = doc.createElement("div");
  picker.className = "citation-picker";
  const rect = anchor.getBoundingClientRect();
  picker.style.left = `${Math.max(8, rect.left)}px`;
  // Flip above the anchor when the picker would overflow the viewport bottom.
  const viewH = doc.defaultView?.innerHeight ?? 0;
  const estHeight = Math.min(260, matches.length * 44) + 12;
  const flip = viewH > 0 && rect.bottom + 6 + estHeight > viewH;
  picker.style.top = `${flip ? Math.max(8, rect.top - estHeight - 6) : rect.bottom + 6}px`;

  const list = doc.createElement("div");
  list.className = "citation-picker-list";
  matches.forEach((m) => {
    const row = doc.createElement("button");
    row.type = "button";
    row.className = "citation-picker-item";
    const title = doc.createElement("span");
    title.className = "citation-picker-title";
    title.textContent = m.title || `itemId:${m.itemId}`;
    const meta = doc.createElement("span");
    meta.className = "citation-picker-meta";
    const metaText = [m.firstCreator, m.year].filter(Boolean).join(" · ");
    meta.textContent = metaText;
    row.appendChild(title);
    if (metaText) row.appendChild(meta);
    row.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      dismissAuthorYearPicker();
      sendToBackend("navigateToPdf", { itemId: m.itemId });
    });
    list.appendChild(row);
  });
  picker.appendChild(list);
  root.appendChild(picker);

  const state: ActivePickerState = {
    el: picker,
    doc,
    anchor,
    timer: null,
    onDown: null,
    onKey: null,
  };
  activePicker = state;

  // Dismiss on outside mousedown / Escape (capture phase, self-removing).
  state.timer = setTimeout(() => {
    state.timer = null;
    state.onDown = function onDown(ev: MouseEvent) {
      if (picker.contains(ev.target as Node)) return;
      dismissAuthorYearPicker();
    };
    state.onKey = function onKey(ev: KeyboardEvent) {
      if (ev.key !== "Escape") return;
      dismissAuthorYearPicker();
    };
    doc.addEventListener("mousedown", state.onDown, true);
    doc.addEventListener("keydown", state.onKey, true);
  }, 0);
}

/** Zotero.ProgressWindow toast — iframe-safe (same pattern as CompletedResearchView). */
function showCitationToast(message: string): void {
  try {
    const pw = new (Zotero as any).ProgressWindow({ closeOnClick: true });
    pw.changeHeadline(message);
    pw.show();
    pw.startCloseTimer(3500);
  } catch {
    // ProgressWindow unavailable — silent (click simply does nothing)
  }
}

async function handleAuthorYearClick(
  span: HTMLElement,
  author: string,
  year: string,
): Promise<void> {
  // Re-entry guard: a resolve is already in flight for this span.
  if (span.classList.contains("citation-resolving")) return;
  span.classList.add("citation-resolving");
  try {
    const res = (await bridgeRequest("citations.resolveAuthorYear", {
      author,
      year,
    })) as {
      matchType: "single" | "multi" | "none";
      matches?: AuthorYearMatch[];
    } | null;
    if (res?.matchType === "single" && res.matches?.[0]) {
      sendToBackend("navigateToPdf", { itemId: res.matches[0].itemId });
      return;
    }
    if (res?.matchType === "multi" && res.matches?.length) {
      showAuthorYearPicker(span, res.matches);
      return;
    }
    showCitationToast(getString("citation-author-year-none"));
  } catch {
    showCitationToast(getString("citation-author-year-error"));
  } finally {
    span.classList.remove("citation-resolving");
  }
}

/* ==================== MarkdownRenderer ==================== */

interface MarkdownRendererProps {
  content: string;
  className?: string;
  streaming?: boolean;
  /** In-conversation search query — matches are highlighted with <mark> */
  searchQuery?: string;
}

/**
 * Wrap search matches in <mark> tags in the markdown content.
 *
 * Protected regions: injecting <mark> into fenced/inline code, HTML tags
 * (citation/verification spans), link destinations, or math would corrupt
 * the structure — code blocks render blank (PreHandler gets non-string
 * children), links/tables break apart, KaTeX fails to parse. Highlight is
 * applied only to plain-text segments between protected regions.
 */
function highlightSearchInContent(text: string, query: string): string {
  if (!query) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const highlight = new RegExp(`(${escaped})`, "gi");
  const wrap = (s: string) =>
    s.replace(highlight, '<mark class="leadero-search-highlight">$1</mark>');

  const protectedRegex = new RegExp(
    [
      "```[\\s\\S]*?```", // fenced code block (```)
      "~~~[\\s\\S]*?~~~", // fenced code block (~~~)
      "`[^`\\n]*`", // inline code span
      "<[^>\\n]*>", // HTML tags (incl. preprocessed citation spans)
      "\\]\\([^)\\s]*\\)", // inline link destination ](url)
      "\\$\\$[\\s\\S]+?\\$\\$", // display math
      "\\$[^\\s$][^$\\n]*?\\$", // inline math
    ].join("|"),
    "g",
  );

  let out = "";
  let last = 0;
  for (const m of text.matchAll(protectedRegex)) {
    const idx = m.index ?? 0;
    if (idx > last) out += wrap(text.slice(last, idx));
    out += m[0]; // protected — left untouched
    last = idx + m[0].length;
  }
  if (last < text.length) out += wrap(text.slice(last));
  return out;
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({
  content,
  className,
  streaming,
  searchQuery,
}: MarkdownRendererProps) {
  const [citationStyle] = usePref<string>("research.citationStyle", "apa");
  const [cslMap, setCslMap] = useState<Record<number, string>>({});

  // Async-resolve [[itemId:N]] → real CSL in-text citations (§1-7 dynamic style switching).
  // Switching the style pref broadcasts leadero:prefChanged → usePref updates → this effect
  // re-fires with the new style → citations re-resolve → useMemo re-renders. Skipped during
  // streaming (content churns too fast); flash-free for already-cached items.
  useEffect(() => {
    if (streaming) return;
    const ids = Array.from(
      new Set(
        Array.from(content.matchAll(/\[\[itemId:(\d+)/g)).map((m) =>
          Number(m[1]),
        ),
      ),
    );
    if (ids.length === 0) return;

    // Seed state synchronously from the process cache (flash-free for seen items).
    const cached: Record<number, string> = {};
    const missing: number[] = [];
    for (const id of ids) {
      const hit = cslTextCache.get(`${citationStyle}:${id}`);
      if (hit != null) cached[id] = hit;
      else missing.push(id);
    }
    if (Object.keys(cached).length > 0) {
      setCslMap((prev) => ({ ...prev, ...cached }));
    }
    if (missing.length === 0) return;

    let cancelled = false;
    fetchCitations(missing, citationStyle).then((resolved) => {
      if (cancelled) return;
      const merged: Record<number, string> = {};
      for (const id of missing) {
        const v = resolved[id];
        if (v) {
          cslTextCache.set(`${citationStyle}:${id}`, v);
          merged[id] = v;
        }
      }
      if (Object.keys(merged).length > 0) {
        setCslMap((prev) => ({ ...prev, ...merged }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [content, citationStyle, streaming]);

  const processed = useMemo(() => {
    let source = streaming ? processPartialContent(content) : content;
    // L-30: run the string-level preprocessors ONLY outside code spans/fences.
    // They rewrite `[[itemId:…]]` / `[INVALID]` / search hits into raw HTML —
    // applying them inside code blocks corrupted literal examples.
    const codeSegments: string[] = [];
    source = source.replace(
      /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g,
      (m) => {
        codeSegments.push(m);
        return `\u0000CODE${codeSegments.length - 1}\u0000`;
      },
    );
    source = preprocessCitations(source, cslMap);
    source = preprocessVerificationTags(source);
    if (searchQuery) {
      source = highlightSearchInContent(source, searchQuery);
    }
    source = source.replace(
      // eslint-disable-next-line no-control-regex -- NUL 哨兵（CODE 段占位协议）是我们自己写入的内部标记，非用户输入过滤
      /\u0000CODE(\d+)\u0000/g,
      (_m, idx: string) => codeSegments[Number(idx)],
    );
    return source;
  }, [content, streaming, searchQuery, cslMap]);
  const themeClass = useMarkdownTheme();
  const componentsMap = useMemo(() => getComponents(), []);
  const containerRef = useRef<HTMLDivElement>(null);

  // Lazy-load KaTeX CSS when math content is detected
  useEffect(() => {
    if (hasMathContent(processed)) {
      loadKatexStyles().catch(() => {});
    }
  }, [processed]);

  // Click delegation for [[itemId:N]] citation spans and [[chat:...]] links
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const citationLink = target.closest(
        ".citation-link",
      ) as HTMLElement | null;
      if (!citationLink) return;

      const itemId = citationLink.getAttribute("data-item-id");
      if (itemId) {
        e.preventDefault();
        e.stopPropagation();
        const payload: any = { itemId: parseInt(itemId, 10) };
        const pageLabel = citationLink.getAttribute("data-page-label");
        const annotationKey = citationLink.getAttribute("data-annotation-key");
        if (pageLabel) payload.pageLabel = pageLabel;
        if (annotationKey) payload.annotationKey = annotationKey;
        sendToBackend("navigateToPdf", payload);
        return;
      }

      const sessionId = citationLink.getAttribute("data-session-id");
      const timestamp = citationLink.getAttribute("data-timestamp");
      if (sessionId && timestamp) {
        e.preventDefault();
        e.stopPropagation();
        sendToBackend("navigateToChat", {
          sessionId,
          timestamp: parseInt(timestamp, 10),
        });
        return;
      }

      // (Author, Year) spans — resolve against the library on click
      const author = citationLink.getAttribute("data-author");
      const year = citationLink.getAttribute("data-year");
      if (author && year) {
        e.preventDefault();
        e.stopPropagation();
        handleAuthorYearClick(citationLink, author, year);
      }
    };

    container.addEventListener("click", handleClick);
    return () => {
      container.removeEventListener("click", handleClick);
      // Session switch / message delete can unmount this renderer while its
      // picker is open — tear it down instead of orphaning it on the body.
      // Only dismiss when the picker's anchor lives in THIS container, so
      // unmounting a sibling message doesn't close someone else's picker.
      if (activePicker && container.contains(activePicker.anchor)) {
        dismissAuthorYearPicker();
      }
    };
  }, []);

  const markdown = (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema], rehypeKatex]}
      components={componentsMap}
    >
      {processed}
    </ReactMarkdown>
  );

  return (
    <CollapsibleBlock streaming={streaming}>
      <div
        ref={containerRef}
        className={`leadero-markdown ${themeClass} ${className || ""}`}
      >
        {markdown}
      </div>
    </CollapsibleBlock>
  );
});
