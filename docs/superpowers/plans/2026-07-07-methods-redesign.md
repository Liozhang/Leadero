# Methods 页面重新设计 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 Methods 页面（Pipeline 管理器）从"三分页平铺"重做为"关系树 + 搜索 + 标签聚合",体现流程↔方法的组合关系,中文命名落地为方法/流程,删除空 Template 分页。

**Architecture:** 保持三栏布局,重定义职责 —— Sidebar 改为关系树（流程为父节点、独立方法组）+ 顶部搜索 + 标签筛选;DetailPanel 增加引用关系区;零后端改动（`protocol.list`/`pipeline.list` 已返回完整对象含 tags 和 steps[].protocolId）。核心树构建/关系反查抽成纯函数 `relationTree.ts`,Vitest 单测覆盖。

**Tech Stack:** TypeScript + React + Jotai + Vitest（纯函数单测）+ Fluent i18n（FTL,build 时自动生成 `typings/i10n.d.ts` 与 `src/locale-keys.generated.ts`）

**关联 spec:** `docs/superpowers/specs/2026-07-07-methods-redesign-design.md`

---

## File Structure

| 文件 | 责任 | 操作 |
|------|------|------|
| `src/react/components/Pipeline/relationTree.ts` | 纯函数: 构建关系树、反向引用、标签聚合 | **新建** |
| `tests/components/Pipeline/relationTree.test.ts` | relationTree 纯函数单测 | **新建** |
| `src/react/components/Pipeline/PipelineDashboard.tsx` | 数据中枢: 并行加载、派生 reverseRefs/protocolNameById、移除 section | 改 |
| `src/react/components/Pipeline/Sidebar.tsx` | 重做: 树+搜索+标签+新建菜单,删 Template 分页 | 重写 |
| `src/react/components/Pipeline/DetailPanel.tsx` | 加引用关系区 | 改 |
| `src/react/components/Pipeline/PipelineEditor.tsx` | `:222` protocolId → 方法名 | 小改 |
| `addon/locale/{zh-CN,en-US,zh-TW}/addon.ftl` | 命名落地 + 新增 key + 删 template key | 改 |
| `addon/content/chat/react/leadero-pipeline.css` | 新 UI 元素样式（tree/search/chip/menu/relation） | 改 |
| `typings/i10n.d.ts`、`src/locale-keys.generated.ts` | i18n 类型/键列表（build 自动重新生成,严禁手改） | 自动 |

**关键标识符**（全 plan 一致）:
- `relationTree.ts` 导出: `buildRelationTree`, `buildReverseRefs`, `collectAllTags`, 类型 `RelationTree`/`WorkflowNode`/`IndependentMethodNode`/`ReferencedMethod`/`ReverseRefs`/`RelationFilter`
- `SelectionType = { kind: 'protocol' | 'pipeline'; id: string } | null`（移除 `'template'`）
- Sidebar 接收 `protocols: Protocol[]` + `pipelines: Pipeline[]` 全量,内部管理 search/tags state
- DetailPanel 新增 props: `reverseRefs: ReverseRefs`, `protocolNameById: Map<string, string>`
- PipelineEditor 新增 prop: `protocolNameById: Map<string, string>`

---

## Task 1: relationTree.ts 纯函数 + 单测

**Files:**
- Create: `src/react/components/Pipeline/relationTree.ts`
- Test: `tests/components/Pipeline/relationTree.test.ts`

> 💡 **Learning Mode 点**: `buildRelationTree` 是本计划唯一建议你（用户）亲自实现的函数。它是纯函数,有多个有效实现方式（多对多处理、搜索时流程节点显隐、排序策略）,你的学术方法组织习惯能改进它。如果你想自己写,**跳过 Step 3 的实现代码**,在 Step 2 的测试驱动下自己实现。其余步骤照常。如果交给 subagent,Step 3 的完整实现可直接用。

- [ ] **Step 1: 创建 relationTree.ts（类型 + 函数签名 + 完整实现）**

创建 `src/react/components/Pipeline/relationTree.ts`:

```typescript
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
```

- [ ] **Step 2: 写失败测试**

