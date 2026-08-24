/**
 * Hook that listens for PDF text selection changes in the Zotero reader
 * and dispatches structured quote data (text + metadata) for QuoteChip UI.
 *
 * Listens directly to PDF iframe's 'selectionchange' DOM event.
 *
 * Writes to both a Jotai atom (buffer for when ChatInput is not mounted)
 * and a DOM CustomEvent (for when ChatInput is mounted).
 */

import { useEffect, useRef } from "react";
import { getStore } from "../store";
import { pendingQuotesAtom, latestQuoteAtom } from "../atoms/reader";
import type { QuoteData } from "../types/quote";
import { safeDebug } from "../../utils/logger";

/** Cache item titles to avoid repeated Zotero.Items.get() calls */
const titleCache = new Map<number, string>();

function getItemTitle(itemId: number): string {
  const cached = titleCache.get(itemId);
  if (cached !== undefined) return cached;
  try {
    const item = Zotero.Items.get(itemId);
    const title = item?.getField("title") || "";
    titleCache.set(itemId, title);
    return title;
  } catch (e) {
    safeDebug("[Leadero] useReaderTextSelection: " + e);
    return "";
  }
}

function getPageLabel(reader: any, pageIndex: number): string {
  try {
    // M-15: page labels live at `_state.pageLabels` (0-based). The old
    // `_pageLabels` + `+1` access never resolved and always fell through.
    const labels = reader._internalReader?._state?.pageLabels;
    if (Array.isArray(labels) && labels[pageIndex] != null) {
      return String(labels[pageIndex]);
    }
  } catch (e) {
    safeDebug("[Leadero] useReaderTextSelection: getPageLabel failed: " + e);
  }
  // Fallback mirrors Zotero's own _getPageLabel: the physical page number.
  return String(pageIndex + 1);
}

/**
 * @param enabled — only activate in reader mode (prevents unnecessary observer in library)
 */
export function useReaderTextSelection(enabled?: boolean): void {
  const cleanupRef = useRef<(() => void) | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const generationRef = useRef(0);

  useEffect(() => {
    if (enabled === false) return;

    const store = getStore();
    const myGeneration = { current: ++generationRef.current };

    function setupForReader(reader: any) {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }

      if (!reader || reader.type !== "pdf") return;
      const itemId = reader.itemID;
      myGeneration.current = generationRef.current;

      let attempts = 0;
      const poll = () => {
        if (myGeneration.current !== generationRef.current) return;
        const iframeWin = reader._internalReader?._primaryView?._iframeWindow;
        if (iframeWin?.document) {
          const doc = iframeWin.document;

          const handleSelectionChange = () => {
            if (
              reader.itemID !== itemId ||
              myGeneration.current !== generationRef.current
            )
              return;
            if (debounceRef.current) clearTimeout(debounceRef.current);
            debounceRef.current = setTimeout(() => {
              try {
                const ranges =
                  reader._internalReader._primaryView._selectionRanges;
                if (!ranges?.length) return;
                const text = ranges
                  .map((r: any) => r.text)
                  .filter(Boolean)
                  .join("\n\n");
                if (!text || text.trim().length < 3) return;

                const firstRange = ranges[0];
                const pageIndex = firstRange?.position?.pageIndex ?? 0;
                const page = getPageLabel(reader, pageIndex);
                const title = itemId ? getItemTitle(itemId) : undefined;

                const quote: QuoteData = {
                  id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                  text: text.trim(),
                  page,
                  itemId: itemId || undefined,
                  title: title || undefined,
                };

                // Write to Jotai atom buffer (survives ChatInput unmount).
                // Deduplicate: skip if same text+page+itemId already buffered.
                const current = store.get(pendingQuotesAtom) || [];
                const isDuplicate = current.some(
                  (q: any) =>
                    q.text === quote.text &&
                    q.page === quote.page &&
                    q.itemId === quote.itemId,
                );
                if (!isDuplicate) {
                  store.set(pendingQuotesAtom, [...current, quote]);
                }
                // 更新 latestQuoteAtom 供 SelectionActionBar 显示（去重时也刷新，
                // 因为重复选区可能来自用户重新选中同一段，操作条应再次出现）
                store.set(latestQuoteAtom, quote);
                // Also dispatch DOM event for mounted ChatInput
                window.dispatchEvent(
                  new CustomEvent("leadero:quoteSelected", {
                    detail: quote,
                  }),
                );
              } catch (e) {
                safeDebug(
                  "[Leadero] useReaderTextSelection: dispatch quote failed: " +
                    e,
                );
              }
            }, 300);
          };

          doc.addEventListener("selectionchange", handleSelectionChange);
          cleanupRef.current = () => {
            doc.removeEventListener("selectionchange", handleSelectionChange);
          };
          return;
        }
        attempts++;
        if (attempts < 30) setTimeout(poll, 200);
      };
      poll();
    }

    function getReader() {
      const tabID = (window as any).Zotero_Tabs?.selectedID;
      if (!tabID) return null;
      return (Zotero as any).Reader?.getByTabID(tabID) || null;
    }

    const reader = getReader();
    if (reader) setupForReader(reader);

    const observer: any = {
      notify: (_event: string, type: string, ids: string[]) => {
        if (type === "tab") {
          const tab = (window as any).Zotero_Tabs?._tabs?.find(
            (t: any) => t.id === ids[0],
          );
          if (tab?.type === "reader") {
            setupForReader((Zotero as any).Reader?.getByTabID(tab.id));
          } else {
            if (cleanupRef.current) {
              cleanupRef.current();
              cleanupRef.current = null;
            }
          }
        }
      },
    };

    const observerId = (Zotero as any).Notifier?.registerObserver?.(
      observer,
      ["tab"],
      "leadero-readerSel",
    );

    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generationRef.current++;
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
      if (observerId) {
        try {
          (Zotero as any).Notifier.unregisterObserver(observerId);
        } catch (e) {
          safeDebug(
            "[Leadero] useReaderTextSelection: unregister Notifier observer failed: " +
              e,
          );
        }
      }
    };
  }, [enabled]);
}
