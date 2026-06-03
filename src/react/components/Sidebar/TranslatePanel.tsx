/**
 * TranslatePanel — Translation view for PDF reader native section.
 *
 * Automatically reads current PDF selection on mount and translates.
 * Calls LeaderoAPI.translate.translateText() directly.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { CopyIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';

type TranslateStatus = 'idle' | 'loading' | 'success' | 'error';

function getPdfSelectionText(): string {
  try {
    const Reader = (window as any).Zotero?.Reader;
    const tabID = (window as any).Zotero_Tabs?.selectedID;
    if (Reader && tabID) {
      const reader = Reader.getByTabID(tabID);
      if (reader) {
        const ranges = reader._internalReader?._primaryView?._selectionRanges;
        if (ranges?.length) {
          return ranges.map((r: any) => r.text).filter(Boolean).join('\n\n').trim();
        }
      }
    }
  } catch {}
  return '';
}

interface TranslatePanelProps {
  onClose?: () => void;
}

export function TranslatePanel({ onClose }: TranslatePanelProps) {
  const api = useLeaderoAPI();
  const [sourceText, setSourceText] = useState<string>('');
  const [status, setStatus] = useState<TranslateStatus>('idle');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const doTranslate = useCallback(async (text: string) => {
    if (!api?.translate || !text) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus('loading');
    setError(null);
    setResult(null);

    try {
      const targetLang = (window as any).Zotero?.locale || 'zh-CN';
      const res = await api.translate.translateText({
        text,
        targetLanguage: targetLang,
      });

      if (controller.signal.aborted) return;

      if (res.success) {
        setResult(res.translatedText || null);
        setStatus('success');
      } else {
        setError(res.error || getString('translate-panel-error'));
        setStatus('error');
      }
    } catch (e: any) {
      if (controller.signal.aborted) return;
      setError(e?.message || String(e));
      setStatus('error');
    }
  }, [api]);

  // On mount: read current PDF selection and translate immediately
  useEffect(() => {
    const text = getPdfSelectionText();
    if (text) {
      setSourceText(text);
      doTranslate(text);
    }
    return () => { abortRef.current?.abort(); };
  }, [doTranslate]);

  const handleCopy = useCallback(async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }, [result]);

  const handleRetry = useCallback(() => {
    if (sourceText) doTranslate(sourceText);
  }, [sourceText, doTranslate]);

  const handleRefreshSelection = useCallback(() => {
    const text = getPdfSelectionText();
    if (text && text !== sourceText) {
      setSourceText(text);
      doTranslate(text);
    }
  }, [sourceText, doTranslate]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose?.();
  }, [onClose]);

  return (
    <div className="translate-panel" onKeyDown={handleKeyDown} tabIndex={-1}>
      {/* Source text */}
      {sourceText && (
        <div className="translate-panel-source">
          <div className="translate-panel-source-label">{getString('translate-source-label')}</div>
          <div className="translate-panel-source-text">{sourceText}</div>
          <button className="translate-panel-refresh-btn" onClick={handleRefreshSelection}>
            {getString('translate-refresh-selection')}
          </button>
        </div>
      )}

      {/* Result area */}
      <div className="translate-panel-result-area">
        {!sourceText && status === 'idle' && (
          <div className="translate-panel-placeholder">
            {getString('translate-select-text') || 'Select text in the PDF to translate'}
          </div>
        )}

        {status === 'loading' && (
          <div className="translate-panel-loading">
            <div className="translate-panel-spinner" />
            <span>{getString('translate-panel-translating')}</span>
          </div>
        )}

        {status === 'error' && (
          <div className="translate-panel-error">
            <span>{error}</span>
            <button className="translate-panel-retry" onClick={handleRetry}>
              {getString('translate-panel-retry')}
            </button>
          </div>
        )}

        {status === 'success' && result && (
          <div className="translate-panel-result">
            <div className="translate-panel-result-text">{result}</div>
            <div className="translate-panel-actions">
              <button className="translate-panel-copy" onClick={handleCopy}>
                <CopyIcon size={ICON.xs} />
                <span>{copied ? getString('translate-panel-copied') : getString('translate-panel-copy')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