创建 `tests/components/Pipeline/relationTree.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import {
  buildRelationTree,
  buildReverseRefs,
  collectAllTags,
} from '../../../src/react/components/Pipeline/relationTree';
import type { Protocol, Pipeline } from '../../../src/core/protocol/types';

/* ── 工厂: 构造最小可用的 Protocol / Pipeline ── */
let idCounter = 0;
const nextId = (prefix: string) => `${prefix}_${++idCounter}`;

function makeProtocol(over: Partial<Protocol> = {}): Protocol {
  return {
    id: nextId('protocol'),
    name: 'unnamed',
    category: 'custom',
    parameters: {},
    source: { type: 'manual' },
    version: 1,
    isPreset: false,
    tags: [],
    executionCount: 0,
    createdAt: 1000,
    updatedAt: 1000,
    deleted: false,
    ...over,
  };
}

function makePipeline(over: Partial<Pipeline> = {}): Pipeline {
  return {
    id: nextId('pipeline'),
    name: 'unnamed',
    category: 'mixed',
    markdownSource: '',
    steps: [],
    source: { type: 'manual' },
    version: 1,
    isPreset: false,
    tags: [],
    executionCount: 0,
    createdAt: 1000,
    updatedAt: 1000,
    deleted: false,
    ...over,
  };
}

describe('buildRelationTree', () => {
  it('流程引用的方法出现在流程节点下', () => {
    const pcr = makeProtocol({ id: 'protocol_pcr', name: 'PCR' });
    const seq = makeProtocol({ id: 'protocol_seq', name: '测序' });
    const flow = makePipeline({
      id: 'pipeline_flow',
      name: '实验流程',
      steps: [
        { id: 's1', order: 1, protocolId: 'protocol_pcr', rawText: '做PCR' },
        { id: 's2', order: 2, protocolId: 'protocol_seq', rawText: '测序' },
      ],
    });
    const tree = buildRelationTree([flow], [pcr, seq], { search: '', tags: [] });
    expect(tree.workflows).toHaveLength(1);
    expect(tree.workflows[0].referencedMethods.map((m) => m.protocol?.name)).to.deep.equal([
      'PCR',
      '测序',
    ]);
  });

  it('未被引用的方法归入独立方法组', () => {
    const used = makeProtocol({ id: 'protocol_used', name: '已用' });
    const orphan = makeProtocol({ id: 'protocol_orphan', name: '孤儿' });
    const flow = makePipeline({
      id: 'pipeline_flow',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_used', rawText: 'x' }],
    });
    const tree = buildRelationTree([flow], [used, orphan], { search: '', tags: [] });
    expect(tree.independentMethods.map((m) => m.protocol.name)).to.deep.equal(['孤儿']);
  });

  it('多对多: 一个方法被多个流程引用时在每个流程下都出现,不在独立方法组', () => {
    const shared = makeProtocol({ id: 'protocol_shared', name: '共用' });
    const f1 = makePipeline({
      id: 'pipeline_f1',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_shared', rawText: 'x' }],
    });
    const f2 = makePipeline({
      id: 'pipeline_f2',
      steps: [{ id: 's2', order: 1, protocolId: 'protocol_shared', rawText: 'x' }],
    });
    const tree = buildRelationTree([f1, f2], [shared], { search: '', tags: [] });
    expect(tree.workflows).toHaveLength(2);
    expect(tree.independentMethods).toHaveLength(0);
  });

  it('搜索匹配 name 过滤流程与方法', () => {
    const pcr = makeProtocol({ id: 'protocol_pcr', name: 'PCR 扩增' });
    const stats = makeProtocol({ id: 'protocol_stats', name: '统计检验' });
    const flow = makePipeline({
      id: 'pipeline_flow',
      name: '实验流程',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_pcr', rawText: 'x' }],
    });
    const tree = buildRelationTree([flow], [pcr, stats], { search: 'pcr', tags: [] });
    expect(tree.workflows.map((w) => w.pipeline.name)).to.deep.equal(['实验流程']); // 引用了命中的 PCR
    expect(tree.independentMethods).toHaveLength(0); // PCR 被引用,统计未命中
  });

  it('搜索匹配 purpose', () => {
    const p = makeProtocol({ name: 'X', purpose: '用于基因扩增' });
    const tree = buildRelationTree([], [p], { search: '基因', tags: [] });
    expect(tree.independentMethods).toHaveLength(1);
  });

  it('标签多选 OR 过滤', () => {
    const a = makeProtocol({ id: 'protocol_a', name: 'A', tags: ['湿实验'] });
    const b = makeProtocol({ id: 'protocol_b', name: 'B', tags: ['计算'] });
    const c = makeProtocol({ id: 'protocol_c', name: 'C', tags: ['其他'] });
    const tree = buildRelationTree([], [a, b, c], { search: '', tags: ['湿实验', '计算'] });
    expect(tree.independentMethods.map((m) => m.protocol.name).sort()).to.deep.equal([
    'A',
    'B',
    ]);
  });

  it('搜索命中方法但其流程未命中时,流程节点仍显示', () => {
    const pcr = makeProtocol({ id: 'protocol_pcr', name: 'PCR' });
    const flow = makePipeline({
      id: 'pipeline_flow',
      name: '完全不相关名字',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_pcr', rawText: 'x' }],
    });
    const tree = buildRelationTree([flow], [pcr], { search: 'pcr', tags: [] });
    expect(tree.workflows).toHaveLength(1); // 因引用了命中的 PCR 而显示
  });

  it('脏数据: protocolId 找不到方法时 protocol 为 null', () => {
    const flow = makePipeline({
      id: 'pipeline_flow',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_deleted', rawText: 'x' }],
    });
    const tree = buildRelationTree([flow], [], { search: '', tags: [] });
    expect(tree.workflows[0].referencedMethods[0].protocol).to.equal(null);
  });

  it('流程按 updatedAt 倒序,独立方法按 name 升序', () => {
    const old = makePipeline({ id: 'pipeline_old', name: '旧', updatedAt: 1000 });
    const recent = makePipeline({ id: 'pipeline_recent', name: '新', updatedAt: 5000 });
    const z = makeProtocol({ id: 'protocol_z', name: 'Z方法' });
    const a = makeProtocol({ id: 'protocol_a', name: 'A方法' });
    const tree = buildRelationTree([old, recent], [z, a], { search: '', tags: [] });
    expect(tree.workflows.map((w) => w.pipeline.name)).to.deep.equal(['新', '旧']);
    expect(tree.independentMethods.map((m) => m.protocol.name)).to.deep.equal([
      'A方法',
      'Z方法',
    ]);
  });
});

describe('buildReverseRefs', () => {
  it('方法被哪些流程引用、步骤序号正确', () => {
    const f1 = makePipeline({
      id: 'pipeline_f1',
      name: 'F1',
      steps: [
        { id: 's1', order: 1, protocolId: 'protocol_x', rawText: 'x' },
        { id: 's2', order: 2, protocolId: 'protocol_y', rawText: 'y' },
      ],
    });
    const f2 = makePipeline({
      id: 'pipeline_f2',
      name: 'F2',
      steps: [{ id: 's3', order: 3, protocolId: 'protocol_x', rawText: 'x' }],
    });
    const refs = buildReverseRefs([f1, f2]);
    expect(refs.get('protocol_x')?.map((r) => r.pipelineName)).to.deep.equal(['F1', 'F2']);
    expect(refs.get('protocol_x')?.map((r) => r.stepOrder)).to.deep.equal([1, 3]);
    expect(refs.get('protocol_y')?.map((r) => r.pipelineName)).to.deep.equal(['F1']);
    expect(refs.has('protocol_unused')).to.equal(false);
  });

  it('空 steps 的流程不产生引用', () => {
    const f = makePipeline({ id: 'pipeline_f', steps: [] });
    expect(buildReverseRefs([f]).size).to.equal(0);
  });
});

describe('collectAllTags', () => {
  it('聚合 + 去重 + 字典序（Unicode 码点）', () => {
    const p1 = makeProtocol({ tags: ['湿实验', '分子'] });
    const p2 = makeProtocol({ tags: ['分子', '计算'] });
    const f = makePipeline({ tags: ['计算'] });
    // 码点升序: 分 U+5206 < 湿 U+6E7F < 计 U+8BA1
    expect(collectAllTags([f], [p1, p2])).to.deep.equal(['分子', '湿实验', '计算']);
  });

  it('无标签返回空数组', () => {
    expect(collectAllTags([], [])).to.deep.equal([]);
  });
});
```

- [ ] **Step 3: 运行测试,确认失败（如果尚未实现）或通过（如果 Step 1 已实现）**

Run: `npx vitest run tests/components/Pipeline/relationTree.test.ts`
Expected: Step 1 已含完整实现 → PASS（全绿）。若跳过 Step 1 实现（learning mode）→ FAIL,此时你自己实现 `buildRelationTree`/`buildReverseRefs`/`collectAllTags` 让测试转绿。

- [ ] **Step 4: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新错误（`relationTree.ts` 类型自洽）。

- [ ] **Step 5: Commit**

