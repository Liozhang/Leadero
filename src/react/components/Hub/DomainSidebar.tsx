/**
 * DomainSidebar — 图谱左栏 Discovery 主题列表（P5）。
 * 选 domain → 联动 GraphPane cross 层展示实体图。
 * 完整 domain 管理（create/detail/config/实体）在独立 Discovery 窗口。
 */
import { useState, useCallback, useEffect } from 'react';
import { getString } from '../../utils/locale';
import { hubRequest } from '../../utils/hubBridge';
import type { ResearchDomain } from '../../../types/discovery';

interface Props {
  selectedDomainId: string | null;
  onSelect: (domainId: string) => void;
}

export function DomainSidebar({ selectedDomainId, onSelect }: Props): React.ReactElement {
  const [domains, setDomains] = useState<ResearchDomain[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDomains = useCallback(async () => {
    setLoading(true);
    try {
      const list = await hubRequest<ResearchDomain[]>('discovery.listDomains', undefined, 8000);
      setDomains(Array.isArray(list) ? list : []);
    } catch {
      setDomains([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchDomains(); }, [fetchDomains]);

  return (
    <>
      <div className="sb-head">
        <h3>{getString('hub-sidebar-topic')}</h3>
        <button className="sb-refresh" aria-label={getString('btn-refresh')} title={getString('btn-refresh')} onClick={fetchDomains}>↻</button>
      </div>
      <div className="sb-list hub-domain-list">
        {loading ? (
          <div className="leadero-spinner" />
        ) : domains.length === 0 ? (
          <p className="hub-sidebar-todo">{getString('discovery-empty-title')}</p>
        ) : (
          domains.map(d => (
            <div
              key={d.id}
              className={`hub-domain-item${selectedDomainId === d.id ? ' active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(d.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(d.id); } }}
            >
              <span className="hub-domain-name">{d.name || getString('common-untitled')}</span>
              {d.entityCount != null && <span className="hub-domain-count">{d.entityCount}</span>}
            </div>
          ))
        )}
      </div>
    </>
  );
}
