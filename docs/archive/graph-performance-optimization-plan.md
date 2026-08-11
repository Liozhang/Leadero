# Leadero 图谱性能优化与大规模节点支持 — 实施计划

> **基础约束**：节点上限 2048；过滤条件适配 Zotero + Leadero 特性
> **执行方式**：分 4 个独立 PR 逐步交付，每步可独立验证
> **状态**：已批准，实施中

---

## 背景与目标

### 当前瓶颈

| 维度 | 现状 | 问题 |
|---|---|---|
| 节点上限 | paper 层 `MAX_GRAPH_NODES=150` 硬截断；前端 `maxNodes=30/50/50` 写死 | 用户无法按需扩大图谱范围 |
| 时间窗口 | `RECENT_DAYS=30` 硬编码在 `GraphPane.tsx` | 用户无法选择"全部文献"或自定义窗口 |
| 渲染层 | SVG + React，每 tick 全量 re-render | 300 节点以上 FPS 下降明显 |
| 过滤体系 | 仅有视觉 dimming（`graphFilter.ts`），无数据范围过滤 | 大文库场景无法有效聚焦 |
| 节点字段 | `UnifiedGraphNode` 缺少 Zotero/Leadero 关键属性 | 无法按集合/标签/阅读状态/领域过滤 |

### 三级漏斗设计

```
Level 1: Scope Filter（服务端，查询前）
  → 时间范围 / 集合 / 文献类型 / 标签 / 领域
  → 可能结果：1000 篇 → 200 篇

Level 2: Graph Algorithm（服务端，构图时）
  → maxNodes / depth / 相似度阈值 / 共被引频次
  → 可能结果：200 篇 → 80 节点 + 120 边

Level 3: Visual Filter（客户端，渲染时）
  → 知识类型 / 层次 / 实体类型 / 年份 / 关键词 / 领域 / 置信度 / 标注 / 阅读状态
  → 不减少 DOM 数，只改透明度
```

---

## PR-1：后端数据管道参数化（2-3 天）

**目标**：去掉硬编码上限，支持前端按需请求任意节点数（最高 2048）。

### 1.1 CitationGraphBuilder

**文件**：`src/core/citation/CitationGraphBuilder.ts`

- 删除 `const MAX_GRAPH_NODES = 150` 硬限
- `buildGraph` / `buildCollectionGraph` 新增 `options?: { maxNodes?, depth?, similarityThreshold?, minCitationCount?, edgeTypes? }`
- `addCoCitationEdges`：当前 `nodeIds.length > 100` 直接 return。改为 `> 200` 时分块 Jaccard + `similarityThreshold` 过滤
- 新增 `buildScopedGraph(scope, options)`：
  - `GraphScope = { sinceDays?, collections?, itemTypes?, tags?, domains?, searchQuery? }`
  - 内部构造 `Zotero.Search` 叠加条件 → BFS 构图 → 返回 `PaperGraphData`

### 1.2 AcademicBrainStore

- `getNetworkGraph` 的 maxNodes 默认值 30→100，上限 2048

### 1.3 DomainEntityStore

- `getEntityGraph` 的 `LIMIT 500` → `LIMIT ?` 参数化
- `getRecentEntityGraph` 的 maxNodes 上限 2048

### 1.4 HubWindowBridge

- `citation.buildGraph` case 新增 `scope` / `options` 参数透传
- 新增 `citation.buildScopedGraph` case
- `bridge/types.ts` 导出 `GraphScope` / `GraphBuildOptions`

### 1.5 测试

- `citation-recent-graph.spec.js` 补充 `maxNodes=200/2048`
- 新建 `citation-scoped-graph.spec.js` 覆盖 scope 组合

---

## PR-2：渲染层抽象 + Canvas 实现（3-4 天）

**目标**：定义 `IGraphRenderer` 接口，实现 SVGRenderer + CanvasRenderer，GraphPane 按节点数（阈值 300）自动切换。

### 2.1 接口定义

**新建**：`src/react/components/Hub/graph/IGraphRenderer.ts`

```typescript
export interface IGraphRenderer {
  mount(container: HTMLDivElement): void;
  unmount(): void;
  render(props: GraphRenderProps): void;
  supportsViewportCulling(): boolean;
  recommendedMaxNodes(): number;
  getHoveredNode(screenX: number, screenY: number): UnifiedGraphNode | null;
}
```

### 2.2 SVGRenderer

