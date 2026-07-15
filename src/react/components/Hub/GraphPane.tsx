/**
 * GraphPane — 图谱功能区主区。
 *
 * 职责：
 * - 图层 toggle（concept/paper/cross），至少保留 1 层
 * - 按 activeLayers 拉取 3 套数据 → adapters 转换 → mergeLayers 合并
 * - 把合并后的 UnifiedGraphData 传给 UnifiedGraphCanvas
 * - 选中节点详情面板（onNodeClick → selectedNodeId）：label/layer/confidence/year
 *   + 流转操作（复制 / 展开 concept 到 paper/cross 图层 / 切到 research 功能区）
 * - loading/empty 状态
 *
 * 数据引用稳定性：data 是 useState（fetchData 里 setData），不在 render 期间内联
 * 产生新对象——UnifiedGraphCanvas 的 simulation effect 依赖 data.nodes/edges 引用稳定。
 *
 * @module react/components/Hub/GraphPane
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getString } from '../../utils/locale';
import { hubRequest } from '../../utils/hubBridge';
import { Icon } from '../../utils/icons';
import UnifiedGraphCanvas from './graph/UnifiedGraphCanvas';
import { GraphFilterDialog } from './graph/GraphFilterDialog';
import { applyGraphFilter, DEFAULT_FILTER, isDefaultFilter, type GraphFilterState } from './graph/graphFilter';
import EmptyState from '../ui/EmptyState';
import ErrorBanner from '../ui/ErrorBanner';
import Button from '../ui/Button';
import {
  brainToUnified,
  paperToUnified,
  domainToUnified,
  mergeLayers,
} from './graph/adapters';
import type {
  GraphLayer,
  UnifiedGraphData,
  UnifiedGraphNode,
} from './graph/unifiedGraphTypes';
import type { HubFunc } from './hubTypes';

// ── Layer config ───────────────────────────────────────────────────

interface LayerConfig {
  key: GraphLayer;
  /** i10n key for the chip label */
  labelKey: string;
  /** CSS color variable for the chip dot — matches nodeRender palette */
  dotVar: string;
}

/**
 * 三图层元信息。dotVar 取 nodeRender 中各 layer 的代表色 token：
 * - concept → --type-theory（concept 节点最鲜明的知识类型色）
 * - paper   → --graph-node-default（P2 paper 统一色）
 * - cross   → --discovery-researcher（cross 最常见实体色）
 */
const LAYERS: LayerConfig[] = [
  { key: 'concept', labelKey: 'hub-graph-layer-concept', dotVar: 'var(--type-theory)' },
  { key: 'paper', labelKey: 'hub-graph-layer-paper', dotVar: 'var(--graph-node-default)' },
  { key: 'cross', labelKey: 'hub-graph-layer-cross', dotVar: 'var(--discovery-researcher)' },
];

// ── Raw payload types（与 adapters 输入对齐） ──────────────────────

interface BrainNetworkGraph {
  nodes: Array<{ id: number; label: string; level?: string; knowledgeType?: string | null; domain?: string | null; confidence?: number }>;
  edges: Array<{ source: number; target: number; type: string; strength?: number }>;
}

interface PaperGraph {
  nodes: Array<{ id: number; title: string; year?: number; citationCount?: number; doi?: string }>;
  edges: Array<{ source: number; target: number; type: string; strength?: number }>;
}

interface EntityGraph {
  nodes: Array<{ id: string; name: string; type?: string; confidence?: number }>;
  edges: Array<{ source: string; target: string; relation_type?: string; type?: string; strength?: number }>;
}

const EMPTY_DATA: UnifiedGraphData = { nodes: [], edges: [] };

// ── Component ──────────────────────────────────────────────────────

interface Props {
  /** 切换 Hub 功能区（「在研究中打开」用）。 */
  onSwitchFunc?: (func: HubFunc) => void;
  /** Hub keep-alive 下当前功能区是否激活（切回时自动刷新数据，避免看到旧图谱）。
   *  独立窗口挂载时缺省 true。 */
  isActive?: boolean;
}

