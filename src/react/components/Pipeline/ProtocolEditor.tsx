import React, { useState, useEffect } from 'react';
import { bridgeRequest } from '../../utils/bridge';

interface Props {
  protocolId: string;
  onSave: () => void;
}

export default function ProtocolEditor({ protocolId, onSave }: Props) {
  const [protocol, setProtocol] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    bridgeRequest('protocol.get', { id: protocolId }).then(p => {
      setProtocol(p);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [protocolId]);

  const handleFieldChange = (field: string, value: any) => {
    setProtocol((prev: any) => ({ ...prev, [field]: value }));
  };

  const handleParamChange = (key: string, value: any) => {
    setProtocol((prev: any) => ({
      ...prev,
      parameters: { ...prev.parameters, [key]: value },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await bridgeRequest('protocol.update', {
        id: protocolId,
        changes: {
          name: protocol.name,
          category: protocol.category,
          subcategory: protocol.subcategory,
          purpose: protocol.purpose,
          parameters: protocol.parameters,
          steps: protocol.steps,
          tags: protocol.tags,
        },
        changeSummary: 'UI 编辑',
      });
      onSave();
    } catch (e: any) {
      // error handled by bridge layer
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div>加载中...</div>;
  if (!protocol) return <div>未找到 Protocol</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <h2 style={{ margin: 0 }}>{protocol.name}</h2>
      <div style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
        <span>v{protocol.version}</span>
        <span>·</span>
        <span>{protocol.category}</span>
        {protocol.subcategory && <span>· {protocol.subcategory}</span>}
        <span>·</span>
        <span>来源: {protocol.source?.type}</span>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '11px' }}>名称</span>
        <input
          value={protocol.name}
          onChange={e => handleFieldChange('name', e.target.value)}
          style={{ padding: '4px 8px' }}
        />
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '11px' }}>目的</span>
        <textarea
          value={protocol.purpose || ''}
          onChange={e => handleFieldChange('purpose', e.target.value)}
          rows={2}
          style={{ padding: '4px 8px' }}
        />
      </label>

      <div>
        <div style={{ fontSize: '11px', marginBottom: '4px' }}>参数字典</div>
        <div style={{ border: '1px solid var(--fill-quinary)', borderRadius: '4px', padding: '8px' }}>
          {Object.entries(protocol.parameters || {}).map(([key, value]: [string, any]) => (
            <div key={key} style={{ display: 'flex', gap: '8px', marginBottom: '4px' }}>
              <input
                value={key}
                readOnly
                style={{ flex: 1, padding: '4px 8px', fontSize: '11px' }}
              />
              <input
                value={typeof value === 'object' ? JSON.stringify(value) : String(value)}
                onChange={e => handleParamChange(key, e.target.value)}
                style={{ flex: 2, padding: '4px 8px', fontSize: '11px' }}
              />
            </div>
          ))}
          <button style={{ fontSize: '11px', marginTop: '4px' }}>+ 添加参数</button>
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
