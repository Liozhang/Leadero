import React, { useState, useEffect } from 'react';
import { bridgeRequest } from '../../utils/bridge';

interface Props {
  selection: { kind: string; id: string } | null;
}

export default function DetailPanel({ selection }: Props) {
  const [item, setItem] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);

  useEffect(() => {
    if (!selection) { setItem(null); setVersions([]); return; }
    const method = selection.kind === 'protocol' ? 'protocol.get' : 'pipeline.get';
    const versionMethod = selection.kind === 'protocol' ? 'protocol.versions' : 'pipeline.versions';
    bridgeRequest(method, { id: selection.id }).then(setItem).catch(() => setItem(null));
    bridgeRequest(versionMethod, { id: selection.id }).then(setVersions).catch(() => setVersions([]));
  }, [selection]);

  if (!selection || !item) {
    return <aside style={{ width: '280px', padding: '16px', overflow: 'auto' }} />;
  }

  return (
    <aside style={{ width: '280px', padding: '16px', overflow: 'auto', borderLeft: '1px solid var(--fill-quaternary)' }}>
      <h3 style={{ margin: '0 0 8px' }}>详情</h3>
      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
        <div>创建: {new Date(item.createdAt).toLocaleDateString()}</div>
        <div>更新: {new Date(item.updatedAt).toLocaleDateString()}</div>
        <div>执行: {item.executionCount} 次</div>
      </div>

      {selection.kind === 'protocol' && item.parameters && (
        <div style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '11px', marginBottom: '4px' }}>参数</div>
          <pre style={{
            fontSize: '10px', background: 'var(--fill-quinary)',
            padding: '8px', borderRadius: '4px', overflow: 'auto',
          }}>
            {JSON.stringify(item.parameters, null, 2)}
          </pre>
        </div>
      )}

      <div>
        <div style={{ fontSize: '11px', marginBottom: '4px' }}>版本历史</div>
        {versions.length === 0 ? (
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>暂无历史</div>
        ) : (
          versions.map(v => (
            <div key={v.id} style={{ fontSize: '11px', padding: '4px 0', borderBottom: '1px solid var(--fill-quinary)' }}>
              v{v.version} · {new Date(v.createdAt).toLocaleDateString()}
              {v.changeSummary && <div style={{ color: 'var(--text-secondary)' }}>{v.changeSummary}</div>}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
