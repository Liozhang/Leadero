/**
 * 节点/边渲染策略——按 GraphLayer 选形状/颜色 + 动态大小 + 边粗细。
 *
 * 数据→视觉编码（编码通道分配原则：各通道属不同视觉维度，不互相干扰）：
 *
 *   节点大小（size）
 *     • concept  → confidence 线性映射 [R_MIN, R_MAX]px
 *     • paper    → citationCount 对数映射 [R_MIN, R_MAX]px（log10）
 *     • cross    → confidence 线性映射 [R_MIN, R_MAX]px
 *
 *   边粗细（strokeWidth）
 *     • strength [0, 1] 线性映射 [EDGE_STROKE_MIN, EDGE_STROKE_MAX]px
 *
 * 碰撞半径 = clamp(节点半径 × 1.25, COLLIDE_R_MIN, COLLIDE_R_MAX)
 *   • 按节点比例给 padding（25%），保证不同大小节点间视觉间距一致
 *   • 全局上下界防止极端数据导致布局崩坏
 *
 * 所有颜色/尺寸用 leadero token（leadero-tokens.css），暗色自动跟随。
 */

import type { GraphLayer, UnifiedGraphNode, UnifiedGraphEdge } from './unifiedGraphTypes';
import { getString } from '../../../utils/locale';

// ── 节点大小（半径 px）────────────────────────────────────────────

/** concept 半径范围，confidence [0,1] 线性映射 */
const CONCEPT_R_MIN = 12;
const CONCEPT_R_MAX = 20;

/** paper 半径范围，citationCount 对数映射 */
const PAPER_R_MIN = 12;
const PAPER_R_MAX = 18;

/** cross 半径范围，confidence [0,1] 线性映射 */
const CROSS_R_MIN = 10;
const CROSS_R_MAX = 18;

/** 节点形状：concept=circle，paper=rect，cross=diamond */
export type NodeShape = 'circle' | 'rect' | 'diamond';

/** 按 layer 选节点形状 */
export function getNodeShape(layer: GraphLayer): NodeShape {
  switch (layer) {
    case 'concept': return 'circle';
    case 'paper':   return 'rect';
    case 'cross':   return 'diamond';
  }
}

/**
 * 动态节点半径——按 layer + 数据属性映射。
 *
 *   concept  confidence [0,1] → [12, 20]px
 *   paper    citationCount     → log10 映射 [12, 18]px
 *   cross    confidence [0,1] → [10, 18]px
 *
 * confidence 经 clamp 到 [0,1]——后端无 CHECK 约束，AI 可能输出越界值。
 */
export function getNodeRadius(node: UnifiedGraphNode): number {
  switch (node.layer) {
    case 'concept': {
      const c = Math.max(0, Math.min(1, node.confidence ?? 0));
      return CONCEPT_R_MIN + c * (CONCEPT_R_MAX - CONCEPT_R_MIN);
    }
    case 'paper': {
      const cc = node.citationCount ?? 0;
      // log10(cc+1) 映射到 [0, 1]，再缩放到半径范围
      const t = Math.min(Math.log10(Math.max(cc, 0) + 1) / 3, 1); // 3 ≈ log10(1000)
      return PAPER_R_MIN + t * (PAPER_R_MAX - PAPER_R_MIN);
    }
    case 'cross': {
      const c = Math.max(0, Math.min(1, node.confidence ?? 0));
      return CROSS_R_MIN + c * (CROSS_R_MAX - CROSS_R_MIN);
    }
  }
}

// ── 节点颜色 ──────────────────────────────────────────────────────

/** 按 layer + 节点属性选颜色 CSS 变量 */
export function getNodeColorVar(node: UnifiedGraphNode): string {
  switch (node.layer) {
    case 'concept':
      return conceptColorVar(node);
    case 'paper':
      // P2 简化：年份梯度 P2b 再做，先用结构默认色
      return 'var(--graph-node-default)';
    case 'cross':
      return entityTypeColorVar(node.entityType);
  }
}

/** concept 颜色：knowledgeType 优先，否则 level，否则 default */
function conceptColorVar(node: UnifiedGraphNode): string {
  const kt = knowledgeTypeColorVar(node.knowledgeType);
  if (kt) return kt;
  return levelColorVar(node.level);
}

/** Brain knowledgeType → --type-*（无 kt 时返回 null 走 level） */
function knowledgeTypeColorVar(kt?: string): string | null {
  switch (kt) {
    case 'method':  return 'var(--type-method)';
    case 'theory':  return 'var(--type-theory)';
    case 'fact':    return 'var(--type-fact)';
    case 'metric':  return 'var(--type-metric)';
    case 'problem': return 'var(--type-problem)';
    case 'tool':    return 'var(--type-tool)';
    default:        return null;
  }
}

/** Brain level → --level-L*（与 ForceGraph 一致，--level-L1 别名指向 --color-level-L1） */
function levelColorVar(level?: string): string {
  switch (level) {
    case 'L1': return 'var(--level-L1)';
    case 'L2': return 'var(--level-L2)';
    case 'L3': return 'var(--level-L3)';
    case 'L4': return 'var(--level-L4)';
    case 'L5': return 'var(--level-L5)';
    default:   return 'var(--graph-node-default)';
  }
}

