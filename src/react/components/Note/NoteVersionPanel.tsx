/**
 * NoteVersionPanel — Display and restore previous versions of a note.
 *
 * Shows a list of saved versions (timestamp + source + tool name)
 * with a one-click restore button. Connects to NoteVersionStore via
 * the LeaderoAPI bridge.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString, formatRelativeTime } from '../../utils/locale';
import { sanitizeNoteHtml } from '../../../core/skill/builtin/handlers/noteHtmlUtils';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';

interface NoteVersionPanelProps {
  noteId: number;
  onClose?: () => void;
}

interface VersionInfo {
  id: number;
  noteId: number;
  source: string;
  toolName: string | null;
  sessionId: string | null;
  createdAt: number;
  contentPreview: string;
}

const NoteVersionPanel: React.FC<NoteVersionPanelProps> = ({ noteId, onClose }) => {
  const api = useLeaderoAPI();
  const [versions, setVersions] = useState<VersionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const [previewVersion, setPreviewVersion] = useState<{ id: number; content: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadVersions = useCallback(async () => {
    if (!api) return;
    setLoading(true);
    setError(null);
    try {
      const result = await (api as any).note.listVersions(noteId, 20);
      setVersions(result || []);
    } catch {
      setError(getString('note-version-restore-failed'));
    } finally {
      setLoading(false);
    }
  }, [api, noteId]);

  useEffect(() => {
    loadVersions();
  }, [loadVersions]);

  const handleRestore = async (versionId: number) => {
    if (!api || restoringId !== null) return;
    setRestoringId(versionId);
    setError(null);
    try {
      await (api as any).note.restoreVersion(versionId);
      // Reload versions after restore (a new "restore" version was saved)
      await loadVersions();
    } catch {
      setError(getString('note-version-restore-failed'));
    } finally {
      setRestoringId(null);
    }
  };

  const handlePreview = async (versionId: number) => {
    if (!api) return;
    try {
      const version = await (api as any).note.getVersion(versionId);
      if (version) {
        setPreviewVersion({ id: version.id, content: version.content });
      }
    } catch {
      /* preview fetch failed */
    }
  };

  const sourceLabel = (source: string): string => {
    if (source === 'ai') return getString('note-version-source-ai');
    if (source === 'restore') return getString('note-version-source-restore');
    return source;
  };

  return (
    <div className="note-version-panel">
      <div className="note-version-panel-header">
        <span className="note-version-panel-title">{getString('note-version-title')}</span>
        {onClose && (
          <button className="note-version-panel-close" onClick={onClose} title={getString('note-version-close')}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M1 1L13 13M13 1L1 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>

      {loading && (
        <div className="note-version-panel-loading">
          <Spinner size={16} />
          <span>{getString('note-version-loading')}</span>
        </div>
      )}

      {error && (
        <div className="note-version-panel-error">{error}</div>
      )}

      {!loading && versions.length === 0 && (
        <div className="note-version-panel-empty">{getString('note-version-empty')}</div>
      )}

      {!loading && versions.length > 0 && (
        <div className="note-version-panel-list">
          {versions.map((v) => (
            <div
              key={v.id}
              className={`note-version-item ${previewVersion?.id === v.id ? 'active' : ''}`}
            >
              <div className="note-version-item-info">
                <span className="note-version-item-time">
                  {formatRelativeTime(v.createdAt)}
                </span>
                <span className="note-version-item-source">
                  {sourceLabel(v.source)}
                  {v.toolName && <span className="note-version-item-tool"> &middot; {v.toolName}</span>}
                </span>
              </div>
              {v.contentPreview && (
                <div className="note-version-item-preview">{v.contentPreview}</div>
              )}
              <div className="note-version-item-actions">
                <Button
                  variant="ghost"
                  onClick={() => handlePreview(v.id)}
                  disabled={restoringId !== null}
                >
                  {getString('note-version-preview')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleRestore(v.id)}
                  loading={restoringId === v.id}
                  disabled={restoringId !== null && restoringId !== v.id}
                >
                  {restoringId === v.id
                    ? getString('note-version-restoring')
                    : getString('note-version-restore')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewVersion && (
        <div className="note-version-preview-overlay" onClick={() => setPreviewVersion(null)}>
          <div className="note-version-preview-content" onClick={(e) => e.stopPropagation()}>
            <div className="note-version-preview-header">
              <span>{getString('note-version-preview')}</span>
              <button onClick={() => setPreviewVersion(null)}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <path d="M1 1L13 13M13 1L1 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div
              className="note-version-preview-body"
              dangerouslySetInnerHTML={{ __html: sanitizeNoteHtml(previewVersion.content) }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default NoteVersionPanel;
