/**
 * 节点/边渲染策略——按 GraphLayer 选形状/颜色/大小 + 边颜色/虚线。
 *
 * 从现有 3 图谱组件提取的颜色策略：
 * - concept (ForceGraph)：knowledgeType→--type-*；无 kt 时 level→--level-L*
 * - paper (PaperGraph)：年份梯度（P2b 再做）；P2 简化为单一 paper 色
 * - cross (DomainMap)：entityType→--discovery-*（kebab-case）
 *
 * 颜色全用 leadero token（leadero-tokens.css），暗色自动跟随。
 * token 名以 tokens.css 实际定义为准；无 fallback 写法。
 *
 * @module react/components/Hub/graph/nodeRender
 */

import type { GraphLayer, UnifiedGraphNode, UnifiedGraphEdge } from './unifiedGraphTypes';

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

/** 节点半径（P2 简化固定值；citation/confidence 缩放 P2b 再做） */
export function getNodeRadius(node: UnifiedGraphNode): number {
  switch (node.layer) {
    case 'concept': return 16;
    case 'paper':   return 14;
    case 'cross':   return 13;
  }
}

/** 边颜色 CSS 变量——concept 按 type 分色，paper 按引文方向分色，cross 走 default */
export function getEdgeColorVar(edge: UnifiedGraphEdge): string {
  if (edge.layer === 'concept') {
    switch (edge.type) {
      case 'extends':      return 'var(--edge-extends)';
      case 'uses':         return 'var(--edge-uses)';
      case 'contradicts':  return 'var(--edge-contradicts)';
      case 'prerequisite': return 'var(--edge-prerequisite)';
      default:             return 'var(--edge-related)';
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

/** 边是否虚线：prerequisite（concept）+ similar（paper） */
export function isEdgeDashed(edge: UnifiedGraphEdge): boolean {
  return edge.type === 'prerequisite' || edge.type === 'similar';
}
