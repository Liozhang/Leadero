/**
 * TranslatePanel — Translation view for PDF reader native section.
 *
 * Three-section layout: source text → language bar → result.
 * Reads current PDF selection on mount, translates automatically if enabled.
 * Calls LeaderoAPI.translate.translateText() directly.
 */

import React, { useEffect, useRef, useState, useCallback } from "react";
import { getString } from "../../utils/locale";
import { copyText } from "../../utils/clipboard";
import { toErrorMessage } from "../../utils/error";
import { useLeaderoAPI } from "../../hooks/useLeaderoAPI";
import { CopyIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import Spinner from "@/components/ui/Spinner";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type TranslateStatus = "idle" | "loading" | "success" | "error";

function getPdfSelectionText(): string {
  try {
    const Reader = (window as any).Zotero?.Reader;
    const tabID = (window as any).Zotero_Tabs?.selectedID;
    if (Reader && tabID) {
      const reader = Reader.getByTabID(tabID);
      if (reader) {
        const ranges = reader._internalReader?._primaryView?._selectionRanges;
        if (ranges?.length) {
          return ranges
            .map((r: any) => r.text)
            .filter(Boolean)
            .join("\n\n")
            .trim();
        }
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\react\components\Sidebar\TranslatePanel: " + e);
    /* get reader selection failed */
  }
  return "";
}

function getPref(key: string): boolean {
  try {
    const pref = (window as any).Zotero?.Prefs;
    if (!pref) return false;
    return pref.get(`extensions.leadero.${key}`, true) ?? false;
  } catch (e) {
    Zotero.debug("[Leadero] src\react\components\Sidebar\TranslatePanel: " + e);
    return false;
  }
}

interface TranslatePanelProps {
  itemId?: number;
}

// itemId prop accepted (caller passes it) but unused inside.
export function TranslatePanel(_props: TranslatePanelProps) {
  const api = useLeaderoAPI();
  const [sourceText, setSourceText] = useState<string>("");
  const [status, setStatus] = useState<TranslateStatus>("idle");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [targetLang, setTargetLang] = useState<string>(
    () => (window as any).Zotero?.locale || "zh-CN",
  );
  const abortRef = useRef<AbortController | null>(null);

  const doTranslate = useCallback(
    async (text: string) => {
      if (!api?.translate || !text) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setStatus("loading");
      setError(null);
      setResult(null);

      try {
        const trimmedLang =
          targetLang.trim() || (window as any).Zotero?.locale || "zh-CN";
        const res = await api.translate.translateText({
          text,
          targetLanguage: trimmedLang,
        });

        if (controller.signal.aborted) return;

        if (res.success) {
          setResult(res.translatedText || null);
          setStatus("success");
        } else {
          setError(res.error || getString("translate-panel-error"));
          setStatus("error");
        }
      } catch (e: any) {
        if (controller.signal.aborted) return;
        setError(toErrorMessage(e));
        setStatus("error");
      }
    },
    [api, targetLang],
  );

  // On mount: read current PDF selection and translate if auto-translate is on
  useEffect(() => {
    const text = getPdfSelectionText();
    if (text) {
      setSourceText(text);
      if (getPref("translate.auto")) {
        doTranslate(text);
      }
    }
    return () => {
      abortRef.current?.abort();
    };
    // Only run on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopy = useCallback(async () => {
    if (!result) return;
    if (await copyText(result)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [result]);

  const handleRetry = useCallback(() => {
    if (sourceText) doTranslate(sourceText);
  }, [sourceText, doTranslate]);

  const handleRefreshSelection = useCallback(() => {
    const text = getPdfSelectionText();
    if (text) {
      setSourceText(text);
      if (getPref("translate.auto")) {
        doTranslate(text);
      } else {
        setStatus("idle");
        setResult(null);
        setError(null);
      }
    }
  }, [doTranslate]);

  const handleLangBlur = useCallback(() => {
    const trimmed = targetLang.trim();
    if (trimmed && sourceText && status !== "loading") {
      doTranslate(sourceText);
    }
  }, [targetLang, sourceText, status, doTranslate]);

  const handleLangKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        (e.target as HTMLInputElement).blur();
      }
    },
    [],
  );

  return (
    <div className="translate-panel" tabIndex={-1}>
      {/* Block 1: Source text */}
      <div className="translate-panel-source">
        <div className="translate-panel-source-header">
          <span className="translate-panel-source-label">
            {getString("translate-source-label")}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="translate-panel-refresh-btn"
            onClick={handleRefreshSelection}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            {getString("translate-refresh-selection")}
          </Button>
        </div>
        {sourceText ? (
          <div className="translate-panel-source-text">{sourceText}</div>
        ) : (
          <div className="translate-panel-placeholder-inline">
            {getString("translate-select-text")}
          </div>
        )}
      </div>

      {/* Block 2: Language bar */}
      <div className="translate-panel-lang-bar">
        <span className="translate-panel-lang-auto">
          {getString("language-auto")}
        </span>
        <span className="translate-panel-lang-arrow">&rarr;</span>
        <Input
          className="translate-panel-lang-input"
          type="text"
          value={targetLang}
          onChange={(e) => setTargetLang(e.target.value)}
          onBlur={handleLangBlur}
          onKeyDown={handleLangKeyDown}
          placeholder={getString("translate-target-lang-placeholder")}
        />
      </div>

      {/* Block 3: Result area */}
      <div className="translate-panel-result-area">
        {status === "loading" && (
          <div className="translate-panel-loading">
            <Spinner size={16} />
            <span>{getString("progress-translating")}</span>
          </div>
        )}

        {status === "error" && (
          <div className="translate-panel-error">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={handleRetry}>
              {getString("btn-retry")}
            </Button>
          </div>
        )}

        {status === "success" && result && (
          <div className="translate-panel-result">
            <div className="translate-panel-result-text">{result}</div>
            <div className="translate-panel-actions">
              <Button variant="ghost" size="sm" onClick={handleCopy}>
                <CopyIcon size={ICON.xs} />
                <span>
                  {copied ? getString("common-copied") : getString("btn-copy")}
                </span>
              </Button>
            </div>
          </div>
        )}

        {status === "idle" && !result && sourceText && (
          <div className="translate-panel-placeholder">
            {getString("translate-select-text")}
          </div>
        )}
      </div>
    </div>
  );
}
