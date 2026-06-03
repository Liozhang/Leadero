/**
 * TranslatePanel — Lightweight translation view for PDF reader sidebar.
 *
 * Shows selected text and its translation. Does NOT use the chat/agent system.
 * Calls LeaderoAPI.translate.translateText() directly.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useAtomValue } from 'jotai';
import { pendingTranslateAtom } from '../../atoms/reader';
import { getString } from '../../utils/locale';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { CloseIcon, CopyIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';

type TranslateStatus = 'idle' | 'loading' | 'success' | 'error';

interface TranslatePanelProps {
  onClose?: () => void;
}

export function TranslatePanel({ onClose }: TranslatePanelProps) {
  const api = useLeaderoAPI();
  const pendingTranslate = useAtomValue(pendingTranslateAtom);
  const [status, setStatus] = useState<TranslateStatus>('idle');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const doTranslate = useCallback(async (text: string) => {
    if (!api?.translate || !text) return;

    // Cancel any in-flight request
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

  // Auto-translate when pendingTranslate changes
  useEffect(() => {
    if (pendingTranslate?.text) {
      doTranslate(pendingTranslate.text);
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [pendingTranslate?.text, doTranslate]);

  const handleCopy = useCallback(async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }, [result]);

  const handleRetry = useCallback(() => {
    if (pendingTranslate?.text) {
      doTranslate(pendingTranslate.text);
    }
  }, [pendingTranslate?.text, doTranslate]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose?.();
  }, [onClose]);

  if (!pendingTranslate?.text) {
    return (
      <div className="translate-panel" tabIndex={-1}>
        <div className="translate-panel-header">
          <span className="translate-panel-title">{getString('translate-panel-title')}</span>
          {onClose && <button className="translate-panel-close" onClick={onClose} title={getString('translate-panel-close')}>
            <CloseIcon size={ICON.sm} />
          </button>}
        </div>
        <div className="translate-panel-result-area">
          <div className="translate-panel-loading">
            <span>{getString('translate-select-text') || 'Select text to translate'}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={panelRef}
      className="translate-panel"
      onKeyDown={handleKeyDown}
      tabIndex={-1}
    >
      {/* Header */}
      <div className="translate-panel-header">
        <span className="translate-panel-title">{getString('translate-panel-title')}</span>
        {onClose && <button className="translate-panel-close" onClick={onClose} title={getString('translate-panel-close')}>
          <CloseIcon size={ICON.sm} />
        </button>}
      </div>

      {/* Source text */}
      <div className="translate-panel-source">
        <div
          className="translate-panel-source-text"
          onClick={(e) => (e.currentTarget.classList.toggle('collapsed'))}
        >
          {pendingTranslate.text}
        </div>
      </div>

      {/* Result area */}
      <div className="translate-panel-result-area">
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
