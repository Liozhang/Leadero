/**
 * ProtocolEditor — Center editor for a single Protocol.
 *
 * Edits: name / purpose / parameters (key-value) / steps (text + duration) / tags.
 * On save, sends full Protocol to backend and creates a version snapshot.
 */

import React, { useState, useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { bridgeRequest } from '../../utils/bridge';
import { getString, friendlyErrorMessage } from '../../utils/locale';
import { addToastAtom } from '../../atoms/chat';
import type { Protocol, ProtocolStep } from '../../../core/protocol/types';

interface Props {
  protocolId: string;
  /** Called with changed fields after a successful save (local refresh, no full reload). */
  onSave: (changes: { name?: string; updatedAt?: number }) => void;
}

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

export default function ProtocolEditor({ protocolId, onSave }: Props) {
  const [protocol, setProtocol] = useState<Protocol | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [saving, setSaving] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const addToast = useSetAtom(addToastAtom);

  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    setProtocol(null);
    bridgeRequest<Protocol>('protocol.get', { id: protocolId }).then(p => {
      if (cancelled) return;
      if (p) {
        setProtocol(p);
        setLoadState('ready');
      } else {
        setLoadState('not-found');
      }
    }).catch(e => {
      if (cancelled) return;
      setLoadState('error');
      addToast({
        message: friendlyErrorMessage(e?.message ?? 'Failed to load protocol'),
        severity: 'error',
      });
    });
    return () => { cancelled = true; };
  }, [protocolId, addToast, retryCount]);

  const handleFieldChange = (field: string, value: unknown) => {
    setProtocol(prev => prev ? { ...prev, [field]: value } : prev);
  };

  /* ── Parameters: key is editable, value preserves original type on blur ── */
  const handleParamKeyChange = (oldKey: string, newKey: string) => {
    setProtocol(prev => {
      if (!prev) return prev;
      const params = { ...prev.parameters };
      if (oldKey === newKey || params[newKey] !== undefined) return prev;
      const value = params[oldKey];
      delete params[oldKey];
      params[newKey] = value;
      return { ...prev, parameters: params };
    });
  };

  const handleParamValueCommit = (key: string, text: string, originalType: string) => {
    let parsed: unknown = text;
    if (originalType === 'number' && text.trim() !== '' && !isNaN(Number(text))) {
      parsed = Number(text);
    } else if (originalType === 'object' || originalType === 'boolean') {
      try { parsed = JSON.parse(text); } catch { parsed = text; }
    }
    setProtocol(prev => prev ? {
      ...prev,
      parameters: { ...prev.parameters, [key]: parsed },
    } : prev);
  };

  const handleParamRemove = (key: string) => {
    setProtocol(prev => {
      if (!prev) return prev;
      const params = { ...prev.parameters };
      delete params[key];
      return { ...prev, parameters: params };
    });
  };

  const handleParamAdd = () => {
    setProtocol(prev => {
      if (!prev) return prev;
      let n = 1;
      while (prev.parameters[`param-${n}`] !== undefined) n++;
      return {
        ...prev,
        parameters: { ...prev.parameters, [`param-${n}`]: '' },
      };
    });
  };

  /* ── Steps: text + duration two fields (decision: middle-ground) ── */
  const handleStepChange = (index: number, field: 'text' | 'duration', value: string) => {
    setProtocol(prev => {
      if (!prev) return prev;
      const steps = (prev.steps ?? []).slice();
      steps[index] = { ...steps[index], order: index + 1, [field]: value };
      return { ...prev, steps };
    });
  };

  const handleStepRemove = (index: number) => {
    setProtocol(prev => {
      if (!prev) return prev;
      const steps = (prev.steps ?? [])
        .filter((_: ProtocolStep, i: number) => i !== index)
        .map((s: ProtocolStep, i: number) => ({ ...s, order: i + 1 }));
      return { ...prev, steps };
    });
  };

  const handleStepAdd = () => {
    setProtocol(prev => {
      if (!prev) return prev;
      const steps = (prev.steps ?? []).slice();
      steps.push({ order: steps.length + 1, text: '', duration: '' });
      return { ...prev, steps };
    });
  };

  /* ── Tags: comma-separated input → array ── */
  const handleTagsChange = (text: string) => {
    const tags = text.split(',').map(t => t.trim()).filter(Boolean);
    setProtocol(prev => prev ? { ...prev, tags } : prev);
  };

  const handleSave = async () => {
    if (!protocol) return;
    const snapshot = protocol; // freeze state at click time, isolate from in-flight edits
    setSaving(true);
    try {
      await bridgeRequest('protocol.update', {
        id: protocolId,
        changes: {
          name: snapshot.name,
          category: snapshot.category,
          subcategory: snapshot.subcategory,
          purpose: snapshot.purpose,
          parameters: snapshot.parameters,
          steps: snapshot.steps,
          tags: snapshot.tags,
        },
        changeSummary: getString('pipeline-editor-change-summary'),
      });
      addToast({
        message: getString('pipeline-protocol-saved'),
        severity: 'success',
      });
      // Optimistic local update: backend created a new version snapshot.
      const newUpdatedAt = Date.now();
      setProtocol(prev => prev ? {
        ...prev,
        version: prev.version + 1,
        updatedAt: newUpdatedAt,
      } : prev);
      onSave({ name: snapshot.name, updatedAt: newUpdatedAt });
    } catch (e: any) {
      addToast({
        message: friendlyErrorMessage(e?.message ?? 'Failed to save protocol'),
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
  if (loadState === 'not-found' || !protocol) {
    return (
      <div style={{ color: 'var(--text-secondary)' }}>
        {getString('pipeline-protocol-not-found')}
      </div>
    );
  }

  const inputStyle: React.CSSProperties = {
    padding: '4px 8px', fontSize: '12px',
    border: '1px solid var(--fill-quinary)', borderRadius: '4px',
    background: 'var(--material-sidepane)', color: 'var(--text-primary)',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <h2 style={{ margin: 0 }}>{protocol.name}</h2>
      <div style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
        <span>v{protocol.version}</span>
        <span>·</span>
        <span>{protocol.category}</span>
        {protocol.subcategory && <span>· {protocol.subcategory}</span>}
        <span>·</span>
        <span>{getString('pipeline-source-label')}: {protocol.source?.type ?? '-'}</span>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '11px' }}>{getString('pipeline-field-name')}</span>
        <input
          value={protocol.name ?? ''}
          onChange={e => handleFieldChange('name', e.target.value)}
          style={inputStyle}
        />
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '11px' }}>{getString('pipeline-field-purpose')}</span>
        <textarea
          value={protocol.purpose ?? ''}
          onChange={e => handleFieldChange('purpose', e.target.value)}
          rows={2}
          style={inputStyle}
        />
      </label>

      {/* Parameters */}
      <div>
        <div style={{ fontSize: '11px', marginBottom: '4px' }}>
          {getString('pipeline-section-parameters')}
        </div>
        <div style={{ border: '1px solid var(--fill-quinary)', borderRadius: '4px', padding: '8px' }}>
          {Object.entries(protocol.parameters ?? {}).map(([key, value]: [string, any]) => {
            const originalType = Array.isArray(value) ? 'object' : typeof value;
            const textValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
            return (
              <div key={key} style={{ display: 'flex', gap: '4px', marginBottom: '4px' }}>
                <ParamKeyInput
                  keyText={key}
                  onCommit={newKey => handleParamKeyChange(key, newKey)}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <ParamValueInput
                  text={textValue}
                  originalType={originalType}
                  onCommit={text => handleParamValueCommit(key, text, originalType)}
                  style={{ ...inputStyle, flex: 2 }}
                />
                <button
                  onClick={() => handleParamRemove(key)}
                  style={{ ...inputStyle, flex: '0 0 auto', cursor: 'pointer' }}
                  aria-label={getString('pipeline-remove-param')}
                >
                  ×
                </button>
              </div>
            );
          })}
          <button
            onClick={handleParamAdd}
            style={{ ...inputStyle, marginTop: '4px', cursor: 'pointer' }}
          >
            {getString('pipeline-add-param')}
          </button>
        </div>
      </div>

      {/* Steps */}
      <div>
        <div style={{ fontSize: '11px', marginBottom: '4px' }}>
          {getString('pipeline-section-steps')}
        </div>
        <div style={{ border: '1px solid var(--fill-quinary)', borderRadius: '4px', padding: '8px' }}>
          {(protocol.steps ?? []).map((step: ProtocolStep, index: number) => (
            <div key={index} style={{ display: 'flex', gap: '4px', marginBottom: '4px', alignItems: 'center' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-secondary)', minWidth: '20px' }}>
                {index + 1}.
              </span>
              <input
                value={step.text ?? ''}
                onChange={e => handleStepChange(index, 'text', e.target.value)}
                placeholder={getString('pipeline-step-text-placeholder')}
                style={{ ...inputStyle, flex: 1 }}
              />
              <input
                value={step.duration ?? ''}
                onChange={e => handleStepChange(index, 'duration', e.target.value)}
                placeholder={getString('pipeline-step-duration-placeholder')}
                style={{ ...inputStyle, flex: '0 0 100px' }}
              />
              <button
                onClick={() => handleStepRemove(index)}
                style={{ ...inputStyle, flex: '0 0 auto', cursor: 'pointer' }}
                aria-label={getString('pipeline-remove-step')}
              >
                ×
              </button>
            </div>
          ))}
          <button
            onClick={handleStepAdd}
            style={{ ...inputStyle, marginTop: '4px', cursor: 'pointer' }}
          >
            {getString('pipeline-add-step')}
          </button>
        </div>
      </div>

      {/* Tags */}
      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '11px' }}>{getString('pipeline-field-tags')}</span>
        <input
          value={(protocol.tags ?? []).join(', ')}
          onChange={e => handleTagsChange(e.target.value)}
          placeholder={getString('pipeline-tags-placeholder')}
          style={inputStyle}
        />
      </label>

      <div>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{
            padding: '6px 16px',
            cursor: saving ? 'not-allowed' : 'pointer',
            opacity: saving ? 0.6 : 1,
            border: '1px solid var(--fill-quinary)',
            borderRadius: '4px',
            background: 'var(--fill-secondary)',
            color: 'var(--text-primary)',
          }}
        >
          {saving ? getString('pipeline-saving') : getString('pipeline-save-with-snapshot')}
        </button>
      </div>
    </div>
  );
}