export function GraphPane({ onSwitchFunc, isActive = true }: Props): React.ReactElement {
  const [activeLayers, setActiveLayers] = useState<Set<GraphLayer>>(() => new Set<GraphLayer>(['concept']));
  const [data, setData] = useState<UnifiedGraphData>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  // 图谱过滤（漏斗弹窗触发；切换图层时重置）
  const [filter, setFilter] = useState<GraphFilterState>(DEFAULT_FILTER);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  // 选中节点 id；切换图层/重拉数据后清空（旧 id 可能已不在新图里）。
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [copiedNodeId, setCopiedNodeId] = useState<string | null>(null);
  const [flowFeedback, setFlowFeedback] = useState<{ type: 'success' | 'error'; key: string } | null>(null);
  const [layerErrors, setLayerErrors] = useState<string[]>([]);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Request ID guard：快速 toggle 图层时，旧请求返回不覆盖新数据、
  // 旧请求的 finally 不清掉新请求的 loading。
  const reqIdRef = useRef(0);
  // 时间窗口：最近 N 天建立的节点（concept=来源文章 dateAdded / paper=入库 dateAdded / cross=created_at）
  const RECENT_DAYS = 30;

  const fetchData = useCallback(async () => {
    const myId = ++reqIdRef.current;
    setLayerErrors([]);
    setLoading(true);
    try {
      // 三层并发拉取；单层失败返回 null 不拖垮其他层（per-call catch）。
      const tasks: Promise<UnifiedGraphData | null>[] = [];

      if (activeLayers.has('concept')) {
        tasks.push(
          hubRequest<BrainNetworkGraph>('brain.getNetwork', {
            sinceDays: RECENT_DAYS,
            maxNodes: 30,
          })
            .then(r => r ? brainToUnified(r.nodes ?? [], r.edges ?? []) : null)
            .catch((e: any) => {
              setLayerErrors(prev => [...prev, 'concept']);
              return null;
            })
        );
      }

      if (activeLayers.has('paper')) {
        tasks.push(
          hubRequest<PaperGraph>('citation.buildGraph', {
            sinceDays: RECENT_DAYS,
            maxNodes: 50,
          })
            .then(r => r ? paperToUnified(r.nodes ?? [], r.edges ?? []) : null)
            .catch((e: any) => {
              setLayerErrors(prev => [...prev, 'paper']);
              return null;
            })
        );
      }

      if (activeLayers.has('cross')) {
        tasks.push(
          hubRequest<EntityGraph>('discovery.getEntityGraph', {
            sinceDays: RECENT_DAYS,
            maxNodes: 50,
          })
            .then(r => r ? domainToUnified(r.nodes ?? [], r.edges ?? []) : null)
            .catch((e: any) => {
              setLayerErrors(prev => [...prev, 'cross']);
              return null;
            })
        );
      }

      const results = await Promise.all(tasks);
      if (myId !== reqIdRef.current) return;  // 我已过期，不 setData
      const parts = results.filter((r): r is UnifiedGraphData => r !== null);
      setData(parts.length ? mergeLayers(...parts) : EMPTY_DATA);
    } catch {
      // 外层 catch 兜底同步异常（如 mergeLayers 抛错）；降级为空数据，
      // 由 empty 状态文案给用户可见反馈。
      if (myId !== reqIdRef.current) return;
      setData(EMPTY_DATA);
    } finally {
      // 只最新的请求清 loading，避免旧请求 finally 清掉新请求的 loading。
      if (myId === reqIdRef.current) setLoading(false);
    }
  }, [activeLayers]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // Hub keep-alive：切回图谱功能区时刷新数据（keep-alive 不卸载组件，
  // activeLayers 不变则上面的 effect 不会重新触发，需独立信号）。
  // reqIdRef 守卫保证若用户切走期间数据没变化也不会重复覆盖。
  useEffect(() => {
    if (isActive) void fetchData();
  }, [isActive]);

  // 节点列表变化后清空选中：旧 id 可能不在新图里，避免详情面板悬空。
  // 以 nodes 引用为依赖（fetchData 保证新拓扑产生新数组引用）。
  useEffect(() => {
    setSelectedNodeId(prev => (prev && data.nodes.some(n => n.id === prev) ? prev : null));
  }, [data.nodes]);

  // 复制反馈定时器清理
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // 过滤结果：被 dim 的节点 id / 边索引，传给 UnifiedGraphCanvas 控制透明度
  const { dimmedNodeIds, dimmedEdgeIndices } = useMemo(
    () => applyGraphFilter(data, filter),
    [data, filter],
  );

  const selectedNode = selectedNodeId
    ? data.nodes.find(n => n.id === selectedNodeId) ?? null
    : null;

  // 关联节点：选中节点的邻居（去重，排除自身）
  const relatedNodes = selectedNodeId
    ? [...new Set(
        data.edges
          .filter(e => e.source === selectedNodeId || e.target === selectedNodeId)
          .flatMap(e => (e.source === selectedNodeId ? [e.target] : [e.source]))
      )]
      .map(id => data.nodes.find(n => n.id === id))
      .filter((n): n is UnifiedGraphNode => !!n)
    : [];

  const toggleLayer = useCallback((layer: GraphLayer) => {
    setActiveLayers(prev => {
      // 至少保留 1 层：该层是激活态且是唯一激活层时，不允许关。
      if (prev.has(layer) && prev.size === 1) return prev;
      const next = new Set(prev);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
    // 切换图层时重置过滤（旧条件可能不适用于新图层的数据）
    setFilter({ ...DEFAULT_FILTER });
  }, []);

  const isEmpty = !loading && data.nodes.length === 0;

  return (
    <div className="hub-graph-pane">
      {/* 图层 toggle */}
      <div className="hub-graph-layers" role="group" aria-label={getString('hub-graph-layers')}>
        {LAYERS.map(cfg => {
          const active = activeLayers.has(cfg.key);
          const disabled = active && activeLayers.size === 1;
          return (
            <button
              key={cfg.key}
              type="button"
              className={`hub-graph-layer-chip${active ? ' active' : ''}`}
              aria-pressed={active}
              disabled={disabled}
              onClick={() => toggleLayer(cfg.key)}
            >
              <span className="hub-graph-layer-dot" style={{ '--layer-dot': cfg.dotVar } as React.CSSProperties} />
              {getString(cfg.labelKey)}
            </button>
          );
        })}
        <button
          type="button"
          className={`hub-graph-filter-btn${!isDefaultFilter(filter) ? ' has-filter' : ''}`}
          aria-label={getString('hub-graph-filter-title')}
          aria-pressed={filterDialogOpen}
          onClick={() => setFilterDialogOpen(true)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
          </svg>
        </button>
        <button
          type="button"
          className="hub-graph-filter-btn"
          aria-label={getString('btn-refresh')}
          disabled={loading}
          onClick={() => void fetchData()}
        >
          <Icon name="refresh" size={16} />
        </button>
      </div>

      {layerErrors.length > 0 && (
        <div className="hub-graph-layer-errors">
          {layerErrors.map(layer => (
            <ErrorBanner
              key={layer}
              message={getString('hub-graph-layer-load-failed', { args: { layer: getString('hub-graph-layer-' + layer) } })}
              onDismiss={() => setLayerErrors(prev => prev.filter(l => l !== layer))}
            />
          ))}
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => void fetchData()}
              >
                {getString('btn-retry')}
              </Button>
        </div>
      )}

      {/* 三栏：左（节点信息+关联）| 中（Canvas）| 右（详情+操作） */}
      <div className="hub-graph-body">
        {/* 左侧：节点信息面板（默认隐藏，选中节点后滑入） */}
        <div className={`hub-graph-node-info${selectedNodeId ? ' visible' : ''}`}>
          {selectedNode && (
            <>
              <div className="hub-graph-info-header">
                <span className="hub-graph-info-label">{selectedNode.label}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  onClick={() => setSelectedNodeId(null)}
                  aria-label={getString('hub-graph-info-close')}
                >×</Button>
              </div>
              <div className="hub-graph-info-meta">
                <span>{getString('hub-graph-layer-' + selectedNode.layer)}</span>
                {selectedNode.confidence != null && (
                  <span>{Math.round(selectedNode.confidence * 100)}%</span>
                )}
                {selectedNode.year != null && <span>{selectedNode.year}</span>}
              </div>
              {relatedNodes.length > 0 && (
                <div className="hub-graph-info-related">
                  <h4>{getString('hub-graph-info-related-nodes')}</h4>
                  <div className="hub-graph-info-related-list">
                    {relatedNodes.map(n => (
                      <button
                        type="button"
                        key={n.id}
                        className={`hub-graph-info-related-item${n.id === selectedNodeId ? ' active' : ''}`}
                        onClick={() => { setSelectedNodeId(n.id); setFlowFeedback(null); }}
                      >
                        {n.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* 中间：Canvas 区 */}
        <div className="hub-graph-canvas-wrap">
          {loading && (
            <div className="hub-graph-loading">
              <div className="leadero-spinner" />
              {getString('hub-graph-loading')}
            </div>
          )}
          {!loading && (
            <UnifiedGraphCanvas
              data={data}
              onNodeClick={n => { setSelectedNodeId(n.id); setFlowFeedback(null); }}
              dimmedNodeIds={dimmedNodeIds}
              dimmedEdgeIndices={dimmedEdgeIndices}
            />
          )}
          {isEmpty && (
            <div className="hub-graph-empty">
              <EmptyState
                icon={<Icon name="shareNetwork" size={24} />}
                title={getString('hub-graph-empty')}
                desc={getString('hub-graph-empty-desc')}
              >
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => onSwitchFunc?.('brain')}
                >
                  {getString('hub-graph-empty-cta')}
                </Button>
              </EmptyState>
            </div>
          )}
        </div>

        {/* 右侧：详情面板（选中节点信息 + 流转操作），未选中时折叠不占空间 */}
        <div className={`hub-graph-detail${selectedNode ? ' has-selection' : ''}`}>
          {selectedNode ? (
            <>
              <div className="hub-graph-detail-header">
                <span className="hub-graph-detail-label">{selectedNode.label}</span>
                <span className="hub-graph-detail-layer">
                  {getString('hub-graph-layer-' + selectedNode.layer)}
                </span>
                {/* 窄屏浮层抽屉的关闭按钮（≤1024px 显示），点击清空选中 = 关闭浮层让出 canvas */}
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  className="hub-graph-detail-close"
                  onClick={() => setSelectedNodeId(null)}
                  aria-label={getString('hub-graph-info-close')}
                >×</Button>
              </div>
              <div className="hub-graph-detail-meta">
                {selectedNode.confidence != null && (
                  <span>{getString('hub-graph-detail-confidence')}: {Math.round(selectedNode.confidence * 100)}%</span>
                )}
                {selectedNode.year != null && <span>{selectedNode.year}</span>}
              </div>
              <div className="hub-graph-detail-actions">
                <button
                  type="button"
                  className="hub-flow-btn"
                  onClick={() => {
                    void navigator.clipboard.writeText(selectedNode.label).then(() => {
                      setCopiedNodeId(selectedNode.id);
                      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                      copyTimerRef.current = setTimeout(() => setCopiedNodeId(null), 1500);
                    }).catch(() => {
                      setCopiedNodeId(null);
                      setFlowFeedback({ type: 'error', key: 'hub-flow-failed' });
                    });
                  }}
                >
                  <Icon name="copy" size={14} />
                  {copiedNodeId === selectedNode.id ? getString('research-copy-success') : getString('hub-flow-copy')}
                </button>
                {selectedNode.layer === 'concept' && (
                  <button
                    type="button"
                    className="hub-flow-btn"
                    onClick={() => setActiveLayers(prev => new Set(prev).add('paper'))}
                  >
                    <Icon name="fileText" size={14} />
                    {getString('hub-flow-related-papers')}
                  </button>
                )}
                {selectedNode.layer === 'concept' && (
                  <button
                    type="button"
                    className="hub-flow-btn"
                    onClick={() => setActiveLayers(prev => new Set(prev).add('cross'))}
                  >
                    <Icon name="shareNetwork" size={14} />
                    {getString('hub-flow-cross-entities')}
                  </button>
                )}
                <button
                  type="button"
                  className="hub-flow-btn"
                  onClick={() => onSwitchFunc?.('research')}
                >
                  <Icon name="flask" size={14} />
                  {getString('hub-flow-open-in-research')}
                </button>
                <button
                  type="button"
                  className="hub-flow-btn"
                  onClick={() => {
                    setFlowFeedback(null);
                    void hubRequest('discovery.createDomain', {
                      name: selectedNode.label,
                      seedKeywords: [selectedNode.label],
                      scope: selectedNode.layer,
                    })
                      .then(() => setFlowFeedback({ type: 'success', key: 'hub-flow-add-tracking-done' }))
                      .catch(() => setFlowFeedback({ type: 'error', key: 'hub-flow-failed' }));
                  }}
                >
                  <Icon name="rss" size={14} />
                  {getString('hub-flow-add-tracking')}
                </button>
                <button
                  type="button"
                  className="hub-flow-btn"
                  onClick={() => {
                    setFlowFeedback(null);
                    void hubRequest('chat.open').catch(() => setFlowFeedback({ type: 'error', key: 'hub-flow-failed' }));
                  }}
                >
                  <Icon name="chatBubble" size={14} />
                  {getString('hub-flow-start-chat')}
                </button>
              </div>
              {flowFeedback && (
                <div className={`hub-flow-feedback hub-flow-feedback-${flowFeedback.type}`}>
                  {getString(flowFeedback.key)}
                </div>
              )}
            </>
          ) : (
            <p className="hub-graph-detail-pending">{getString('hub-graph-detail-pending')}</p>
          )}
        </div>
      </div>

      <GraphFilterDialog
        open={filterDialogOpen}
        data={data}
        activeLayers={activeLayers}
        filter={filter}
        onFilterChange={setFilter}
        onClose={() => setFilterDialogOpen(false)}
      />
    </div>
  );
}
