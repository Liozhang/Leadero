/**
 * relationTree — 纯函数: 从 protocols + pipelines 派生关系树、反向引用、标签集合。
 *
 * 无 React / Zotero 依赖,可被 Vitest 单测覆盖。
 * Sidebar 用 buildRelationTree 渲染树;DetailPanel 用 buildReverseRefs 显示关系区。
 */

import type { Protocol, Pipeline } from '../../../core/protocol/types';

/** 流程节点下引用的方法（protocol 为 null 表示引用了已删除的方法 —— 脏数据兜底） */
export interface ReferencedMethod {
  protocol: Protocol | null;
  stepOrder: number;
  stepId: string;
}

/** 流程树节点 */
export interface WorkflowNode {
  kind: 'pipeline';
  pipeline: Pipeline;
  referencedMethods: ReferencedMethod[];
}

/** 独立方法叶子（未被任何流程引用） */
export interface IndependentMethodNode {
  kind: 'protocol';
  protocol: Protocol;
}

/** 完整关系树 */
export interface RelationTree {
  workflows: WorkflowNode[];               // 流程组,按 updatedAt 倒序
  independentMethods: IndependentMethodNode[]; // 独立方法组,按 name 升序
}

/** 反向引用条目: 哪个流程、步骤序号 */
export interface ReverseRefEntry {
  pipelineId: string;
  pipelineName: string;
  stepOrder: number;
}

/** 反向引用表: protocolId → 引用它的流程列表 */
export type ReverseRefs = Map<string, ReverseRefEntry[]>;

/** 过滤条件 */
export interface RelationFilter {
  search: string;   // 匹配 name + purpose（小写子串）,空则不过滤
  tags: string[];   // 多选 OR,空则不过滤
}

/** name + purpose 是否命中搜索 */
function matchesSearch(item: { name: string; purpose?: string }, search: string): boolean {
  if (!search) return true;
  const q = search.toLowerCase();
  return (
    item.name.toLowerCase().includes(q) ||
    (item.purpose?.toLowerCase().includes(q) ?? false)
  );
}

/** tags 是否命中任一选中标签（OR） */
function matchesTags(tags: string[], selected: string[]): boolean {
  if (selected.length === 0) return true;
  return selected.some((t) => tags.includes(t));
}

/** 把一个 pipeline 的 steps 映射成 ReferencedMethod[]（含脏数据兜底） */
function toReferencedMethods(
  pipeline: Pipeline,
  protocolById: Map<string, Protocol>,
): ReferencedMethod[] {
  return pipeline.steps
    .filter((s) => s.protocolId)
    .map((s) => ({
      protocol: s.protocolId ? (protocolById.get(s.protocolId) ?? null) : null,
      stepOrder: s.order,
      stepId: s.id,
    }));
}

/**
 * 构建关系树。
 *
 * 规则:
 *  - 流程命中搜索/标签 → 流程节点显示（及其全部引用方法）
 *  - 方法命中搜索/标签 但其所在流程未命中 → 该流程节点也显示（为了展示那个方法）
 *  - 未被任何流程引用的方法 → 独立方法组（命中搜索/标签才显示）
 *  - 多对多: 一个方法被多个流程引用,在每个流程节点下都出现,不在独立方法组
 */
export function buildRelationTree(
  pipelines: Pipeline[],
  protocols: Protocol[],
  filter: RelationFilter,
): RelationTree {
  const protocolById = new Map(protocols.map((p) => [p.id, p]));

  // 所有被引用的方法 id
  const referencedIds = new Set<string>();
  for (const p of pipelines) {
    for (const step of p.steps) {
      if (step.protocolId) referencedIds.add(step.protocolId);
    }
  }

  // 命中过滤的方法 id（用于"方法命中但流程未命中时,流程也要显示"）
  const matchedMethodIds = new Set(
    protocols
      .filter((p) => matchesSearch(p, filter.search) && matchesTags(p.tags, filter.tags))
      .map((p) => p.id),
  );

  const workflows: WorkflowNode[] = [];
  for (const pipeline of pipelines) {
    const pipelineMatches =
      matchesSearch(pipeline, filter.search) && matchesTags(pipeline.tags, filter.tags);
    const hasMatchedRef = pipeline.steps.some(
      (s) => s.protocolId && matchedMethodIds.has(s.protocolId),
    );
    if (pipelineMatches || hasMatchedRef) {
      workflows.push({
        kind: 'pipeline',
        pipeline,
        referencedMethods: toReferencedMethods(pipeline, protocolById),
      });
    }
  }
  workflows.sort((a, b) => b.pipeline.updatedAt - a.pipeline.updatedAt);

  const independentMethods = protocols
    .filter((p) => !referencedIds.has(p.id))
    .filter((p) => matchesSearch(p, filter.search) && matchesTags(p.tags, filter.tags))
    .map((p) => ({ kind: 'protocol' as const, protocol: p }))
    .sort((a, b) => a.protocol.name.localeCompare(b.protocol.name));

  return { workflows, independentMethods };
}

/** 构建反向引用表: 方法 → 引用它的流程列表 */
export function buildReverseRefs(pipelines: Pipeline[]): ReverseRefs {
  const refs: ReverseRefs = new Map();
  for (const pipeline of pipelines) {
    for (const step of pipeline.steps) {
      if (!step.protocolId) continue;
      const list = refs.get(step.protocolId) ?? [];
      list.push({
        pipelineId: pipeline.id,
        pipelineName: pipeline.name,
        stepOrder: step.order,
      });
      refs.set(step.protocolId, list);
    }
  }
  return refs;
}

/** 聚合所有方法 + 流程的 tags,去重 + 字典序（默认 Unicode 码点序,稳定可预测） */
export function collectAllTags(pipelines: Pipeline[], protocols: Protocol[]): string[] {
  const set = new Set<string>();
  for (const p of pipelines) for (const t of p.tags) set.add(t);
  for (const p of protocols) for (const t of p.tags) set.add(t);
  return Array.from(set).sort();
}
