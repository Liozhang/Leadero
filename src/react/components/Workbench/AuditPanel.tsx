/**
 * AuditPanel - Right panel of Research Design Workbench.
 * Handles design audit via design-advisor agent.
 */

import React, { useState, useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { getString } from '../../utils/locale';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import {
  auditReportAtom,
  auditMessagesAtom,
  auditLoadingAtom,
  matchedMethodAtom,
  auditSessionIdAtom,
} from '../../atoms/workbench';
import { parseDesignAudit } from './parseFramework';
import type { AuditReport, ChatMessage } from '../../atoms/workbench';

const SEVERITY_STYLES: Record<string, { color: string; bg: string; symbol: string }> = {
  fatal: { color: '#dc2626', bg: 'rgba(220, 38, 38, 0.08)', symbol: '■' },
  major: { color: '#d97706', bg: 'rgba(217, 119, 6, 0.08)', symbol: '▲' },
  minor: { color: '#2563eb', bg: 'rgba(37, 99, 235, 0.08)', symbol: '△' },
  suggestion: { color: '#6b7280', bg: 'rgba(107, 114, 128, 0.06)', symbol: '○' },
};

const SEVERITY_ORDER = ['fatal', 'major', 'minor', 'suggestion'];

export function AuditPanel(): JSX.Element {
  const messages = useAtomValue(auditMessagesAtom);
  const loading = useAtomValue(auditLoadingAtom);
  const setMessages = useSetAtom(auditMessagesAtom);
  const setLoading = useSetAtom(auditLoadingAtom);
  const setReport = useSetAtom(auditReportAtom);
  const matched = useAtomValue(matchedMethodAtom);
  const sessionId = useAtomValue(auditSessionIdAtom);

  const [input, setInput] = useState('');

  const sendAuditMessage = useCallback(async (content: string) => {
    if (!content.trim() || loading) return;

    const userMsg: ChatMessage = {
      id: `audit-user-${Date.now()}`,
      role: 'user',
      content: content.trim(),
      timestamp: Date.now(),
    };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);
    setInput('');

    try {
      const bridge = (window as any).__bridge;
      if (!bridge) return;

      await bridge.request('sendMessage', {
        content: content.trim(),
        sessionId,
        agentId: 'design-advisor',
        feature: 'workbench.audit',
      });
    } catch {
      setMessages(prev => [...prev, {
        id: `audit-error-${Date.now()}`,
        role: 'assistant',
        content: `Error: ${getString('chat-error-generic') || 'Unknown error'}`,
        timestamp: Date.now(),
      }]);
    } finally {
      setLoading(false);
    }
  }, [loading, sessionId, setMessages, setLoading]);

  const sendAudit = useCallback(() => {
    sendAuditMessage(input);
  }, [input, sendAuditMessage]);

  const handleAuditButton = useCallback(() => {
    if (!matched || loading) return;
    const prompt = `Audit the following research design:\n\nSelected method: ${matched.name}\nMatch rationale: ${matched.rationale}\nConfidence: ${Math.round(matched.matchConfidence * 100)}%\nBlockers: ${matched.blockers ?? 'None'}`;
    sendAuditMessage(prompt);
  }, [matched, loading, sendAuditMessage]);

  // Extract parsed audit from latest assistant message
  let report: AuditReport | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      report = parseDesignAudit(messages[i].content);
      if (report) break;
    }
  }

  return (
    <div className="workbench-panel" style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
    }}>
      <div style={{
        padding: '12px 16px',
        borderBottom: '1px solid var(--fill-quarternary)',
        fontWeight: 600,
        fontSize: 13,
      }}>
        {getString('workbench-audit-title') || 'Design Audit'}
      </div>

      {/* Content area */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '12px 16px',
      }}>
        {/* Audit button when method is selected */}
        {matched && messages.length === 0 && (
          <div style={{ textAlign: 'center', marginTop: 40 }}>
            <p style={{ fontSize: 13, color: 'var(--fill-secondary)', marginBottom: 16 }}>
              {matched.name} — {Math.round(matched.matchConfidence * 100)}% match
            </p>
            <button
              onClick={handleAuditButton}
              disabled={loading}
              style={{
                padding: '10px 24px',
                border: '1px solid var(--accent-blue-dark)',
                borderRadius: 6,
                background: 'var(--accent-blue-dark)',
                color: '#fff',
                cursor: loading ? 'wait' : 'pointer',
                fontSize: 13,
              }}
            >
              {getString('workbench-audit-audit-button') || 'Audit This Design'}
            </button>
          </div>
        )}

        {!matched && messages.length === 0 && (
          <p style={{
            color: 'var(--fill-secondary)',
            fontSize: 13,
            textAlign: 'center',
            marginTop: 40,
          }}>
            {getString('workbench-audit-empty') || 'Select a method and click "Audit This Design"'}
          </p>
        )}

        {/* Messages */}
        {messages.map((msg) => (
          <div key={msg.id} style={{
            marginBottom: 12,
            fontSize: 13,
            lineHeight: 1.5,
          }}>
            <span style={{
              fontWeight: 600,
              color: msg.role === 'user' ? 'var(--accent-blue)' : 'var(--text-color)',
            }}>
              {msg.role === 'user' ? 'You' : 'Advisor'}
            </span>
            {' — '}
            <MarkdownRenderer content={msg.content} />
          </div>
        ))}

        {/* Structured audit report */}
        {report && report.findings.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
              Audit Report
            </div>
            {report.reportingStandard && (
              <p style={{ fontSize: 12, color: 'var(--fill-secondary)', marginBottom: 12 }}>
                {getString('workbench-report-standard') || 'Standard'}: {report.reportingStandard}
              </p>
            )}
            {[...report.findings]
              .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
              .map((finding, i) => {
                const style = SEVERITY_STYLES[finding.severity] || SEVERITY_STYLES.suggestion;
                return (
                  <div
                    key={`${finding.severity}-${finding.dimension}-${i}`}
                    style={{
                      padding: '10px 14px',
                      marginBottom: 8,
                      border: `1px solid ${style.color}22`,
                      borderRadius: 6,
                      background: style.bg,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ color: style.color, fontSize: 12 }}>{style.symbol}</span>
                      <span style={{
                        fontSize: 11,
                        color: style.color,
                        fontWeight: 600,
                        textTransform: 'uppercase',
                      }}>
                        {getString(`workbench-severity-${finding.severity}` as any) || finding.severity}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--fill-secondary)' }}>
                        [{finding.dimension}]
                      </span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 2 }}>
                      {finding.title}
                    </div>
                    <p style={{ fontSize: 12, lineHeight: 1.5, margin: '4px 0' }}>{finding.detail}</p>
                    <p style={{ fontSize: 11, color: style.color, margin: '2px 0' }}>
                      Impact: {finding.impact}
                    </p>
                    <p style={{ fontSize: 11, color: 'var(--fill-secondary)', margin: '2px 0' }}>
                      Fix: {finding.recommendation}
                    </p>
                  </div>
                );
              })}
          </div>
        )}

        {loading && (
          <p style={{ color: 'var(--fill-secondary)', fontSize: 13, fontStyle: 'italic' }}>
            {getString('workbench-audit-loading') || 'Auditing design…'}
          </p>
        )}
      </div>

      {/* Input area */}
      <div style={{
        padding: '12px 16px',
        borderTop: '1px solid var(--fill-quarternary)',
        display: 'flex',
        gap: 8,
      }}>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && sendAudit()}
          placeholder={getString('workbench-audit-input-placeholder') || 'Describe research design details…'}
          disabled={loading}
          style={{
            flex: 1,
            padding: '8px 12px',
            border: '1px solid var(--fill-quarternary)',
            borderRadius: 4,
            fontSize: 13,
            background: 'var(--fill-primary)',
            outline: 'none',
          }}
        />
        <button
          onClick={sendAudit}
          disabled={loading || !input.trim()}
          style={{
            padding: '8px 16px',
            border: 'none',
            borderRadius: 4,
            background: 'var(--accent-blue-dark)',
            color: '#fff',
            cursor: loading ? 'wait' : 'pointer',
            opacity: loading || !input.trim() ? 0.5 : 1,
            fontSize: 13,
          }}
        >
          {getString('workbench-audit-send') || 'Send'}
        </button>
      </div>
    </div>
  );
}