/**
 * Discovery entityType → --discovery-{kebab-case}。
 * 完整覆盖 constants.ts ENTITY_TYPES 的 15 种；unknown 走 --discovery-node-default。
 */
function entityTypeColorVar(et?: string): string {
  switch (et) {
    case 'researcher':         return 'var(--discovery-researcher)';
    case 'journal':            return 'var(--discovery-journal)';
    case 'technology':         return 'var(--discovery-technology)';
    case 'lab':                return 'var(--discovery-lab)';
    case 'institution':        return 'var(--discovery-institution)';
    case 'company':            return 'var(--discovery-company)';
    case 'conference':         return 'var(--discovery-conference)';
    case 'funding_agency':     return 'var(--discovery-funding-agency)';
    case 'dataset':            return 'var(--discovery-dataset)';
    case 'opensource_project': return 'var(--discovery-opensource-project)';
    case 'key_paper':          return 'var(--discovery-key-paper)';
    case 'patent':             return 'var(--discovery-patent)';
    case 'standard':           return 'var(--discovery-standard)';
    case 'regulation':         return 'var(--discovery-regulation)';
    case 'grant':              return 'var(--discovery-grant)';
    default:                   return 'var(--discovery-node-default)';
  }
}

// ── 碰撞半径 ──────────────────────────────────────────────────────

/** 碰撞半径 = 节点半径 × 比例因子，clamp 到安全区间 */
const COLLIDE_SCALE = 1.25;
const COLLIDE_R_MIN = 12;
const COLLIDE_R_MAX = 30;

/**
 * 节点碰撞半径——用于 forceCollide。
 *
 *   算法：clamp(nodeRadius × 1.25, COLLIDE_R_MIN, COLLIDE_R_MAX)
 *   • 比例因子 1.25 保证不同大小节点间视觉间距一致（大节点间距更大，小节点更紧凑）
 *   • clamp 防止极端数据（异常 citationCount / confidence）导致布局崩坏
 *   • 固定上下界保证力模拟有稳定的碰撞参数范围
 */
export function getNodeCollideRadius(node: UnifiedGraphNode): number {
  const r = getNodeRadius(node);
  return Math.max(COLLIDE_R_MIN, Math.min(COLLIDE_R_MAX, r * COLLIDE_SCALE));
}

/** 边粗细范围 [MIN, MAX]，strength [0,1] 线性映射 */
const EDGE_STROKE_MIN = 0.8;
const EDGE_STROKE_MAX = 3.0;

/**
 * 边颜色 CSS 变量——concept 按 type 分色，paper 按引文方向分色，cross 走 default
 */
/**
 * 边类型 → 显示标签。已知类型走 locale；未知类型 fallback 下划线转空格 + 首字母大写。
 * 唯一来源（GraphPane 图例 + GraphFilterDialog 边类型 chip 共享），消除两处重复实现。
 */
const EDGE_TYPE_LABEL_KEY: Record<string, string> = {
  extends: 'graph-edge-extends',
  uses: 'graph-edge-uses',
  contradicts: 'graph-edge-contradicts',
  prerequisite: 'graph-edge-prerequisite',
  alternative_to: 'graph-edge-alternative-to',
  related_to: 'graph-edge-related-to',
  cites: 'graph-edge-cites',
  'cited-by': 'graph-edge-cited-by',
  similar: 'graph-edge-similar',
  related: 'graph-edge-related',
};

export function prettifyEdgeType(type: string): string {
  const key = EDGE_TYPE_LABEL_KEY[type];
  if (key) return getString(key);
  return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getEdgeColorVar(edge: UnifiedGraphEdge): string {
  if (edge.layer === 'concept') {
    switch (edge.type) {
      case 'extends':         return 'var(--edge-extends)';
      case 'uses':            return 'var(--edge-uses)';
      case 'contradicts':     return 'var(--edge-contradicts)';
      case 'prerequisite':    return 'var(--edge-prerequisite)';
      case 'alternative_to':  return 'var(--edge-alternative)';
      case 'related_to':      return 'var(--edge-related)';
      default:                return 'var(--edge-related)';
    }
  }
  if (edge.layer === 'paper') {
    // 引文方向编码：cites(主动引用)→蓝，cited-by(被引)→红，similar→灰（虚线 isEdgeDashed 处理）
    switch (edge.type) {
      case 'cites':    return 'var(--accent-blue)';
      case 'cited-by': return 'var(--accent-red)';
      default:         return 'var(--edge-related)';
    }
  }
  // cross (relation_type) → default
  return 'var(--edge-related)';
}

/**
 * 边是否虚线：prerequisite（concept）+ alternative_to（concept）+ similar（paper）
 */
export function isEdgeDashed(edge: UnifiedGraphEdge): boolean {
  return edge.type === 'prerequisite' || edge.type === 'alternative_to' || edge.type === 'similar';
}

/**
 * 动态边线宽——strength [0,1] 线性映射到 [EDGE_STROKE_MIN, EDGE_STROKE_MAX]。
 * 强关系（高 strength）更粗，弱关系更细，用户一眼可辨关系强度。
 */
export function getEdgeStrokeWidth(edge: UnifiedGraphEdge): number {
  const s = edge.strength ?? 0.5;
  return EDGE_STROKE_MIN + s * (EDGE_STROKE_MAX - EDGE_STROKE_MIN);
}
