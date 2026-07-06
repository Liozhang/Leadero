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
    <div className="sessionList">
      <div className="sessionListHeader">
        <h3>{getString('cd-title')}</h3>
        <button className="newBtn" onClick={handleNew} title={getString('cd-new-session')}>+</button>
      </div>
      <div className="sessionListItems">
        {sessions.length === 0 && (
          <div className="empty">{getString('cd-no-sessions')}</div>
        )}
        {sessions.map(s => (
          <div
            key={s.id}
            className={`sessionItem ${s.id === currentSessionId ? 'active' : ''}`}
            onClick={() => handleSelect(s.id)}
          >
            <div className="sessionTitle">{s.title || '未命名会话'}</div>
            <div className="sessionMeta">
              <span className={`statusDot ${s.status || ''}`} />
              {new Date(s.createdAt).toLocaleDateString()}
            </div>
            <button
              className="deleteBtn"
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