```bash
git add src/react/components/Pipeline/relationTree.ts tests/components/Pipeline/relationTree.test.ts
git commit -m "$(cat <<'EOF'
✨ feat(pipeline): add relationTree pure functions + tests

Methods 重设计 Task 1: 抽出 buildRelationTree/buildReverseRefs/collectAllTags
纯函数,为 Sidebar 树化和 DetailPanel 关系区做准备。零 React/Zotero 依赖,Vitest 单测覆盖。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 2: PipelineDashboard 数据中枢改造

**Files:**
- Modify: `src/react/components/Pipeline/PipelineDashboard.tsx`

**目标**: 移除 section 分页概念;并行拉全量 protocols + pipelines;派生 `reverseRefs` + `protocolNameById` 传给子组件;`handleNew` 接收 kind 参数。

- [ ] **Step 1: 重写 PipelineDashboard.tsx**

整文件替换为:

```typescript
/**
 * PipelineDashboard — Root component for Methods window.
 *
 * 三栏布局: Sidebar（关系树+搜索+标签）+ Editor + DetailPanel（元数据+引用关系）。
 * 顶层并行拉全量 protocols + pipelines,派生 reverseRefs / protocolNameById,
 * 子组件全部走内存派生,无额外 Bridge 请求。
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useSetAtom } from "jotai";
import { bridgeRequest } from "../../utils/bridge";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { addToastAtom } from "../../atoms/chat";
import { ToastContainer } from "../Toast/ToastContainer";

import Sidebar, { type SelectionType } from "./Sidebar";
import ProtocolEditor from "./ProtocolEditor";
import PipelineEditor from "./PipelineEditor";
import DetailPanel from "./DetailPanel";
import EmptyState from "../ui/EmptyState";
import ErrorBoundary from "../ui/ErrorBoundary";
import { buildReverseRefs } from "./relationTree";
import type { Protocol, Pipeline } from "../../../core/protocol/types";

export default function PipelineDashboard(): React.ReactElement {
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selection, setSelection] = useState<SelectionType>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const addToast = useSetAtom(addToastAtom);

  /* ── 并行加载全量 protocols + pipelines（部分失败不阻塞） ── */
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [protoRes, pipeRes] = await Promise.allSettled([
      bridgeRequest<Protocol[]>("protocol.list"),
      bridgeRequest<Pipeline[]>("pipeline.list"),
    ]);

    let protoFailed = false;
    let pipeFailed = false;

    if (protoRes.status === "fulfilled") {
      setProtocols(Array.isArray(protoRes.value) ? protoRes.value : []);
    } else {
      protoFailed = true;
      addToast({
        message: friendlyErrorMessage(
          protoRes.reason instanceof Error ? protoRes.reason.message : String(protoRes.reason),
        ),
        severity: "error",
      });
    }

    if (pipeRes.status === "fulfilled") {
      setPipelines(Array.isArray(pipeRes.value) ? pipeRes.value : []);
    } else {
      pipeFailed = true;
      addToast({
        message: friendlyErrorMessage(
          pipeRes.reason instanceof Error ? pipeRes.reason.message : String(pipeRes.reason),
        ),
        severity: "error",
      });
    }

    if (protoFailed && pipeFailed) {
      setError(getString("chat-error-generic"));
    }
    setLoading(false);
  }, [addToast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /* ── 派生: 反向引用表 + 方法名索引 ── */
  const reverseRefs = useMemo(() => buildReverseRefs(pipelines), [pipelines]);
  const protocolNameById = useMemo(
    () => new Map(protocols.map((p) => [p.id, p.name])),
    [protocols],
  );

  /* ── 本地刷新单项（保存后,无全量 reload） ── */
  const handleSaved = useCallback(
    (kind: "protocol" | "pipeline", id: string, changes: { updatedAt?: number; name?: string }) => {
      if (kind === "protocol") {
        setProtocols((prev) =>
          prev.map((p) => (p.id === id ? { ...p, ...changes } : p)),
        );
      } else {
        setPipelines((prev) =>
          prev.map((p) => (p.id === id ? { ...p, ...changes } : p)),
        );
      }
      setRefreshNonce((n) => n + 1);
    },
    [],
  );

  /* ── 新建（菜单选类型） ── */
  const handleNew = useCallback(
    async (kind: "protocol" | "pipeline") => {
      setError(null);
      try {
        let newId: string | null = null;
        if (kind === "protocol") {
          const created = await bridgeRequest<Protocol | null>("protocol.create", {
            name: getString("pipeline-default-protocol-name"),
            category: "custom",
            parameters: {},
            steps: [],
            sourceType: "manual",
          });
          newId = created?.id ?? null;
        } else {
          const pipelineName = getString("pipeline-default-pipeline-name");
          const created = await bridgeRequest<Pipeline | null>("pipeline.create", {
            name: pipelineName,
            markdownSource: `# ${pipelineName}\n\n## ${getString("pipeline-default-pipeline-steps-heading")}\n`,
            sourceType: "manual",
          });
          newId = created?.id ?? null;
        }
        if (newId) {
          await refresh();
          setSelection({ kind, id: newId });
        }
      } catch (e: any) {
        addToast({
          message: friendlyErrorMessage(
            e instanceof Error ? e.message : String(e),
          ),
          severity: "error",
        });
      }
    },
    [refresh, addToast],
  );

  return (
    <ErrorBoundary>
      <div className="pipeline-dash">
        <Sidebar
          protocols={protocols}
          pipelines={pipelines}
          selection={selection}
          onSelect={setSelection}
          loading={loading}
          onRefresh={refresh}
          onNew={handleNew}
        />

        <main className="pipeline-dash-main">
          {error && (
            <div className="pipeline-error-row">
              <div className="pipeline-error">{error}</div>
              <button onClick={refresh} className="pipeline-retry-btn">
                {getString("btn-retry")}
              </button>
            </div>
          )}

          {!error && !selection && (
            <EmptyState
              title={getString("pipeline-dashboard-empty-title")}
              desc={getString("pipeline-dashboard-empty-desc")}
            />
          )}

          {selection?.kind === "protocol" && (
            <ProtocolEditor
              protocolId={selection.id}
              onSave={(changes) => handleSaved("protocol", selection.id, changes)}
            />
          )}

          {selection?.kind === "pipeline" && (
            <PipelineEditor
              pipelineId={selection.id}
              protocolNameById={protocolNameById}
              onSave={(changes) => handleSaved("pipeline", selection.id, changes)}
            />
          )}
        </main>

        <DetailPanel
          selection={selection}
          refreshNonce={refreshNonce}
          reverseRefs={reverseRefs}
          protocolNameById={protocolNameById}
        />

        <ToastContainer />
      </div>
    </ErrorBoundary>
  );
}
```

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit`
Expected: 会有错误（Sidebar / DetailPanel / PipelineEditor 的 props 还没改）—— 这是预期的,后续 Task 3/4/5 修复。记录错误数,确认错误**仅**来自这三个文件的 props 不匹配,没有其他无关错误。

- [ ] **Step 3: 暂不 commit（与 Task 3 一起,确保编译通过）**

> 本任务改动依赖 Sidebar/DetailPanel/PipelineEditor 的 props 同步改动,单独 commit 会留下编译失败的状态。Task 3 完成后,Sidebar 编译通过;但仍依赖 Task 4/5。**选择**: 要么 Task 2-5 合并提交,要么每任务后用 `git stash`/临时桩。本计划采用 **Task 2-5 全部完成后一次编译验证,分任务 commit**（允许中间 commit 暂时编译失败,因 `tsc --noEmit` 不阻塞 commit,但 build 会阻塞 —— 见 Task 8）。

- [ ] **Step 4: Commit（标记为多任务序列的第一步）**