**改造**：`UnifiedGraphCanvas.tsx` → `SVGRenderer` 类

- 实现 `IGraphRenderer`，`recommendedMaxNodes()` → 300
- 保留现有 SVG 渲染逻辑

### 2.3 CanvasRenderer

**新建**：`CanvasGraphRenderer.tsx`

- 高 DPI 适配（`devicePixelRatio`）
- CSS 变量解析（`getComputedStyle`）
- 空间哈希 hit-testing
- viewport culling（不绘制屏幕外节点）
- `recommendedMaxNodes()` → 2048

### 2.4 useForceGraphInteraction 解耦

- 移除 svgRef 耦合
- `neighborIds` 改 `useMemo`

### 2.5 GraphPane 自动切换

```typescript
const useCanvas = data.nodes.length > 300;
// 自动 mount/unmount 渲染器
```

### 2.6 Brain/ForceGraph、PaperGraph 保持 SVG 不变

---

## PR-3：Scope Filter 前端（2-3 天）

**目标**：把 `RECENT_DAYS=30` 和 `maxNodes` 从常量变成用户可控参数。

### 3.1 UnifiedGraphNode 扩展

新增可选字段：`itemType` / `tags` / `domain` / `readStatus` / `hasAnnotations` / `collections`

### 3.2 ScopeSelector 组件

**新建**：`ScopeSelector.tsx`

| 控件 | 类型 | 数据源 |
|---|---|---|
| 时间范围 | 下拉单选 | 7天/30天/90天/1年/全部 + 自定义 |
| 集合 | 下拉多选 | `Zotero.Collections.getAll()` |
| 文献类型 | 复选框组 | journalArticle / conferencePaper / preprint / thesis |
| 标签 | 下拉多选 | `Zotero.Tags.getAll()` |
| 领域 | 下拉多选 | `discovery.listDomains` |
| 节点数上限 | 滑块 | 50-2048，默认 150 |

### 3.3 GraphPane 集成

- 替换硬编码常量为 scope state
- 插入 `<ScopeSelector>`
- `maxNodes > 300` 自动切 CanvasRenderer

### 3.4 i18n

三份 FTL 新增 ~20 个 key

---

## PR-4：Visual Filter 扩展 + 性能收尾（2-3 天）

**目标**：扩展视觉过滤维度，完成 P0 性能优化。

### 4.1 graphFilter.ts 新增维度

- `domains`：concept/cross 层 domain 白名单
- `minConfidence`：[0,1]，低于此值 dimmed
- `hasAnnotations`：仅 paper 层
- `readStatus`：仅 paper 层

### 4.2 GraphFilterDialog UI 扩展

- 领域 Chip 多选
- 置信度 Range slider
- 标注状态 Checkbox
- 阅读状态 Chip 多选

### 4.3 P0 性能优化

| 优化 | 收益 |
|---|---|
| 边拆 `GraphEdge` memo | 15-25% FPS |
| `neighborIds` 稳定化 | 5-10% FPS |
| SVG viewport culling | 10-20% FPS @ >150 节点 |

---

## 执行顺序与依赖

```
PR-1（后端参数化）
  ├──▶ PR-2（渲染抽象 + Canvas）
  ├──▶ PR-3（Scope Filter）
  └──▶ PR-4（Visual Filter + 性能收尾）
```

每步独立可合并。

## 验证标准

- 2048 节点 CanvasRenderer ≥ 30fps
- 300 节点 SVGRenderer ≥ 55fps
- 默认行为向后兼容（回归）
- 切换渲染器无状态丢失

## 风险与缓解

| 风险 | 缓解 |
|---|---|
| Canvas 文本渲染暗色主题模糊 | 高 DPI 适配 + 字体缓存 |
| CSS 变量在 Canvas 解析失败 | nodeRender.ts 已有 hex fallback |
| buildScopedGraph SQL 超时 | 分批次 IN 查询；searchQuery 兜底 |
| 2048 节点 simulation 收敛慢 | alphaDecay/velocityDecay 调大 + 分区预布局 |
| Brain/PaperGraph 受影响 | 不改它们，hook 返回值向后兼容 |

## 排除项

- 图谱探索模式全屏 UI（阶段 3 信息架构）
- 节点详情 overlay（交互增强）
- Chat→Hub / Reader→Hub 跨表面跳转（产品流程）
- 知识图谱新算法（社区发现、聚类）
