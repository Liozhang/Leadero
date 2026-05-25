import React, { useState, useEffect, useCallback } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';

type ViewType = 'overview' | 'concepts' | 'network' | 'content' | 'digest';

interface BrainStats {
  totalKnowledge: number;
  totalRelations: number;
  processedItems: number;
  totalLibraryItems: number;
  recentNew: number;
  byDomain: Record<string, number>;
  byLevel: Record<string, number>;
}

const bridge = (): PostMessageBridge => (window as any).__bridge;

/** Unwrap bridge response: { success, data } → data, or null on failure */
async function brainRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  try {
    const res = await bridge().request<{ success?: boolean; data?: T; error?: string }>(method, payload);
    if (res?.success && res.data != null) return res.data;
  } catch { /* ignore */ }
  return null;
}

const NAV_ITEMS: { id: ViewType; icon: string; label: string }[] = [
  { id: 'overview', icon: '📊', label: '概览' },
  { id: 'concepts', icon: '💡', label: '概念浏览' },
  { id: 'network', icon: '🔗', label: '知识图谱' },
  { id: 'content', icon: '📁', label: '内容管理' },
  { id: 'digest', icon: '📝', label: '学术摘要' },
];

export function BrainDashboard(): React.ReactElement {
  const [view, setView] = useState<ViewType>('overview');
  const [stats, setStats] = useState<BrainStats | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    const result = await brainRequest<BrainStats>('brain.getStats');
    if (result) setStats(result);
    setLoading(false);
  }, []);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  return (
    <div className="brain-dashboard">
      <nav className="brain-nav">
        <div className="brain-nav-header">Academic Brain</div>
        {NAV_ITEMS.map(item => (
          <button
            key={item.id}
            className={`brain-nav-item ${view === item.id ? 'active' : ''}`}
            onClick={() => setView(item.id)}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
        <div className="brain-nav-spacer" />
        {stats && (
          <div className="brain-nav-stats">
            {stats.totalKnowledge} 概念 · {stats.totalRelations} 关系 · {Object.keys(stats.byDomain).length} 领域
          </div>
        )}
      </nav>

      <main className="brain-content">
        {loading ? (
          <div className="brain-empty">
            <div className="brain-spinner" />
            <div style={{ marginTop: 12 }}>加载中...</div>
          </div>
        ) : (
          <>
            {view === 'overview' && <BrainOverview stats={stats} onNavigate={setView} />}
            {view === 'concepts' && <BrainConceptBrowser />}
            {view === 'network' && <BrainNetworkGraph />}
            {view === 'content' && <BrainContentManager onRefresh={fetchStats} />}
            {view === 'digest' && <BrainDigestView />}
          </>
        )}
      </main>
    </div>
  );
}

/* ── Overview ── */
function BrainOverview({ stats, onNavigate }: {
  stats: BrainStats | null;
  onNavigate: (v: ViewType) => void;
}): React.ReactElement {
  const s = stats ?? { totalKnowledge: 0, totalRelations: 0, processedItems: 0, totalLibraryItems: 0, recentNew: 0, byDomain: {}, byLevel: {} };
  const l3plus = (s.byLevel?.L3 || 0) + (s.byLevel?.L4 || 0) + (s.byLevel?.L5 || 0);
  const pct = s.totalKnowledge > 0 ? Math.round((l3plus / s.totalKnowledge) * 100) : 0;
  const domainCount = Object.keys(s.byDomain || {}).length;

  return (
    <>
      <div className="brain-content-header">
        <h2>学术脑概览</h2>
        <p>从你的文库中自动提取的可迁移学术知识</p>
      </div>

      <div className="brain-stats-grid">
        <div className="brain-stat-card">
          <span className="stat-label">总概念</span>
          <span className="stat-value">{s.totalKnowledge}</span>
          <span className="stat-sub">最近新增 {s.recentNew} 个</span>
        </div>
        <div className="brain-stat-card">
          <span className="stat-label">知识关系</span>
          <span className="stat-value">{s.totalRelations}</span>
          <span className="stat-sub">连接 {domainCount} 个领域</span>
        </div>
        <div className="brain-stat-card">
          <span className="stat-label">已处理文献</span>
          <span className="stat-value">{s.processedItems}</span>
          <span className="stat-sub">共 {s.totalLibraryItems} 篇</span>
        </div>
        <div className="brain-stat-card">
          <span className="stat-label">高抽象知识</span>
          <span className="stat-value">{l3plus}</span>
          <span className="stat-sub">L3+ 占比 {pct}%</span>
        </div>
      </div>

      <div className="brain-progress-section">
        <div className="brain-progress-label">
          <span>知识层级分布</span>
          <span>L3+ 占比 {pct}%</span>
        </div>
        <div className="brain-progress-bar">
          <div className="brain-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="brain-activity-section">
        <h3>最近提取</h3>
        <BrainRecentActivity />
      </div>

      <div style={{ marginTop: 24 }}>
        <button className="brain-btn brain-btn-primary" onClick={() => onNavigate('concepts')}>
          浏览所有概念
        </button>
      </div>
    </>
  );
}

function BrainRecentActivity(): React.ReactElement {
  const [concepts, setConcepts] = useState<any[]>([]);
  useEffect(() => {
    (async () => {
      const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
        query: '',
        filters: {},
        page: 1,
        pageSize: 8,
      });
      if (result?.items) setConcepts(result.items);
    })();
  }, []);

  if (concepts.length === 0) {
    return <div className="brain-empty-desc">暂无知识提取记录</div>;
  }

  return (
    <div className="brain-activity-list">
      {concepts.map(c => (
        <div key={c.id} className="brain-activity-item">
          <div className={`brain-activity-dot level-${c.level || 'L3'}`} />
          <span className="brain-activity-concept">{c.concept}</span>
          <span className="brain-activity-domain">{c.domain || '—'}</span>
          <span className="brain-activity-time">
            {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ── Concept Browser ── */
function BrainConceptBrowser(): React.ReactElement {
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<any[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [excludeTarget, setExcludeTarget] = useState<any>(null);
  const pageSize = 12;

  const search = useCallback(async (q: string, d: string, p: number) => {
    const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
      query: q,
      filters: d ? { domain: d } : {},
      page: p,
      pageSize,
    });
    if (result) {
      setItems(result.items || []);
      setTotal(result.total || 0);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const d = await brainRequest<any[]>('brain.getAllDomains');
      if (Array.isArray(d)) setDomains(d.map((x: any) => x.domain || x));
    })();
  }, []);

  useEffect(() => { search(query, domain, page); }, [query, domain, page, search]);

  const totalPages = Math.ceil(total / pageSize);
  const LEVEL_NAMES: Record<string, string> = {
    L1: '实现细节', L2: '具体方法', L3: '方法论', L4: '理论框架', L5: '元范式',
  };

  const handleExclude = async (addToExclusion: boolean) => {
    if (!excludeTarget) return;
    const res = await brainRequest<{ success: boolean }>('brain.excludeConcept', {
      conceptId: excludeTarget.id,
      addToExclusion,
    });
    if (res) {
      setExcludeTarget(null);
      search(query, domain, page);
    }
  };

  return (
    <>
      <div className="brain-content-header">
        <h2>概念浏览</h2>
        <p>搜索和浏览已提取的学术概念</p>
      </div>

      <div className="brain-search-bar">
        <input
          className="brain-search-input"
          placeholder="搜索概念..."
          value={query}
          onChange={e => { setQuery(e.target.value); setPage(1); }}
        />
        <select
          className="brain-filter-select"
          value={domain}
          onChange={e => { setDomain(e.target.value); setPage(1); }}
        >
          <option value="">全部领域</option>
          {domains.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {items.length === 0 ? (
        <div className="brain-empty">
          <div className="brain-empty-icon">💡</div>
          <div className="brain-empty-title">暂无概念</div>
          <div className="brain-empty-desc">在对话中使用"提取论文知识"或让 Agent 自动学习来积累学术概念</div>
        </div>
      ) : (
        <div className="brain-concept-grid">
          {items.map(c => (
            <div key={c.id} className="brain-concept-card">
              <div className="brain-concept-header">
                <span className="brain-concept-name">{c.concept}</span>
                <span className={`brain-concept-level ${c.level || 'L3'}`}>
                  {c.level || 'L3'} · {LEVEL_NAMES[c.level || 'L3'] || ''}
                </span>
              </div>
              {c.description && <div className="brain-concept-desc">{c.description}</div>}
              <div className="brain-concept-meta">
                {c.domain && <span className="brain-concept-domain">{c.domain}</span>}
                {c.confidence != null && (
                  <span className="brain-concept-confidence">
                    置信度 {(c.confidence * 100).toFixed(0)}%
                  </span>
                )}
                {c.sourceTitle && (
                  <span className="brain-concept-source">来源: {c.sourceTitle}</span>
                )}
              </div>
              <div className="brain-concept-actions">
                <button
                  className="brain-btn brain-btn-danger"
                  onClick={() => setExcludeTarget(c)}
                >
                  不关注
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="brain-pagination">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一页</button>
          <span className="brain-pagination-info">{page} / {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>下一页</button>
        </div>
      )}

      {excludeTarget && (
        <div className="brain-dialog-overlay" onClick={() => setExcludeTarget(null)}>
          <div className="brain-dialog" onClick={e => e.stopPropagation()}>
            <h3>不关注此概念</h3>
            <p>确定要移除「{excludeTarget.concept}」吗？移除后可重新通过论文提取。</p>
            <label className="brain-checkbox-label">
              <input type="checkbox" id="brain-exclude-add" defaultChecked />
              同时加入排除列表，避免未来自动提取
            </label>
            <div className="brain-dialog-actions">
              <button className="brain-btn" onClick={() => setExcludeTarget(null)}>取消</button>
              <button
                className="brain-btn brain-btn-danger"
                onClick={() => {
                  const el = document.getElementById('brain-exclude-add') as HTMLInputElement;
                  handleExclude(el?.checked ?? false);
                }}
              >
                确认移除
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ── Network Graph ── */
function BrainNetworkGraph(): React.ReactElement {
  const [mermaidSrc, setMermaidSrc] = useState('');
  const [loading, setLoading] = useState(false);
  const [topConcepts, setTopConcepts] = useState<any[]>([]);
  const [selectedSeeds, setSelectedSeeds] = useState<string[]>([]);

  useEffect(() => {
    (async () => {
      const result = await brainRequest<any[]>('brain.getTopConcepts', { limit: 15 });
      if (Array.isArray(result)) setTopConcepts(result);
    })();
  }, []);

  const buildGraph = async () => {
    if (selectedSeeds.length === 0 && topConcepts.length === 0) return;
    setLoading(true);
    try {
      const seeds = selectedSeeds.length > 0
        ? selectedSeeds
        : topConcepts.slice(0, 5).map((c: any) => c.concept);
      const result = await brainRequest<{ nodes: any[]; edges: any[] }>('brain.getNetwork', {
        seedConcepts: seeds,
        depth: 2,
        maxNodes: 25,
      });
      if (result?.nodes && result.nodes.length > 0) {
        // Convert { nodes, edges } to Mermaid graph LR syntax
        const nodeMap = new Map<number, string>();
        const lines: string[] = ['graph LR'];
        for (const n of result.nodes) {
          const safeId = `N${n.id}`;
          nodeMap.set(n.id, safeId);
          const label = (n.label || '').replace(/[[\]"]/g, '').slice(0, 30);
          lines.push(`  ${safeId}["${label}"]`);
        }
        const edgeStyles: Record<string, string> = {
          related_to: '---', extends: '-->', contradicts: '-.->', uses: '==>',
          alternative_to: '-.->', prerequisite: '-->',
        };
        for (const e of result.edges) {
          const src = nodeMap.get(e.source);
          const tgt = nodeMap.get(e.target);
          if (src && tgt) {
            const arrow = edgeStyles[e.type] || '---';
            lines.push(`  ${src} ${arrow} ${tgt}`);
          }
        }
        setMermaidSrc(lines.join('\n'));
      }
    } catch { /* ignore */ }
    setLoading(false);
  };

  const toggleSeed = (concept: string) => {
    setSelectedSeeds(prev =>
      prev.includes(concept)
        ? prev.filter(s => s !== concept)
        : [...prev, concept]
    );
  };

  return (
    <>
      <div className="brain-content-header">
        <h2>知识图谱</h2>
        <p>可视化概念之间的关系网络</p>
      </div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 13, color: 'var(--fill-secondary, #666)', marginBottom: 8 }}>
          选择种子概念（留空则使用 Top 5）：
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {topConcepts.map((c: any) => (
            <button
              key={c.concept}
              className={`brain-btn ${selectedSeeds.includes(c.concept) ? 'brain-btn-primary' : ''}`}
              onClick={() => toggleSeed(c.concept)}
            >
              {c.concept}
            </button>
          ))}
        </div>
      </div>

      <div className="brain-graph-toolbar">
        <button className="brain-btn brain-btn-primary" onClick={buildGraph} disabled={loading}>
          {loading ? '生成中...' : '生成图谱'}
        </button>
      </div>

      {mermaidSrc ? (
        <div className="brain-graph-container">
          <MermaidRenderer src={mermaidSrc} />
        </div>
      ) : (
        <div className="brain-empty">
          <div className="brain-empty-icon">🔗</div>
          <div className="brain-empty-title">选择概念并生成图谱</div>
          <div className="brain-empty-desc">图谱将展示概念之间的关系、延伸和依赖</div>
        </div>
      )}
    </>
  );
}

function MermaidRenderer({ src }: { src: string }): React.ReactElement {
  const [svg, setSvg] = useState<string>('');

  useEffect(() => {
    (async () => {
      try {
        if (typeof (window as any).mermaid !== 'undefined') {
          const { svg: rendered } = await (window as any).mermaid.render(
            `brain-graph-${Date.now()}`, src,
          );
          setSvg(rendered);
        }
      } catch {
        const escaped = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        setSvg(`<pre style="padding:20px;color:#666;font-size:12px;">${escaped}</pre>`);
      }
    })();
  }, [src]);

  return (
    <div className="brain-graph-mermaid" dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

/* ── Content Manager ── */
function BrainContentManager({ onRefresh }: { onRefresh: () => void }): React.ReactElement {
  const [items, setItems] = useState<any[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  const load = useCallback(async (p: number) => {
    const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
      query: '',
      filters: {},
      page: p,
      pageSize,
    });
    if (result) {
      setItems(result.items || []);
      setTotal(result.total || 0);
    }
  }, []);

  useEffect(() => { load(page); }, [page, load]);

  const toggleSelect = (id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === items.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map(i => i.id)));
    }
  };

  const deleteSelected = async () => {
    if (selected.size === 0) return;
    const res = await brainRequest<{ success: boolean }>('brain.deleteKnowledge', { ids: Array.from(selected) });
    if (res) {
      setSelected(new Set());
      load(page);
      onRefresh();
    }
  };

  const exportSelected = async () => {
    const ids = selected.size > 0 ? Array.from(selected) : undefined;
    const result = await brainRequest<any>('brain.exportKnowledge', {
      ids,
      format: 'json',
    });
    if (result) {
      const dataStr = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `brain-export-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const totalPages = Math.ceil(total / pageSize);

  return (
    <>
      <div className="brain-content-header">
        <h2>内容管理</h2>
        <p>管理和导出你的学术知识库</p>
      </div>

      <div className="brain-cm-toolbar">
        <label className="brain-checkbox-label">
          <input
            type="checkbox"
            checked={selected.size === items.length && items.length > 0}
            onChange={toggleAll}
          />
          全选
        </label>
        <button className="brain-btn brain-btn-danger" onClick={deleteSelected} disabled={selected.size === 0}>
          删除选中 ({selected.size})
        </button>
        <button className="brain-btn" onClick={exportSelected}>
          导出 {selected.size > 0 ? `(${selected.size})` : '(全部)'}
        </button>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--fill-tertiary, #999)' }}>共 {total} 条</span>
      </div>

      <div className="brain-cm-list">
        {items.map(c => (
          <div
            key={c.id}
            className={`brain-cm-row ${selected.has(c.id) ? 'selected' : ''}`}
            onClick={() => toggleSelect(c.id)}
          >
            <input
              type="checkbox"
              checked={selected.has(c.id)}
              onChange={() => toggleSelect(c.id)}
              onClick={e => e.stopPropagation()}
            />
            <span className="cm-name">{c.concept}</span>
            <span className="cm-domain">{c.domain || '—'}</span>
            <span className="cm-level">{c.level || 'L3'}</span>
          </div>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="brain-pagination">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一页</button>
          <span className="brain-pagination-info">{page} / {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>下一页</button>
        </div>
      )}
    </>
  );
}

/* ── Digest View ── */
function BrainDigestView(): React.ReactElement {
  const [digestType, setDigestType] = useState<string>('weekly');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    setLoading(true);
    setContent('');
    try {
      // Use search to get recent concepts, then format as digest
      const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
        query: '',
        filters: {},
        page: 1,
        pageSize: 30,
      });
      if (result?.items) {
        const items = result.items as any[];
        const byLevel = items.reduce((acc: Record<string, any[]>, c: any) => {
          const lv = c.level || 'L3';
          if (!acc[lv]) acc[lv] = [];
          acc[lv].push(c);
          return acc;
        }, {});

        let text = '';
        if (digestType === 'weekly') {
          text += `# 学术知识周报\n\n`;
          text += `## 概览\n共 ${result.total} 个概念，本次展示 ${items.length} 个。\n\n`;
        } else {
          text += `# 学术知识总览\n\n`;
        }

        for (const [level, concepts] of Object.entries(byLevel)) {
          const LEVEL_NAMES: Record<string, string> = {
            L2: '具体方法', L3: '方法论', L4: '理论框架', L5: '元范式',
          };
          text += `## ${LEVEL_NAMES[level] || level} (${concepts.length})\n\n`;
          for (const c of concepts) {
            text += `### ${c.concept}\n`;
            if (c.description) text += `${c.description}\n`;
            if (c.domain) text += `领域: ${c.domain}\n`;
            text += '\n';
          }
        }
        setContent(text);
      }
    } catch { /* ignore */ }
    setLoading(false);
  };

  const DIGEST_OPTIONS = [
    { id: 'weekly', label: '周报' },
    { id: 'domain_overview', label: '领域总览' },
    { id: 'concept_map', label: '概念地图' },
  ];

  return (
    <>
      <div className="brain-content-header">
        <h2>学术摘要</h2>
        <p>生成你学术知识库的综述报告</p>
      </div>

      <div className="brain-digest-options">
        {DIGEST_OPTIONS.map(opt => (
          <button
            key={opt.id}
            className={`brain-btn ${digestType === opt.id ? 'brain-btn-primary' : ''}`}
            onClick={() => setDigestType(opt.id)}
          >
            {opt.label}
          </button>
        ))}
        <button className="brain-btn brain-btn-primary" onClick={generate} disabled={loading}>
          {loading ? '生成中...' : '生成摘要'}
        </button>
      </div>

      {loading ? (
        <div className="brain-digest-loading"><div className="brain-spinner" /></div>
      ) : content ? (
        <div className="brain-digest-content">{content}</div>
      ) : (
        <div className="brain-empty">
          <div className="brain-empty-icon">📝</div>
          <div className="brain-empty-title">选择类型并生成摘要</div>
          <div className="brain-empty-desc">基于你积累的学术概念自动生成综述</div>
        </div>
      )}
    </>
  );
}
