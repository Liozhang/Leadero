/**
 * MatchPanel - Left panel of Research Design Workbench.
 * Handles methodology matching via design-advisor agent.
 */

import React, { useState, useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { getString } from '../../utils/locale';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import {
  matchMessagesAtom,
  matchLoadingAtom,
  matchedMethodAtom,
  matchSessionIdAtom,
} from '../../atoms/workbench';
import { parseMethodMatch } from './parseFramework';
import type { MethodCandidate, ChatMessage } from '../../atoms/workbench';

export function MatchPanel(): JSX.Element {
  const messages = useAtomValue(matchMessagesAtom);
  const loading = useAtomValue(matchLoadingAtom);
  const setMessages = useSetAtom(matchMessagesAtom);
  const setLoading = useSetAtom(matchLoadingAtom);
  const setMatched = useSetAtom(matchedMethodAtom);
  const sessionId = useAtomValue(matchSessionIdAtom);

  const [input, setInput] = useState('');

  const sendMessage = useCallback(async () => {
    if (!input.trim() || loading) return;

    const userMsg: ChatMessage = {
      id: `match-user-${Date.now()}`,
      role: 'user',
      content: input.trim(),
      timestamp: Date.now(),
    };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);
    setInput('');

    try {
      const bridge = (window as any).__bridge;
      if (!bridge) return;

      await bridge.request('sendMessage', {
        content: input.trim(),
        sessionId,
        agentId: 'design-advisor',
        feature: 'workbench.match',
      });
    } catch {
      setMessages(prev => [...prev, {
        id: `match-error-${Date.now()}`,
        role: 'assistant',
        content: `Error: ${getString('chat-error-generic') || 'Unknown error'}`,
        timestamp: Date.now(),
      }]);
    } finally {
      setLoading(false);
    }
  }, [input, loading, sessionId, setMessages, setLoading]);

  const handleCandidateClick = useCallback((candidate: MethodCandidate) => {
    setMatched(candidate);
  }, [setMatched]);

  // Extract parsed candidates from the latest assistant message
  let candidates: MethodCandidate[] | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      candidates = parseMethodMatch(messages[i].content);
      if (candidates) break;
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
        {getString('workbench-match-title') || 'Methodology Matching'}
      </div>

      {/* Messages area */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '12px 16px',
      }}>
        {messages.length === 0 && (
          <p style={{
            color: 'var(--fill-secondary)',
            fontSize: 13,
            textAlign: 'center',
            marginTop: 40,
          }}>
            {getString('workbench-match-empty') || 'Enter a research question to get methodology recommendations'}
          </p>
        )}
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

        {/* Candidate cards */}
        {candidates && candidates.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
              Candidates
            </div>
            {candidates.map((c, i) => (
              <CandidateCard
                key={`${c.name}-${i}`}
                candidate={c}
                onClick={() => handleCandidateClick(c)}
              />
            ))}
          </div>
        )}

        {loading && (
          <p style={{ color: 'var(--fill-secondary)', fontSize: 13, fontStyle: 'italic' }}>
            {getString('workbench-match-loading') || 'Matching methods…'}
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
          onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
          placeholder={getString('workbench-match-input-placeholder') || 'Describe your research question…'}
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
          onClick={sendMessage}
          disabled={loading || !input.trim()}
          style={{
            padding: '8px 16px',
            border: 'none',
            borderRadius: 4,
            background: 'var(--accent-blue, #0066cc)',
            color: '#fff',
            cursor: loading ? 'wait' : 'pointer',
            opacity: loading || !input.trim() ? 0.5 : 1,
            fontSize: 13,
          }}
        >
          {getString('workbench-match-send') || 'Send'}
        </button>
      </div>
    </div>
  );
}

function CandidateCard({
  candidate,
  onClick,
}: {
  candidate: MethodCandidate;
  onClick: () => void;
}): JSX.Element {
  const selected = useAtomValue(matchedMethodAtom);
  const isSelected = selected?.name === candidate.name;

  return (
    <div
      onClick={onClick}
      style={{
        padding: '12px 16px',
        marginBottom: 8,
        border: `1px solid ${isSelected ? 'var(--accent-blue, #0066cc)' : 'var(--fill-quarternary)'}`,
        borderRadius: 6,
        cursor: 'pointer',
        background: isSelected ? 'rgba(0, 102, 204, 0.08)' : 'var(--fill-primary)',
        transition: 'border-color 0.15s',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <span style={{ fontWeight: 600, fontSize: 14 }}>{candidate.name}</span>
        {isSelected && (
          <span style={{ fontSize: 11, color: 'var(--accent-blue, #0066cc)' }}>
            {getString('workbench-candidate-selected') || 'Selected'}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--fill-secondary)' }}>
        <span>
          {getString('workbench-candidate-confidence') || 'Match'}: {Math.round(candidate.matchConfidence * 100)}%
        </span>
        <span>
          {getString('workbench-candidate-feasibility') || 'Feasibility'}: {Math.round(candidate.feasibilityConfidence * 100)}%
        </span>
      </div>
      {candidate.rationale && (
        <p style={{ fontSize: 12, marginTop: 6, lineHeight: 1.5, color: 'var(--text-color)' }}>
          {candidate.rationale}
        </p>
      )}
      {candidate.blockers && (
        <p style={{ fontSize: 11, marginTop: 4, color: 'var(--accent-yellow, #b8860b)' }}>
          {getString('workbench-candidate-blockers') || 'Blockers'}: {candidate.blockers}
        </p>
      )}
    </div>
  );
}
