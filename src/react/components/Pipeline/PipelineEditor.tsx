/**
 * PipelineEditor — Center editor for a single Pipeline.
 *
 * Markdown textarea on the left, live parse preview on the right.
 * Debounced parse + validate (Promise.all). Errors surface to UI + toast.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useSetAtom } from 'jotai';
import { bridgeRequest } from '../../utils/bridge';
import { getString, friendlyErrorMessage } from '../../utils/locale';
import { addToastAtom } from '../../atoms/chat';
import type { Pipeline } from '../../../core/protocol/types';
import type { ParsedPipeline } from '../../../core/protocol/MarkdownPipelineParser';

interface Props {
  pipelineId: string;
  /** Called with changed fields after a successful save (local refresh, no full reload). */
  onSave: (changes: { updatedAt?: number }) => void;
}

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

export default function PipelineEditor({ pipelineId, onSave }: Props) {
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [parsed, setParsed] = useState<ParsedPipeline | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [validation, setValidation] = useState<{ valid: boolean; warnings: string[] } | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [saving, setSaving] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const addToast = useSetAtom(addToastAtom);

  // Load pipeline
  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    setPipeline(null);
    bridgeRequest<Pipeline>('pipeline.get', { id: pipelineId }).then(p => {
      if (cancelled) return;
      if (p) {
        setPipeline(p);
        setMarkdown(p?.markdownSource ?? '');
        setLoadState('ready');
      } else {
        setLoadState('not-found');
      }
    }).catch(e => {
      if (cancelled) return;
      setLoadState('error');
      addToast({
        message: friendlyErrorMessage(e?.message ?? 'Failed to load pipeline'),
        severity: 'error',
      });
    });
    return () => { cancelled = true; };
  }, [pipelineId, addToast, retryCount]);

  // Debounced parse + validate (Promise.all for parallelism)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!markdown.trim()) {
      setParsed(null);
      setParseError(null);
      setValidation(null);
      return;
    }
    let cancelled = false;
    debounceRef.current = setTimeout(async () => {
      try {
        const [parseResult, validateResult] = await Promise.all([
          bridgeRequest('pipeline.parseMarkdown', { markdown }),
          bridgeRequest('pipeline.validate', { markdown }),
        ]);
        if (cancelled) return;
        setParsed(parseResult);
        setParseError(null);
        setValidation(validateResult);
      } catch (e: any) {
        if (cancelled) return;
        setParsed(null);
        setParseError(e?.message ?? getString('pipeline-parse-failed'));
      }
    }, 300);
    return () => {
      cancelled = true;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [markdown]);

  const handleSave = async () => {
    if (!pipeline) return;
    setSaving(true);
    try {
      await bridgeRequest('pipeline.update', {
        id: pipelineId,
        markdown,
        changeSummary: getString('pipeline-editor-change-summary'),
      });
      addToast({ message: getString('pipeline-pipeline-saved'), severity: 'success' });
      const newUpdatedAt = Date.now();
      setPipeline(prev => prev ? {
        ...prev,
        version: prev.version + 1,
        markdownSource: markdown,
        updatedAt: newUpdatedAt,
      } : prev);
      onSave({ updatedAt: newUpdatedAt });
    } catch (e: any) {
      addToast({
        message: friendlyErrorMessage(e?.message ?? 'Failed to save pipeline'),
        severity: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loadState === 'loading') {
    return <div>{getString('pipeline-loading')}</div>;
  }
  if (loadState === 'error') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-start' }}>
        <div style={{ color: 'var(--accent-red)' }}>{getString('pipeline-load-failed')}</div>
        <button
          onClick={() => setRetryCount(c => c + 1)}
          style={{
            padding: '4px 12px', cursor: 'pointer',
            border: '1px solid var(--fill-quinary)', borderRadius: '4px',
            background: 'var(--fill-secondary)', color: 'var(--text-primary)',
            fontSize: '12px',
          }}
        >
          {getString('pipeline-retry')}
        </button>
      </div>
    );
  }
  if (loadState === 'not-found' || !pipeline) {
    return (
      <div style={{ color: 'var(--text-secondary)' }}>
        {getString('pipeline-pipeline-not-found')}
      </div>
    );
  }

  const panelStyle: React.CSSProperties = {
    padding: '8px', fontFamily: 'monospace', fontSize: '12px',
    border: '1px solid var(--fill-quinary)', borderRadius: '4px',
    background: 'var(--material-sidepane)', color: 'var(--text-primary)',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', height: '100%' }}>
      <h2 style={{ margin: 0 }}>{pipeline.name}</h2>
      <div style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
        <span>v{pipeline.version}</span>
        <span>·</span>
        <span>{pipeline.category ?? '-'}</span>
      </div>

      {parseError && (
        <div style={{
          padding: '6px 8px', background: 'var(--accent-red-bg)',
          border: '1px solid var(--accent-red)', borderRadius: '4px',
          fontSize: '11px', color: 'var(--accent-red)',
        }}>
          {getString('pipeline-parse-error-prefix')}: {parseError}
        </div>
      )}

      {validation && validation.warnings.length > 0 && (
        <div style={{
          padding: '6px 8px', background: 'var(--fill-secondary)',
          border: '1px solid var(--fill-quinary)', borderRadius: '4px',
          fontSize: '11px',
        }}>
          {validation.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}
        </div>
      )}

      <div style={{ display: 'flex', gap: '12px', flex: 1, minHeight: '300px' }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: '11px', marginBottom: '4px' }}>
            {getString('pipeline-markdown-source')}
          </div>
          <textarea
            value={markdown}
            onChange={e => setMarkdown(e.target.value)}
            style={{
              ...panelStyle,
              flex: 1, resize: 'none',
            }}
            placeholder={getString('pipeline-markdown-placeholder')}
          />
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: '11px', marginBottom: '4px' }}>
            {getString('pipeline-parse-preview')}
          </div>
          <div style={{
            ...panelStyle,
            flex: 1, overflow: 'auto', background: 'var(--fill-quaternary)',
          }}>
            {parsed ? (
              <>
                <div style={{ fontWeight: 600, marginBottom: '8px' }}>
                  {parsed.name || getString('pipeline-untitled')}
                </div>
                {(parsed.steps ?? []).map((s, i) => (
                  <div key={i} style={{ marginBottom: '4px', fontSize: '12px' }}>
                    <strong>{s.order}.</strong> {s.rawText}
                    {s.protocolId && (
                      <span style={{ marginLeft: '8px', color: 'var(--text-secondary)', fontSize: '10px' }}>
                        → {s.protocolId}
                      </span>
                    )}
                    {s.parametersOverride && Object.keys(s.parametersOverride).length > 0 && (
                      <span style={{ marginLeft: '8px', color: 'var(--text-secondary)', fontSize: '10px' }}>
                        {JSON.stringify(s.parametersOverride)}
                      </span>
                    )}
                  </div>
                ))}
                {parsed.notes && parsed.notes.length > 0 && (
                  <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {parsed.notes.map((n: string, i: number) => <div key={i}>· {n}</div>)}
                  </div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--text-secondary)' }}>
                {parseError
                  ? getString('pipeline-parse-failed-preview')
                  : getString('pipeline-empty-markdown')}
              </div>
            )}
          </div>
        </div>
      </div>

      <div>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{
            padding: '6px 16px',
            cursor: saving ? 'not-allowed' : 'pointer',
            opacity: saving ? 0.6 : 1,
            border: '1px solid var(--fill-quinary)', borderRadius: '4px',
            background: 'var(--fill-secondary)', color: 'var(--text-primary)',
          }}
        >
          {saving ? getString('pipeline-saving') : getString('pipeline-save-with-snapshot')}
        </button>
      </div>
    </div>
  );
}