/**
 * ParamValueInput — keeps a local text buffer while editing,
 * commits on blur (preserves original type via parent's onCommit).
 */
function ParamValueInput({
  text,
  originalType,
  onCommit,
  style,
}: {
  text: string;
  originalType: string;
  onCommit: (text: string) => void;
  style: React.CSSProperties;
}) {
  const [buffer, setBuffer] = useState(text);

  // Re-sync when external text changes (e.g. protocol swap)
  useEffect(() => { setBuffer(text); }, [text]);

  return (
    <input
      value={buffer}
      onChange={e => setBuffer(e.target.value)}
      onBlur={() => onCommit(buffer)}
      style={style}
      aria-label={`value (${originalType})`}
    />
  );
}

/**
 * ParamKeyInput — local buffer for parameter key, commits on blur.
 * Avoids onChange-time conflict checks during intermediate typing states.
 */
function ParamKeyInput({
  keyText,
  onCommit,
  style,
}: {
  keyText: string;
  onCommit: (newKey: string) => void;
  style: React.CSSProperties;
}) {
  const [buffer, setBuffer] = useState(keyText);
  useEffect(() => { setBuffer(keyText); }, [keyText]);

  return (
    <input
      value={buffer}
      onChange={e => setBuffer(e.target.value)}
      onBlur={() => { if (buffer !== keyText) onCommit(buffer); }}
      style={style}
      aria-label="parameter key"
    />
  );
}
