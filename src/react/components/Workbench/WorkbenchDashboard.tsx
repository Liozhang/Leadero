/**
 * WorkbenchDashboard - Root component for Research Design Workbench.
 * Two-panel layout: Methodology Matching (left) + Design Audit (right).
 */

import React, { useState, useCallback, useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { getString } from '../../utils/locale';
import { PostMessageBridge } from '../../../bridge/PostMessageBridge';
import {
  matchedMethodAtom, auditReportAtom,
  matchSessionIdAtom, auditSessionIdAtom,
  matchLoadingAtom, auditLoadingAtom,
  matchMessagesAtom, auditMessagesAtom,
} from '../../atoms/workbench';
import { MatchPanel } from './MatchPanel';
import { AuditPanel } from './AuditPanel';
import type { ChatMessage } from '../../atoms/workbench';

/**
 * Lightweight hook to subscribe to bridge progress events for workbench.
 * Reloads messages for each panel's independent session on execution_end.
 */
function useWorkbenchProgress() {
  const matchSessionId = useAtomValue(matchSessionIdAtom);
  const auditSessionId = useAtomValue(auditSessionIdAtom);
  const setMatchLoading = useSetAtom(matchLoadingAtom);
  const setAuditLoading = useSetAtom(auditLoadingAtom);
  const setMatchMessages = useSetAtom(matchMessagesAtom);
  const setAuditMessages = useSetAtom(auditMessagesAtom);

  const reloadMessages = useCallback(async (sessionId: string | null, setMessages: (msgs: ChatMessage[]) => void) => {
    if (!sessionId) return;
    const bridge = (window as any).__bridge;
    if (!bridge) return;
    try {
      const res = await bridge.request('chat.getMessages', { sessionId });
      setMessages(res?.data || []);
    } catch { /* bridge may be destroyed */ }
  }, []);

  useEffect(() => {
    const bridge = (window as any).__bridge;
    if (!bridge || typeof bridge.on !== 'function') return;

    const unsubProgress = bridge.on('progress', (event: any) => {
      const { type, sessionId } = event || {};
      if (type === 'execution_end' || type === 'error') {
        // Clear loading for whichever panel owns this session
        if (sessionId === matchSessionId) setMatchLoading(false);
        else if (sessionId === auditSessionId) setAuditLoading(false);
        else {
          // Fallback: clear both if session unknown
          setMatchLoading(false);
          setAuditLoading(false);
        }
        // Reload messages for both sessions
        reloadMessages(matchSessionId, setMatchMessages);
        reloadMessages(auditSessionId, setAuditMessages);
      } else if (type === 'messages_updated' || type === 'user_message_added') {
        reloadMessages(matchSessionId, setMatchMessages);
        reloadMessages(auditSessionId, setAuditMessages);
      }
    });

    return () => { unsubProgress?.(); };
  }, [matchSessionId, auditSessionId, setMatchLoading, setAuditLoading, setMatchMessages, setAuditMessages, reloadMessages]);
}

export function WorkbenchDashboard(): JSX.Element {
  const matched = useAtomValue(matchedMethodAtom);
  const report = useAtomValue(auditReportAtom);
  const setMatchSessionId = useSetAtom(matchSessionIdAtom);
  const setAuditSessionId = useSetAtom(auditSessionIdAtom);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Create independent sessions for each panel on mount
  useEffect(() => {
    const bridge = (window as any).__bridge;
    if (!bridge) return;

    let cancelled = false;
    (async () => {
      try {
        const [matchRes, auditRes] = await Promise.all([
          bridge.request('chat.createSession', { soulId: 'design-advisor' }),
          bridge.request('chat.createSession', { soulId: 'design-advisor' }),
        ]);
        if (cancelled) return;
        if (matchRes?.data?.id) setMatchSessionId(matchRes.data.id);
        if (auditRes?.data?.id) setAuditSessionId(auditRes.data.id);
      } catch { /* session creation will be retried on first sendMessage */ }
    })();

    return () => { cancelled = true; };
  }, [setMatchSessionId, setAuditSessionId]);

  useWorkbenchProgress();

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const handleSaveNote = useCallback(async () => {
    if (!matched && !report) return;

    const bridge = (window as any).__bridge as PostMessageBridge | undefined;
    if (!bridge) return;

    let content = '# Research Design Workbench\n\n';

    if (matched) {
      content += `## Selected Method\n**${matched.name}**\n`;
      content += `- Match Confidence: ${Math.round(matched.matchConfidence * 100)}%\n`;
      content += `- Feasibility: ${Math.round(matched.feasibilityConfidence * 100)}%\n`;
      content += `- Rationale: ${matched.rationale}\n`;
      if (matched.blockers) content += `- Blockers: ${matched.blockers}\n`;
      content += '\n';
    }

    if (report) {
      content += `## Design Audit\n`;
      if (report.reportingStandard) content += `**Standard**: ${report.reportingStandard}\n\n`;
      for (const finding of report.findings) {
        const label = finding.severity.charAt(0).toUpperCase() + finding.severity.slice(1);
        content += `### [${label}] ${finding.title}\n`;
        content += `- Dimension: ${finding.dimension}\n`;
        content += `- Detail: ${finding.detail}\n`;
        content += `- Impact: ${finding.impact}\n`;
        content += `- Fix: ${finding.recommendation}\n\n`;
      }
    }

    try {
      await bridge.request('zotero.saveNote', { content });
      showToast(getString('workbench-save-success') || 'Saved to Zotero note');
    } catch {
      showToast(getString('workbench-save-failed') || 'Failed to save');
    }
  }, [matched, report, showToast]);

  // Cleanup toast timer on unmount
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  return (
    <div className="leadero-root" style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      fontFamily: 'var(--zotero-font-family, sans-serif)',
    }}>
      {/* Top bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '10px 16px',
        borderBottom: '1px solid var(--fill-quarternary)',
        background: 'var(--fill-secondary)',
      }}>
        <div style={{
          fontSize: 14,
          fontWeight: 700,
          letterSpacing: '0.3px',
        }}>
          {getString('workbench-title') || 'Research Design Workbench'}
        </div>
        <button
          onClick={handleSaveNote}
          disabled={!matched && !report}
          style={{
            padding: '6px 14px',
            border: '1px solid var(--fill-quaternary)',
            borderRadius: 4,
            background: matched || report ? 'var(--fill-primary)' : 'transparent',
            color: matched || report ? 'var(--text-color)' : 'var(--fill-secondary)',
            cursor: matched || report ? 'pointer' : 'default',
            fontSize: 12,
          }}
        >
          {getString('workbench-save-note') || 'Save to Note'}
        </button>
      </div>

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          padding: '10px 20px',
          background: '#065f46',
          color: '#fff',
          borderRadius: 6,
          fontSize: 13,
          zIndex: 9999,
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
        }}>
          {toast}
        </div>
      )}

      {/* Two-panel body */}
      <div style={{
        flex: 1,
        display: 'flex',
        overflow: 'hidden',
      }}>
        <div style={{
          flex: 1,
          borderRight: '1px solid var(--fill-quarternary)',
          minWidth: 0,
        }}>
          <MatchPanel />
        </div>
        <div style={{
          flex: 1,
          minWidth: 0,
        }}>
          <AuditPanel />
        </div>
      </div>
    </div>
  );
}
