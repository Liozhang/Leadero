/**
 * GraphPane — 图谱功能区主区。
 *
 * 职责：
 * - 图层 toggle（concept/paper/cross），至少保留 1 层
 * - 按 activeLayers 拉取 3 套数据 → adapters 转换 → mergeLayers 合并
 * - 把合并后的 UnifiedGraphData 传给 UnifiedGraphCanvas
 * - 详情面板占位（P2b 接入选中节点详情）
 * - loading/empty 状态
 *
 * 数据引用稳定性：data 是 useState（fetchData 里 setData），不在 render 期间内联
 * 产生新对象——UnifiedGraphCanvas 的 simulation effect 依赖 data.nodes/edges 引用稳定。
 *
 * @module react/components/Hub/GraphPane
 */

import React, { useCallback, useEffect, useState } from 'react';
import { getString } from '../../utils/locale';
import { hubRequest } from '../../utils/hubBridge';
import UnifiedGraphCanvas from './graph/UnifiedGraphCanvas';
import {
  brainToUnified,
  paperToUnified,
  domainToUnified,
  mergeLayers,
} from './graph/adapters';
import type {
  GraphLayer,
  UnifiedGraphData,
} from './graph/unifiedGraphTypes';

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
  /** 当前 domain id；cross 层用它拉 discovery 实体图。 */
  domainId: string;
}

export function GraphPane({ domainId }: Props): React.ReactElement {
  const [activeLayers, setActiveLayers] = useState<Set<GraphLayer>>(() => new Set<GraphLayer>(['concept']));
  const [data, setData] = useState<UnifiedGraphData>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const parts: UnifiedGraphData[] = [];

      if (activeLayers.has('concept')) {
        const r = await hubRequest<BrainNetworkGraph>('brain.getNetwork', {
          seedConcepts: [],
          depth: 2,
          maxNodes: 30,
        });
        if (r) {
          parts.push(brainToUnified(r.nodes ?? [], r.edges ?? []));
        }
      }

      if (activeLayers.has('paper')) {
        // P2b 从 domain 取 seedItem；P2 用 null 占位（builder 返回空图）。
        const r = await hubRequest<PaperGraph>('citation.buildGraph', {
          itemId: null,
          depth: 2,
        });
        if (r) {
          parts.push(paperToUnified(r.nodes ?? [], r.edges ?? []));
        }
      }

      if (activeLayers.has('cross')) {
        const r = await hubRequest<EntityGraph>('discovery.getEntityGraph', {
          domainId,
        });
        if (r) {
          parts.push(domainToUnified(r.nodes ?? [], r.edges ?? []));
        }
      }

      setData(parts.length ? mergeLayers(...parts) : EMPTY_DATA);
    } catch {
      // catch 不能静默：降级为空数据，由 empty 状态文案给用户可见反馈。
      setData(EMPTY_DATA);
    }
    setLoading(false);
  }, [activeLayers, domainId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const toggleLayer = useCallback((layer: GraphLayer) => {
    setActiveLayers(prev => {
      // 至少保留 1 层：该层是激活态且是唯一激活层时，不允许关。
      if (prev.has(layer) && prev.size === 1) return prev;
      const next = new Set(prev);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  }, []);

  const isEmpty = !loading && data.nodes.length === 0;

  return (
    <div className="hub-graph-pane">
      {/* 图层 toggle */}
      <div className="hub-graph-layers" role="group" aria-label="Graph layers">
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
      </div>

      {/* Canvas 区 */}
      <div className="hub-graph-canvas-wrap">
        {loading && (
          <div className="hub-graph-loading">{getString('hub-graph-loading')}</div>
        )}
        {!loading && (
          <UnifiedGraphCanvas data={data} />
        )}
        {isEmpty && (
          <div className="hub-graph-empty">{getString('hub-graph-empty')}</div>
        )}
      </div>

      {/* 详情面板占位（P2b 接入选中节点详情） */}
      <div className="hub-graph-detail">
        <p className="hub-graph-detail-pending">{getString('hub-graph-detail-pending')}</p>
      </div>
    </div>
  );
}