```bash
git add src/react/components/Pipeline/PipelineDashboard.tsx
git commit -m "$(cat <<'EOF'
♻️ refactor(pipeline): PipelineDashboard 并行加载全量 + 派生关系数据

Methods 重设计 Task 2: 移除 section 分页,Promise.allSettled 并行拉 protocols+pipelines,
派生 reverseRefs/protocolNameById 传给子组件,handleNew 接收 kind 参数。
注: 本 commit 与后续 Task 3-5 共同恢复编译（props 改动跨文件）。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 3: Sidebar 重做为关系树（含删除 Template 分页）

**Files:**
- Rewrite: `src/react/components/Pipeline/Sidebar.tsx`

**目标**: 移除 section/template;顶部搜索框（300ms 防抖）+ 标签 chip 多选 OR + 新建按钮带菜单;树形渲染（流程可展开看引用方法 + 独立方法组）;脏数据灰显。

- [ ] **Step 1: 重写 Sidebar.tsx**

整文件替换为:

```typescript
/**
 * Sidebar — 左侧关系树导航。
 *
 * 顶部: 搜索框（300ms 防抖） + 标签 chip（多选 OR） + 新建按钮（弹出菜单）。
 * 树: 「流程」组（可展开,显示引用的方法） + 「独立方法」组（未被引用的方法）。
 * 全部从传入的 protocols + pipelines 内存派生,无 Bridge 请求。
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import EmptyState from "../ui/EmptyState";
import { getString } from "../../utils/locale";
import {
  buildRelationTree,
  collectAllTags,
  type RelationTree,
} from "./relationTree";
import type { Protocol, Pipeline } from "../../../core/protocol/types";

export type SelectionType =
  | { kind: "protocol"; id: string }
  | { kind: "pipeline"; id: string }
  | null;

interface SidebarProps {
  protocols: Protocol[];
  pipelines: Pipeline[];
  selection: SelectionType;
  onSelect: (s: SelectionType) => void;
  loading: boolean;
  onRefresh: () => void;
  onNew: (kind: "protocol" | "pipeline") => void;
}

export default function Sidebar(props: SidebarProps): React.ReactElement {
  const { protocols, pipelines, selection, onSelect, loading, onRefresh, onNew } = props;

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);

  /* 搜索防抖 300ms */
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  /* 点外部关闭新建菜单 */
  useEffect(() => {
    if (!newMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [newMenuOpen]);

  const allTags = useMemo(
    () => collectAllTags(pipelines, protocols),
    [pipelines, protocols],
  );
  const tree: RelationTree = useMemo(
    () => buildRelationTree(pipelines, protocols, { search, tags: selectedTags }),
    [pipelines, protocols, search, selectedTags],
  );

  const isEmpty =
    tree.workflows.length === 0 && tree.independentMethods.length === 0;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const toggleExpand = (pipelineId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pipelineId)) next.delete(pipelineId);
      else next.add(pipelineId);
      return next;
    });
  };

  const handleNewClick = (kind: "protocol" | "pipeline") => {
    setNewMenuOpen(false);
    onNew(kind);
  };

  return (
    <aside className="pipeline-dash-sidebar">
      {/* 搜索框 */}
      <input
        type="text"
        className="pipeline-search-input"
        placeholder={getString("pipeline-sidebar-search-placeholder")}
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
      />

      {/* 标签筛选 */}
      {allTags.length > 0 && (
        <div className="pipeline-tags-row">
          <div className="pipeline-tags-title">
            {getString("pipeline-sidebar-tags-title")}
          </div>
          <div className="pipeline-tags-chips">
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => toggleTag(tag)}
                className={`pipeline-tag-chip${selectedTags.includes(tag) ? " selected" : ""}`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 操作行: 刷新 + 新建（菜单） */}
      <div className="pipeline-action-row">
        <button
          onClick={onRefresh}
          disabled={loading}
          aria-label={getString("btn-refresh")}
          className="pipeline-action-btn"
        >
          {loading ? "…" : getString("btn-refresh")}
        </button>
        <div className="pipeline-new-wrap" ref={newMenuRef}>
          <button
            onClick={() => setNewMenuOpen((v) => !v)}
            aria-label={getString("pipeline-sidebar-new")}
            className="pipeline-action-btn"
          >
            {getString("pipeline-sidebar-new")}
          </button>
          {newMenuOpen && (
            <div className="pipeline-new-menu" role="menu">
              <button
                role="menuitem"
                className="pipeline-new-menu-item"
                onClick={() => handleNewClick("protocol")}
              >
                {getString("pipeline-sidebar-new-method")}
              </button>
              <button
                role="menuitem"
                className="pipeline-new-menu-item"
                onClick={() => handleNewClick("pipeline")}
              >
                {getString("pipeline-sidebar-new-workflow")}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 树内容 */}
      <div className="pipeline-tree">
        {isEmpty ? (
          <EmptyState
            title={getString("pipeline-tree-no-match")}
            desc={search || selectedTags.length > 0 ? "" : getString("pipeline-sidebar-no-items-desc", { type: "" })}
          />
        ) : (
          <>
            {tree.workflows.length > 0 && (
              <div className="pipeline-tree-group">
                <div className="pipeline-tree-group-title">
                  {getString("pipeline-tree-group-workflows")}
                </div>
                {tree.workflows.map((node) => {
                  const isExpanded = expanded.has(node.pipeline.id);
                  const isSel = selection?.kind === "pipeline" && selection.id === node.pipeline.id;
                  return (
                    <div key={node.pipeline.id} className="pipeline-tree-node">
                      <div className={`pipeline-tree-row${isSel ? " selected" : ""}`}>
                        <button
                          className="pipeline-tree-toggle"
                          onClick={() => toggleExpand(node.pipeline.id)}
                          aria-label={isExpanded ? "collapse" : "expand"}
                        >
                          {isExpanded ? "▾" : "▸"}
                        </button>
                        <button
                          className="pipeline-tree-label"
                          onClick={() => onSelect({ kind: "pipeline", id: node.pipeline.id })}
                          aria-pressed={isSel}
                        >
                          {node.pipeline.name}
                        </button>
                      </div>
                      {isExpanded && (
                        <div className="pipeline-tree-children">
                          {node.referencedMethods.map((m) => (
                            <MethodChild
                              key={m.stepId}
                              name={m.protocol?.name}
                              deleted={m.protocol === null}
                              isSelected={
                                m.protocol !== null &&
                                selection?.kind === "protocol" &&
                                selection.id === m.protocol.id
                              }
                              onSelect={
                                m.protocol
                                  ? () => onSelect({ kind: "protocol", id: m.protocol!.id })
                                  : undefined
                              }
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {tree.independentMethods.length > 0 && (
              <div className="pipeline-tree-group">
                <div className="pipeline-tree-group-title">
                  {getString("pipeline-tree-group-independent", {
                    count: tree.independentMethods.length,
                  })}
                </div>
                {tree.independentMethods.map((node) => {
                  const isSel =
                    selection?.kind === "protocol" && selection.id === node.protocol.id;
                  return (
                    <button
                      key={node.protocol.id}
                      onClick={() => onSelect({ kind: "protocol", id: node.protocol.id })}
                      aria-pressed={isSel}
                      className={`pipeline-tree-leaf${isSel ? " selected" : ""}`}
                    >
                      {node.protocol.name}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

/** 方法子节点（流程展开后的引用方法） */
function MethodChild({
  name,
  deleted,
  isSelected,
  onSelect,
}: {
  name?: string;
  deleted: boolean;
  isSelected: boolean;
  onSelect?: () => void;
}): React.ReactElement {
  if (deleted || !onSelect) {
    return (
      <div className="pipeline-tree-leaf pipeline-tree-deleted" aria-disabled="true">
        {getString("pipeline-tree-deleted-method")}
      </div>
    );
  }
  return (
    <button
      onClick={onSelect}
      aria-pressed={isSelected}
      className={`pipeline-tree-leaf${isSelected ? " selected" : ""}`}
    >
      {name}
    </button>
  );
}
```

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit`
Expected: Sidebar 编译通过。剩余错误应仅来自 DetailPanel / PipelineEditor 的 props 不匹配（Task 4/5 修复）。确认 `pipeline-tree-group-independent` key 在 ftl 带占位符 `{ count }`（Task 6 处理,本步骤 tsc 不检查 ftl 内容,但运行时会用）。

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Pipeline/Sidebar.tsx
git commit -m "$(cat <<'EOF'
♻️ refactor(pipeline): Sidebar 重做为关系树 + 删除 Template 分页

Methods 重设计 Task 3: 移除 protocol/pipeline/template 三分页,
改为流程为父节点（可展开看引用方法）+ 独立方法组的树结构,
顶部搜索（300ms 防抖）+ 标签 chip 多选 OR + 新建按钮带菜单。脏数据灰显。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 4: DetailPanel 加引用关系区

**Files:**
- Modify: `src/react/components/Pipeline/DetailPanel.tsx`

**目标**: 新增 props `reverseRefs` + `protocolNameById`;选中方法时显示「被引用于」,选中流程时显示「包含方法」;保留元数据 + 版本历史。

- [ ] **Step 1: 重写 DetailPanel.tsx**

整文件替换为:

```typescript
/**
 * DetailPanel — 右侧: 元数据 + 引用关系区 + 版本历史。
 * 关系数据由父组件从全量 pipelines 派生传入（reverseRefs / protocolNameById）,
 * 本组件不发额外请求。item + versions 仍按 selection 加载。
 */

import React, { useState, useEffect } from "react";
import { useSetAtom } from "jotai";
import { bridgeRequest } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { addToastAtom } from "../../atoms/chat";
import type {
  Protocol,
  Pipeline,
  ProtocolVersion,
  PipelineVersion,
} from "../../../core/protocol/types";
import type { SelectionType } from "./Sidebar";
import type { ReverseRefs } from "./relationTree";

interface Props {
  selection: SelectionType;
  refreshNonce?: number;
  reverseRefs: ReverseRefs;
  protocolNameById: Map<string, string>;
}

type LoadState = "idle" | "loading" | "ready" | "not-found";

type DetailItem = Protocol | Pipeline;
type DetailVersion = ProtocolVersion | PipelineVersion;

export default function DetailPanel({
  selection,
  refreshNonce,
  reverseRefs,
  protocolNameById,
}: Props): React.ReactElement {
  const [item, setItem] = useState<DetailItem | null>(null);
  const [versions, setVersions] = useState<DetailVersion[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const addToast = useSetAtom(addToastAtom);

  useEffect(() => {
    if (!selection) {
      setItem(null);
      setVersions([]);
      setLoadState("idle");
      return;
    }
    let cancelled = false;
    setItem(null);
    setVersions([]);
    setLoadState("loading");

    const method =
      selection.kind === "protocol" ? "protocol.get" : "pipeline.get";
    const versionMethod =
      selection.kind === "protocol" ? "protocol.versions" : "pipeline.versions";

    Promise.all([
      bridgeRequest<DetailItem>(method, { id: selection.id }).catch(() => {
        if (!cancelled) {
          addToast({
            message: getString("pipeline-detail-load-failed"),
            severity: "error",
          });
        }
        return null;
      }),
      bridgeRequest<DetailVersion[]>(versionMethod, { id: selection.id }).catch(
        () => [],
      ),
    ]).then(([itemResult, versionsResult]) => {
      if (cancelled) return;
      setItem(itemResult);
      setVersions(Array.isArray(versionsResult) ? versionsResult : []);
      setLoadState(itemResult ? "ready" : "not-found");
    });

    return () => {
      cancelled = true;
    };
  }, [selection, refreshNonce, addToast]);

  /* ── 关系区数据（纯派生） ── */
  const refsIn =
    selection?.kind === "protocol" ? reverseRefs.get(selection.id) ?? [] : [];
  // 注意: 用 "markdownSource" in item（只 Pipeline 有）而非 "steps"（两者都有,不收窄类型）
  const refsOut =
    selection?.kind === "pipeline" && item && "markdownSource" in item
      ? item.steps
          .filter((s) => s.protocolId)
          .map((s) => ({
            stepOrder: s.order,
            name: s.protocolId ? protocolNameById.get(s.protocolId) : undefined,
          }))
      : [];

  return (
    <aside className="pipeline-dash-detail">
      {loadState === "idle" && (
        <div className="pipeline-empty">
          {getString("pipeline-detail-select-prompt")}
        </div>
      )}
      {loadState === "loading" && (
        <div className="common-loading">{getString("common-loading")}</div>
      )}
      {loadState === "not-found" && (
        <div className="pipeline-error">{getString("pipeline-detail-not-found")}</div>
      )}
      {loadState === "ready" && item && (
        <>
          <h3 className="pipeline-detail-title">
            {getString("pipeline-detail-title")}
          </h3>
          <div className="pipeline-detail-meta">
            <div>
              {getString("pipeline-detail-created")}:{" "}
              {new Date(item.createdAt).toLocaleDateString()}
            </div>
            <div>
              {getString("pipeline-detail-updated")}:{" "}
              {new Date(item.updatedAt).toLocaleDateString()}
            </div>
            <div>
              {getString("pipeline-detail-executions")}:{" "}
              {item.executionCount ?? 0}
            </div>
          </div>

          {/* 引用关系区 */}
          {selection?.kind === "protocol" && (
            <div className="pipeline-detail-relation">
              <div className="pipeline-detail-section-label">
                {getString("pipeline-detail-referenced-by")}
              </div>
              {refsIn.length === 0 ? (
                <div className="pipeline-empty">
                  {getString("pipeline-detail-not-referenced")}
                </div>
              ) : (
                refsIn.map((r) => (
                  <div key={`${r.pipelineId}-${r.stepOrder}`} className="pipeline-detail-relation-item">
                    {r.pipelineName}
                    <span className="pipeline-detail-relation-step">
                      {" "}{roman(r.stepOrder)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
          {selection?.kind === "pipeline" && (
            <div className="pipeline-detail-relation">
              <div className="pipeline-detail-section-label">
                {getString("pipeline-detail-includes-methods")}
              </div>
              {refsOut.length === 0 ? (
                <div className="pipeline-empty">
                  {getString("pipeline-detail-no-methods")}
                </div>
              ) : (
                refsOut.map((r) => (
                  <div key={r.stepOrder} className="pipeline-detail-relation-item">
                    {r.name ?? getString("pipeline-tree-deleted-method")}
                    <span className="pipeline-detail-relation-step">
                      {" "}{roman(r.stepOrder)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 参数预览（仅 protocol,保留现有行为） */}
          {selection?.kind === "protocol" &&
            "parameters" in item &&
            item.parameters && (
              <div>
                <div className="pipeline-detail-section-label">
                  {getString("pipeline-section-parameters")}
                </div>
                <pre className="pipeline-detail-params">
                  {JSON.stringify(item.parameters, null, 2)}
                </pre>
              </div>
            )}

          {/* 版本历史 */}
          <div>
            <div className="pipeline-detail-section-label">
              {getString("pipeline-detail-version-history")}
            </div>
            {versions.length === 0 ? (
              <div className="pipeline-empty">
                {getString("pipeline-detail-no-versions")}
              </div>
            ) : (
              versions.map((v) => (
                <div key={v.id} className="pipeline-version-item">
                  v{v.version} · {new Date(v.createdAt).toLocaleDateString()}
                  {v.changeSummary && (
                    <div className="pipeline-version-summary">
                      {v.changeSummary}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}

/** 罗马数字（与 PipelineEditor STEP_ROMAN 一致,>12 回退阿拉伯） */
const ROMAN = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ", "Ⅷ", "Ⅸ", "Ⅹ", "Ⅺ", "Ⅻ"];
function roman(n: number): string {
  return ROMAN[n - 1] ?? String(n);
}
```

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit`
Expected: DetailPanel 编译通过。剩余错误应仅来自 PipelineEditor（Task 5）。

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Pipeline/DetailPanel.tsx
git commit -m "$(cat <<'EOF'
✨ feat(pipeline): DetailPanel 增加引用关系区

Methods 重设计 Task 4: 选中方法显示「被引用于」哪些流程,
选中流程显示「包含方法」。关系数据由父组件从全量派生传入,无额外请求。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 5: PipelineEditor 显示方法名

**Files:**
- Modify: `src/react/components/Pipeline/PipelineEditor.tsx`

**目标**: 新增 prop `protocolNameById`;预览里 `→ {s.protocolId}` 改为 `→ {方法名}`。

- [ ] **Step 1: 改 Props 接口与函数签名**

在 `PipelineEditor.tsx` 找到:

```typescript
interface Props {
  pipelineId: string;
  /** Called with changed fields after a successful save (local refresh, no full reload). */
  onSave: (changes: { updatedAt?: number }) => void;
}
```

替换为:

```typescript
interface Props {
  pipelineId: string;
  /** 方法名索引（id → name）,用于预览里把 protocolId 显示为方法名。由 Dashboard 从全量 protocols 派生传入。 */
  protocolNameById: Map<string, string>;
  /** Called with changed fields after a successful save (local refresh, no full reload). */
  onSave: (changes: { updatedAt?: number }) => void;
}
```

找到函数签名:

```typescript
export default function PipelineEditor({ pipelineId, onSave }: Props) {
```

替换为:

```typescript
export default function PipelineEditor({ pipelineId, protocolNameById, onSave }: Props) {
```

- [ ] **Step 2: 修预览里的 protocolId 显示**

找到（约 `:220-224`）:

```tsx
                    {s.protocolId && (
                      <span className="pipeline-preview-step-ref">
                        → {s.protocolId}
                      </span>
                    )}
```

替换为:

```tsx
                    {s.protocolId && (
                      <span className="pipeline-preview-step-ref">
                        → {protocolNameById.get(s.protocolId) ?? s.protocolId}
                      </span>
                    )}
```

> 说明: 找到方法名时显示方法名,找不到（脏数据）回退到 protocolId,不丢失信息。

- [ ] **Step 3: 类型检查（应全绿）**

Run: `npx tsc --noEmit`
Expected: 无错误。Task 2-5 改动至此应全部编译通过。

- [ ] **Step 4: 运行纯函数测试（回归确认）**

Run: `npx vitest run tests/components/Pipeline/relationTree.test.ts`
Expected: PASS（全绿）。

- [ ] **Step 5: Commit**

```bash
git add src/react/components/Pipeline/PipelineEditor.tsx
git commit -m "$(cat <<'EOF'
🐛 fix(pipeline): 预览引用显示方法名而非 protocolId

Methods 重设计 Task 5: PipelineEditor 预览的 → {protocolId}（UUID）
改为 → {方法名},由 Dashboard 传入 protocolNameById 映射。脏数据回退 id。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 6: i18n（FTL 三语 + 重新生成类型）

**Files:**
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/en-US/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`
- Auto-regenerate: `typings/i10n.d.ts`, `src/locale-keys.generated.ts`

> ⚠️ i18n 机制（已核实）: FTL 是唯一手写真理源;`typings/i10n.d.ts` 由 `zotero-plugin build` 从 FTL 生成;`src/locale-keys.generated.ts` 由 `scripts/gen-locale-keys.cjs` 从 i10n.d.ts 生成。**后两个严禁手改**。

- [ ] **Step 1: 改 zh-CN/addon.ftl**

找到以下行（约 `:380-404, 416-417, 423`）并按右列替换。**值**改为:

```ftl
pipeline-default-protocol-name = 未命名方法
pipeline-default-pipeline-name = 未命名流程
```
```ftl
pipeline-dashboard-empty-title = 选择左侧的方法或流程
```
```ftl
pipeline-protocol-not-found = 未找到方法
pipeline-pipeline-not-found = 未找到流程
```
```ftl
pipeline-sidebar-section-pipeline = 流程
pipeline-sidebar-section-protocol = 方法
```
```ftl
pipeline-protocol-saved = 方法已保存
pipeline-pipeline-saved = 流程已保存
```
```ftl
pipeline-markdown-placeholder = # 流程名称    ## 步骤    1. 步骤一 @方法[方法-id] 参数: 键=值    2. 步骤二
```

**删除**这三行（template 死代码）:

```ftl
pipeline-sidebar-section-template = Template
pipeline-sidebar-templates-title = ...
pipeline-sidebar-templates-desc = ...
```
（先在文件里定位 `pipeline-sidebar-templates-title` 与 `pipeline-sidebar-templates-desc` 的实际行,整行删除）

**新增**（追加到文件末尾或 pipeline 相关区块内）:

```ftl
pipeline-sidebar-search-placeholder = 搜索方法或流程...
pipeline-sidebar-tags-title = 标签
pipeline-sidebar-tags-empty = 暂无标签
pipeline-sidebar-new = + 新建
pipeline-sidebar-new-method = 新方法
pipeline-sidebar-new-workflow = 新流程
pipeline-tree-group-workflows = 流程
pipeline-tree-group-independent = 独立方法 ({ $count })
pipeline-tree-deleted-method = 已删除的方法
pipeline-tree-no-match = 无匹配项
pipeline-detail-referenced-by = 被引用于
pipeline-detail-includes-methods = 包含方法
pipeline-detail-not-referenced = 尚未被任何流程引用
pipeline-detail-no-methods = 在编辑器里用 @方法名 添加
```

- [ ] **Step 2: 改 en-US/addon.ftl（对应英文）**

对相同 key 做对应改动:

```ftl
pipeline-default-protocol-name = Untitled Method
pipeline-default-pipeline-name = Untitled Workflow
pipeline-dashboard-empty-title = Select a method or workflow on the left
pipeline-protocol-not-found = Method not found
pipeline-pipeline-not-found = Workflow not found
pipeline-sidebar-section-pipeline = Workflow
pipeline-sidebar-section-protocol = Method
pipeline-protocol-saved = Method saved
pipeline-pipeline-saved = Workflow saved
pipeline-markdown-placeholder = # Workflow name    ## Steps    1. Step one @method[method-id] params: key=value    2. Step two
```
删除同样的 3 个 template key。新增:

```ftl
pipeline-sidebar-search-placeholder = Search methods or workflows...
pipeline-sidebar-tags-title = Tags
pipeline-sidebar-tags-empty = No tags yet
pipeline-sidebar-new = + New
pipeline-sidebar-new-method = New method
pipeline-sidebar-new-workflow = New workflow
pipeline-tree-group-workflows = Workflows
pipeline-tree-group-independent = Independent methods ({ $count })
pipeline-tree-deleted-method = Deleted method
pipeline-tree-no-match = No match
pipeline-detail-referenced-by = Referenced by
pipeline-detail-includes-methods = Included methods
pipeline-detail-not-referenced = Not referenced by any workflow yet
pipeline-detail-no-methods = Add via @method-name in the editor
```

- [ ] **Step 3: 改 zh-TW/addon.ftl（对应繁体）**

与 zh-CN 相同的 key,值用繁体（方法/流程/標籤/搜尋...）:

```ftl
pipeline-default-protocol-name = 未命名方法
pipeline-default-pipeline-name = 未命名流程
pipeline-dashboard-empty-title = 選擇左側的方法或流程
pipeline-protocol-not-found = 找不到方法
pipeline-pipeline-not-found = 找不到流程
pipeline-sidebar-section-pipeline = 流程
pipeline-sidebar-section-protocol = 方法
pipeline-protocol-saved = 方法已儲存
pipeline-pipeline-saved = 流程已儲存
pipeline-markdown-placeholder = # 流程名稱    ## 步驟    1. 步驟一 @方法[方法-id] 參數: 鍵=值    2. 步驟二
```
删除 3 个 template key。新增:

```ftl
pipeline-sidebar-search-placeholder = 搜尋方法或流程...
pipeline-sidebar-tags-title = 標籤
pipeline-sidebar-tags-empty = 尚無標籤
pipeline-sidebar-new = + 新建
pipeline-sidebar-new-method = 新方法
pipeline-sidebar-new-workflow = 新流程
pipeline-tree-group-workflows = 流程
pipeline-tree-group-independent = 獨立方法 ({ $count })
pipeline-tree-deleted-method = 已刪除的方法
pipeline-tree-no-match = 無符合項
pipeline-detail-referenced-by = 被引用於
pipeline-detail-includes-methods = 包含方法
pipeline-detail-not-referenced = 尚未被任何流程引用
pipeline-detail-no-methods = 在編輯器裡用 @方法名 新增
```

- [ ] **Step 4: 重新生成 i10n.d.ts + locale-keys.generated.ts**

Run:
```bash
npx zotero-plugin build --dev
node scripts/gen-locale-keys.cjs
```
Expected: 命令成功,`typings/i10n.d.ts` 含新 key（如 `pipeline-sidebar-search-placeholder`）,`src/locale-keys.generated.ts` 的 `ALL_LOCALE_KEYS` 含新 key。可用以下命令抽查:

```bash
grep -c "pipeline-tree-group-independent" typings/i10n.d.ts src/locale-keys.generated.ts
```
Expected: 两处都输出 `1`（或更多,至少非 0）。

- [ ] **Step 5: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无错误。新 key 的 `FluentMessageId` 类型已可用,Sidebar/DetailPanel 的 `getString(...)` 调用全部能解析。

- [ ] **Step 6: Commit**

```bash
git add addon/locale/zh-CN/addon.ftl addon/locale/en-US/addon.ftl addon/locale/zh-TW/addon.ftl typings/i10n.d.ts src/locale-keys.generated.ts
git commit -m "$(cat <<'EOF'
🌐 i18n(pipeline): Methods 命名落地 方法/流程 + 新增树/搜索/关系 key

Methods 重设计 Task 6: zh-CN/en-US/zh-TW 三语 Protocol/Pipeline → 方法/流程·Method/Workflow,
删 template 死 key,新增搜索/标签/树/关系区文案。重新生成 i10n.d.ts + locale-keys.generated.ts。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 7: CSS 新 UI 样式

**Files:**
- Modify: `addon/content/chat/react/leadero-pipeline.css`

**目标**: 为新 UI 元素加样式（搜索框、标签 chip、新建菜单、树、关系区）,全部用 design tokens,无硬编码颜色/间距。

- [ ] **Step 1: 追加新样式到 leadero-pipeline.css**

> ⚠️ **项目 CSS scope 约束**: 所有选择器必须加 `.leadero-root` 前缀（`scripts/check-css-scope.cjs` 强制, build 前置）。下面 CSS 代码块的每条选择器实际写成 `.leadero-root .pipeline-xxx`（实施时已给 30 个选择器补全前缀; 代码块为可读性省略前缀）。

在文件末尾追加:

```css
/* ── Task 7: Sidebar 关系树 + 搜索 + 标签 + 新建菜单 ── */
/* 所有 token 已在 leadero-tokens.css 核实存在（见 Step 2）*/

.pipeline-search-input {
  width: 100%;
  box-sizing: border-box;
  padding: var(--input-padding);
  font-size: var(--text-base);
  color: var(--input-fg);
  background: var(--input-bg);
  border: 1px solid var(--input-border);
  border-radius: var(--input-radius);
  margin-bottom: var(--space-2);
}
.pipeline-search-input::placeholder {
  color: var(--input-placeholder-fg);
}
.pipeline-search-input:focus {
  outline: none;
  border-color: var(--input-focus-border);
  box-shadow: var(--input-focus-ring);
}

.pipeline-tags-row {
  margin-bottom: var(--space-2);
}
.pipeline-tags-title {
  font-size: var(--text-xs);
  color: var(--fill-secondary);
  margin-bottom: var(--space-1);
}
.pipeline-tags-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.pipeline-tag-chip {
  padding: var(--badge-padding);
  font-size: var(--badge-font-size);
  color: var(--fill-secondary);
  background: var(--badge-neutral-bg);
  border: 1px solid var(--fill-quarternary);
  border-radius: var(--radius-input);
  cursor: pointer;
}
.pipeline-tag-chip.selected {
  color: var(--accent-caramel);
  border-color: var(--accent-caramel-ring);
  background: var(--accent-caramel-light);
}

.pipeline-new-wrap {
  position: relative;
}
.pipeline-new-menu {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: var(--space-1);
  min-width: var(--dropdown-min-width);
  background: var(--material-sidepane);
  border: 1px solid var(--fill-quarternary);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  z-index: var(--z-dropdown);
  padding: var(--space-1) 0;
}
.pipeline-new-menu-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: var(--space-1) var(--space-2);
  background: transparent;
  border: none;
  color: var(--fill-primary);
  cursor: pointer;
  font-size: var(--text-base);
}
.pipeline-new-menu-item:hover {
  background: var(--fill-quinary);
}

.pipeline-tree {
  flex: 1;
  overflow-y: auto;
  margin-top: var(--space-2);
}
.pipeline-tree-group {
  margin-bottom: var(--space-2);
}
.pipeline-tree-group-title {
  font-size: var(--text-xs);
  color: var(--fill-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: var(--space-1) var(--space-2);
}
.pipeline-tree-node {
  margin-bottom: var(--space-1);
}
.pipeline-tree-row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.pipeline-tree-toggle {
  width: var(--space-4);
  background: transparent;
  border: none;
  color: var(--fill-tertiary);
  cursor: pointer;
  text-align: center;
  font-size: var(--text-xs);
}
.pipeline-tree-label,
.pipeline-tree-leaf {
  flex: 1;
  display: block;
  text-align: left;
  background: transparent;
  border: none;
  color: var(--fill-primary);
  padding: var(--space-1) var(--space-2);
  cursor: pointer;
  border-radius: var(--radius-sm);
  font-size: var(--text-base);
}
.pipeline-tree-label:hover,
.pipeline-tree-leaf:hover {
  background: var(--fill-quinary);
}
.pipeline-tree-label.selected,
.pipeline-tree-leaf.selected {
  background: var(--accent-caramel-light);
  color: var(--accent-caramel);
}
.pipeline-tree-children {
  margin-left: var(--space-4);
}
.pipeline-tree-children .pipeline-tree-leaf {
  font-size: var(--text-sm);
  color: var(--fill-secondary);
}
.pipeline-tree-deleted {
  color: var(--fill-tertiary);
  font-style: italic;
  cursor: not-allowed;
  opacity: var(--opacity-disabled);
}

/* ── DetailPanel 关系区 ── */
.pipeline-detail-relation {
  margin: var(--space-2) 0;
}
.pipeline-detail-relation-item {
  padding: var(--space-1) var(--space-2);
  font-size: var(--text-sm);
  color: var(--fill-primary);
}
.pipeline-detail-relation-step {
  color: var(--fill-tertiary);
  margin-left: var(--space-1);
}
```

- [ ] **Step 2: 确认 token 引用（已核实存在,无需补定义）**

本任务用到的 token 均已在 `addon/content/chat/react/leadero-tokens.css` 确认存在:
- 字号: `--text-base` / `--text-sm` / `--text-xs`（**注意是 `--text-*` 不是 `--font-size-*`**）
- 间距: `--space-1` / `--space-2` / `--space-4`
- 圆角: `--radius-sm` / `--radius-md` / `--radius-input`
- 表单输入组件 token: `--input-padding` / `--input-bg` / `--input-border` / `--input-fg` / `--input-radius` / `--input-focus-border` / `--input-focus-ring` / `--input-placeholder-fg`
- badge: `--badge-padding` / `--badge-font-size` / `--badge-neutral-bg`
- 选中态（交互主色 caramel,对齐设计语言）: `--accent-caramel` / `--accent-caramel-light` / `--accent-caramel-ring`
- fill 档位: `--fill-primary` / `--fill-secondary` / `--fill-tertiary` / `--fill-quarternary`（**注意拼写 `quarternary`**）/ `--fill-quinary`
- 其他: `--shadow-md` / `--z-dropdown` / `--dropdown-min-width` / `--material-sidepane` / `--opacity-disabled`

Run:
```bash
grep -c "accent-caramel-light\|--fill-quarternary\|--input-padding" addon/content/chat/react/leadero-tokens.css
```
Expected: 输出 `3`（或更多）。确认关键 token 已定义,无需手补。tsc 不检查 CSS,所以拼写错误只会在 build 后视觉异常时暴露 —— 对照上面的拼写清单核对。

- [ ] **Step 3: CSS scope 检查**

Run: `node scripts/check-css-scope.cjs`
Expected: 无错误（项目 build 前置检查,确保 CSS scope 正确）。

- [ ] **Step 4: Commit**

```bash
git add addon/content/chat/react/leadero-pipeline.css
# 若补了 token,一并 add tokens 文件
git commit -m "$(cat <<'EOF'
🎨 style(pipeline): Methods 关系树/搜索/标签/关系区样式

Methods 重设计 Task 7: 为新 Sidebar 元素（搜索框、标签 chip、新建菜单、
树节点、关系区）加样式,全部用 design tokens,无硬编码颜色/间距。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 8: 集成验证

**Files:** 无（仅验证）

- [ ] **Step 1: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无任何错误。

- [ ] **Step 2: 纯函数测试**

Run: `npx vitest run tests/components/Pipeline/relationTree.test.ts`
Expected: 全绿。

- [ ] **Step 3: 完整构建**

Run: `npm run build`
Expected: 成功完成（含 `zotero-plugin build` → `gen-locale-keys` → `tsc --noEmit` → `build:react` 等所有步骤）。

- [ ] **Step 4: 验证产物含改动**

Run:
```bash
grep -l "pipeline-tree-group" build/addon/content/chat/react/*.js 2>/dev/null || find .scaffold -name "*.js" -newer docs/superpowers/specs/2026-07-07-methods-redesign-design.md 2>/dev/null | head
```
Expected: 产物 JS 含 `pipeline-tree-group` 等 class（说明 Sidebar 重做已进 bundle）。若路径不确定,改用: 打开 webpack 产物（`addon/content/chat/react/leadero.js` 或 build 输出）grep `pipeline-tree`。

- [ ] **Step 5: 手动功能验证（在 Zotero 里）**

启动 Zotero（`npm run dev` 或手动）,打开 Methods 窗口（菜单 → Methods / 方法库）,逐项验证:

- [ ] Sidebar 显示「流程」组 + 「独立方法」组,无 Template 分页
- [ ] 点流程的 ▸ 展开,看到引用的方法名（不是 UUID）
- [ ] 点流程行 → 中间加载流程编辑器;点方法 → 加载方法编辑器
- [ ] 搜索框输入关键词,树实时过滤（300ms 防抖）
- [ ] 标签 chip 多选,树按 OR 过滤
- [ ] 「+ 新建」点开菜单,「新方法」/「新流程」分别创建
- [ ] 选中方法 → DetailPanel 显示「被引用于」列表;选中流程 → 「包含方法」列表
- [ ] 中英文切换（首选项切换语言）,命名正确（方法/流程 · Method/Workflow）,无裸 id
- [ ] 脏数据: 手动让某 pipeline step 指向已删 protocol（或 mock）,树灰显「已删除的方法」

- [ ] **Step 6: 最终 commit（如有遗漏小修）**

若 Step 5 发现小问题并修复,单独 commit。否则跳过。

---

## 验证完成后

全部任务完成且 Step 5 手动验证通过后,Methods 页面重新设计交付完成。

**回顾检查清单**（对照 spec §1.2 痛点）:
- [x] Template 空分页已删（Task 3 + 6）
- [x] 流程↔方法关系可见（Task 1/3/4）
- [x] 命名中英文落地（Task 6）
- [x] 预览显示方法名（Task 5）
- [x] 标签聚合（Task 1/3）

**未做（spec §2 非目标,刻意排除）**: Pipeline Markdown 编辑器形态、Project/Collection、参数 JSON 结构化、Store.list N+1。
