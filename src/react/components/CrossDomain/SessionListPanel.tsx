/**
 * SessionListPanel — Sidebar panel listing cross-domain discovery sessions.
 */

import React from 'react';
import { useCrossDomain } from '../../hooks/useCrossDomain';
import { getString } from '../../utils/locale';

export function SessionListPanel() {
  const { sessions, currentSessionId, loadSessionHistory, deleteSession, createSession } = useCrossDomain();

  const handleNew = async () => {
    await createSession('');
  };

  const handleSelect = (sessionId: string) => {
    loadSessionHistory(sessionId);
  };

  const handleDelete = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    // CLAUDE.md: destructive operations require confirm
    if (confirm(getString('cd-session-delete-confirm'))) {
      await deleteSession(sessionId);
    }
  };

  return (
    <div className="leadero-cd-session-list">
      <div className="leadero-cd-session-list-header">
        <h3>{getString('cd-title')}</h3>
        <button className="leadero-cd-new-btn" onClick={handleNew} title={getString('cd-new-session')}>+</button>
      </div>
      <div className="leadero-cd-session-list-items">
        {sessions.length === 0 && (
          <div className="leadero-cd-empty">{getString('cd-no-sessions')}</div>
        )}
        {sessions.map(s => (
          <div
            key={s.id}
            className={`leadero-cd-session-item ${s.id === currentSessionId ? 'is-active' : ''}`}
            onClick={() => handleSelect(s.id)}
          >
            <div className="leadero-cd-session-title">{s.title || '未命名会话'}</div>
            <div className="leadero-cd-session-meta">
              <span className={`leadero-cd-status-dot${s.status ? ` is-${s.status}` : ''}`} />
              {new Date(s.createdAt).toLocaleDateString()}
            </div>
            <button
              className="leadero-cd-delete-btn"
              onClick={(e) => handleDelete(e, s.id)}
              title="删除"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
