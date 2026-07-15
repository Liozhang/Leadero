/**
 * DiscussionView — Phase 3: Discussion area based on the analysis report.
 */

import React, { useState, useRef, useEffect } from 'react';
import { useCrossDomain } from '../../hooks/useCrossDomain';
import { AnalysisReportView } from './AnalysisReportView';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';

export function DiscussionView() {
  const { messages, sendMessage, currentSessionId } = useCrossDomain();
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isSending) return;
    setIsSending(true);
    try {
      await sendMessage(input.trim());
      setInput('');
    } finally {
      setIsSending(false);
    }
  };

  const discussionMessages = messages.filter(m => m.messageType === 'discussion');

  return (
    <div className="leadero-cd-discussion-view">
      <div className="leadero-cd-report-section">
        <AnalysisReportView />
      </div>
      <div className="leadero-cd-discussion-section">
        <h4>{getString('cd-discussion-title')}</h4>
        <div className="leadero-cd-discussion-messages">
          {discussionMessages.map(m => (
            <div key={m.id} className={`leadero-cd-message ${m.role}`}>
              <div className="leadero-cd-message-role">
                {m.role === 'user' ? getString('cd-you') : 'AI'}
              </div>
              <div className="leadero-cd-message-content">{m.content}</div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>
        <div className="leadero-cd-discussion-input">
          <textarea
            className="leadero-form-textarea"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            placeholder={getString('cd-discussion-placeholder')}
            rows={2}
            disabled={isSending}
          />
          <Button variant="solid" size="md" onClick={handleSend} disabled={!input.trim() || isSending}>
            {getString('cd-discussion-send')}
          </Button>
        </div>
      </div>
    </div>
  );
}
