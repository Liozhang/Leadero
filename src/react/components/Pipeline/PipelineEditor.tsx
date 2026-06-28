import React, { useState, useEffect, useRef } from 'react';
import { bridgeRequest } from '../../utils/bridge';

interface Props {
  pipelineId: string;
  onSave: () => void;
}

export default function PipelineEditor({ pipelineId, onSave }: Props) {
  const [pipeline, setPipeline] = useState<any>(null);
  const [markdown, setMarkdown] = useState('');
  const [parsed, setParsed] = useState<any>(null);
  const [validation, setValidation] = useState<{ valid: boolean; warnings: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<any>(null);

  useEffect(() => {
    setLoading(true);
    bridgeRequest('pipeline.get', { id: pipelineId }).then(p => {
      setPipeline(p);
      setMarkdown(p?.markdownSource || '');
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [pipelineId]);

  // debounce 解析 + 验证
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      if (!markdown) return;
      try {
        const parseResult = await bridgeRequest('pipeline.parseMarkdown', { markdown });
        const validateResult = await bridgeRequest('pipeline.validate', { markdown });
        setParsed(parseResult);
        setValidation(validateResult);
      } catch {
        // 解析失败保持上次状态
      }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [markdown]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await bridgeRequest('pipeline.update', {
        id: pipelineId,
        markdown,
        changeSummary: 'UI 编辑',
      });
      onSave();
    } catch {
      // 错误由 bridge 层处理
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div>加载中...</div>;
  if (!pipeline) return <div>未找到 Pipeline</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', height: '100%' }}>
      <h2 style={{ margin: 0 }}>{pipeline.name}</h2>
      <div style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
        <span>v{pipeline.version}</span>
        <span>·</span>
        <span>{pipeline.category}</span>
      </div>

      {validation && validation.warnings.length > 0 && (
        <div style={{
          padding: '6px 8px', background: 'var(--fill-secondary)',
          border: '1px solid var(--fill-quinary)', borderRadius: '4px',
          fontSize: '11px',
        }}>
          {validation.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}
        </div>
      )}

      <div style={{ display: 'flex', gap: '12px', flex: 1 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: '11px', marginBottom: '4px' }}>Markdown 源</div>
          <textarea
            value={markdown}
            onChange={e => setMarkdown(e.target.value)}
            style={{
              flex: 1, padding: '8px', fontFamily: 'monospace',
              fontSize: '12px', resize: 'none',
              border: '1px solid var(--fill-quinary)', borderRadius: '4px',
              background: 'var(--material-sidepane)',
              color: 'var(--text-primary)',
            }}
            placeholder={'# Pipeline 名称\n\n## 步骤\n1. 步骤一 @protocol[protocol-id] {key: value}\n2. 步骤二'}
          />
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: '11px', marginBottom: '4px' }}>解析预览</div>
          <div style={{
            flex: 1, padding: '8px', overflow: 'auto',
            border: '1px solid var(--fill-quinary)', borderRadius: '4px',
            background: 'var(--fill-quinary)',
          }}>
            {parsed ? (
              <>
                <div style={{ fontWeight: 600, marginBottom: '8px' }}>{parsed.name || '(未命名)'}</div>
                {parsed.steps.map((s: any, i: number) => (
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
              <div style={{ color: 'var(--text-secondary)' }}>解析中...</div>
            )}
          </div>
        </div>
      </div>

      <div>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{ padding: '6px 16px', cursor: saving ? 'not-allowed' : 'pointer' }}
        >
          {saving ? '保存中...' : '保存（创建版本快照）'}
        </button>
      </div>
    </div>
  );
}
