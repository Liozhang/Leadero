# Leadero 设计迁移第四波 — 后端数据 + 前端显示(Discovery stats / Research duration)Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **本任务涉及后端(types/store/bridge)+ 前端(component/css)**。每个 task:Read 确认 → Edit(多层)→ commit。视觉验证集中在 Task 3。

**Goal:** 推进 design-preview 的"数据上下文"设计——让 DomainList 卡片显示 entity/relation/paper 三联计数,让 Research SubtaskList 显示每个 subtask 用时。两项**数据基础已有**(Store 有 entity counts;_iterationSummaries 已记录 startTime/endTime 且持久化),只需补字段 + 暴露 + 显示。

**Architecture:** 两项都用**加可选字段**模式(向后兼容,不改核心逻辑/接口):
- Discovery:ResearchDomain 加 3 可选字段 + Store 新增 `getDomainStats()`(3 SQL)+ listDomains handler 填充 + DomainList 显示
- Research:PipelineEngine progress 事件加 `dimensionsDurations`/`sectionsDurations`(从 _iterationSummaries 派生)+ SubtaskList 加可选 `durations` prop + 显示

**Tech Stack:** TypeScript(types/store/bridge)+ React + CSS。

---

## Context

前三波(纯 CSS + TintedIcon + Chat/Usage 前端)已完成。第四波推进**后端数据 + 前端显示**——design-preview 的"数据上下文"是 leadero 最系统性的信息缺失(数字无参照系):

- **Discovery DomainList**:卡片只显示 name/status/scope/updated,**无 entity/relation/paper 计数**——用户无法判断哪个领域"内容多/关系密"
- **Research SubtaskList**:每个 subtask 只显示 name + 状态图标,**无用时**——长任务无法诊断"哪步卡住"

**关键事实(已 Explore 核对)**:
- `ResearchDomain`(types/discovery.ts:78-92)无 entityCount/relationCount/paperCount
- `DomainEntityStore.getDomainEntityCounts(domainId)`(行 716-727)返回 `Record<entity_type, count>`(按类型分组,需 sum 得总数);**无 relation count 方法**;无 paper count
- DB schema 完整:`leadero_domain_entities` / `leadero_entity_relations` 都有 `domain_id`;`seed_paper_ids` 是 JSON number[](paperCount = JSON.parse().length)
- `DiscoveryWindowBridge.ts:83-97` listDomains handler 调 `store.listDomains()` 返回纯 `ResearchDomain[]`,未调 counts
- `DomainList.tsx:89-127` 卡片显示 name/status/scope/updated(无 stats)
- `TaskProgress`(agent/TaskState.ts:20-31)无 completedAt/durationMs,但 **`research-task.ts:728-738` 的 `_iterationSummaries[subIndex]` 已记录 startTime + endTime**(行 729/735),且 **已持久化**(`mutable._iterationSummaries` 在 `PipelineStateBuilder.buildPhaseState` 行 159 序列化)
- `PipelineEngine.ts:770-784` progress 事件**只发 subTaskLabels(字符串数组),未发 durations**
- `SubtaskList.tsx` items 是 `string[]`(无 duration);`ActiveResearchView.tsx:157/166` 传 `progress.dimensions`/`progress.sections`

## 不在第四波范围(留第五波,工作量大)

- **Usage 环比**(TokenUsageStore 无历史快照,需加时间范围对比 + 历史存储)
- **Tracking weeklyChange**(TrackingStore 需 changes 表周统计 + 时间窗口扫描)
- **Semantic query 高亮**(SemanticSearch 需分词返回 queryTokens,搜索结果结构改)

## File Structure

| 文件 | 改动 | 责任 |
|---|---|---|
| `src/types/discovery.ts` | ResearchDomain 加 3 可选字段 | entityCount/relationCount/paperCount |
| `src/core/discovery/DomainEntityStore.ts` | 新增 `getDomainStats(domainId)` | 3 SQL 算 counts |
| `src/ui/discovery/DiscoveryWindowBridge.ts` | listDomains handler 填充 stats | 桥接 store 到 API |
| `src/react/components/Discovery/DomainList.tsx` | 卡片显示 stats 三联 | 前端展示 |
| `addon/content/chat/react/discovery/discovery-domain-card.css` | 加 stats CSS | stats flex + 间距 |
| `src/core/pipeline/PipelineEngine.ts` | progress 事件加 durations | 暴露 _iterationSummaries |
| `src/core/pipeline/types.ts`(或 progress 类型处) | progress 类型加 durations 字段 | 类型 |
| `src/react/components/Research/SubtaskList.tsx` | 加 durations prop + 显示 | 用时列 |
| `src/react/components/Research/ActiveResearchView.tsx` | 传 durations | 数据流 |
| `addon/content/chat/react/leadero-research-dash.css` | 加 duration CSS | mono 用时 |

---

## Task 1: Discovery domain stats 三联

- [ ] **Step 1: ResearchDomain 加 3 可选字段**(types/discovery.ts:92 后)

```typescript
  entityCount?: number;
  relationCount?: number;
  paperCount?: number;
```
(可选字段,向后兼容;现有代码不填则 undefined,前端 `?? 0` 兜底)

- [ ] **Step 2: Store 新增 getDomainStats**(DomainEntityStore.ts,getDomainEntityCounts 行 727 后)

```typescript
/** Per-domain stats: entity/relation/paper counts。 */
async getDomainStats(domainId: string): Promise<{ entityCount: number; relationCount: number; paperCount: number }> {
  const [entityRow, relationRow, domainRow] = await Promise.all([
    this.querySingle<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM leadero_domain_entities WHERE domain_id = ?`, [domainId]),
    this.querySingle<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM leadero_entity_relations WHERE domain_id = ?`, [domainId]),
    this.querySingle<{ seed_paper_ids: string }>(`SELECT seed_paper_ids FROM leadero_domains WHERE id = ?`, [domainId]),
  ]);
  let paperCount = 0;
  try { paperCount = domainRow?.seed_paper_ids ? JSON.parse(domainRow.seed_paper_ids).length : 0; } catch { /* empty */ }
  return {
    entityCount: entityRow?.cnt ?? 0,
    relationCount: relationRow?.cnt ?? 0,
    paperCount,
  };
}
```
(执行时 Read 确认 Store 的 query 方法名 — 可能是 `querySingle` / `queryAsync` / `getAsync`;参照 `getDomainEntityCounts` 行 716-727 现有 SQL 查询模式对齐)

- [ ] **Step 3: listDomains handler 填充 stats**(DiscoveryWindowBridge.ts:83-97)

把 `result = await store.listDomains()` 改为填充 stats:
```typescript
const domains = await store.listDomains();
const enriched = await Promise.all(domains.map(async (d) => {
  try {
    const stats = await store.getDomainStats(d.id);
    return { ...d, ...stats };
  } catch {
    return d;  // 单 domain stats 失败不影响整体
  }
}));
result = enriched;
```
(保留 Promise.race 超时保护;enriched 在 race 内)

- [ ] **Step 4: DomainList 卡片显示 stats**(DomainList.tsx:127 `discovery-domain-meta` 后)

```tsx
{(d.entityCount != null || d.relationCount != null || d.paperCount != null) && (
  <div className="discovery-domain-stats">
    <span className="discovery-domain-stat" title="papers">📄 {d.paperCount ?? 0}</span>
    <span className="discovery-domain-stat" title="entities">👤 {d.entityCount ?? 0}</span>
    <span className="discovery-domain-stat" title="relations">🔗 {d.relationCount ?? 0}</span>
  </div>
)}
```
(emoji 短期占位 — 与第二波 EntityCard getEntityIcon 一致,后续可换 SVG;title 用英文短词避免新 i18n key 三层同步)

- [ ] **Step 5: discovery-domain-card.css 加 stats CSS**

```css
.leadero-root .discovery-domain-stats {
  display: flex;
  gap: var(--space-3);
  margin-top: var(--space-1-5);
  font-size: var(--text-xs);
  color: var(--fill-secondary);
}
.leadero-root .discovery-domain-stat {
  display: inline-flex;
  align-items: center;
  gap: var(--space-0-5);
  font-variant-numeric: tabular-nums;
}
```

- [ ] **Step 6: Commit**

```bash
git add src/types/discovery.ts src/core/discovery/DomainEntityStore.ts src/ui/discovery/DiscoveryWindowBridge.ts src/react/components/Discovery/DomainList.tsx addon/content/chat/react/discovery/discovery-domain-card.css
git commit -m "✨ feat(discovery): domain 卡片显示 entity/relation/paper 三联计数(后端 getDomainStats + listDomains 填充 + 前端)
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 2: Research subtask duration

- [ ] **Step 1: PipelineEngine progress 事件加 durations**(PipelineEngine.ts:770-784)

Read 行 770-784 确认 progress 事件结构 + subTaskLabels 构建。在事件里加 durations(从 `_iterationSummaries` 派生:每个 subtask 的 `endTime - startTime`,未完成则 `undefined`):
```typescript
const buildDurations = (subTaskCount: number): (number | undefined)[] => {
  const summaries = state.mutable._iterationSummaries ?? {};
  return Array.from({ length: subTaskCount }, (_, i) => {
    const s = summaries[i + 1];
    return s?.startTime && s?.endTime ? s.endTime - s.startTime : undefined;
  });
};
// 在 progress 事件对象里加:
// [`${subTaskKey}Durations`]: buildDurations(subTasks.length),
```
(执行时 Read 确认 subTaskKey 命名 + subTasks 来源;_iterationSummaries 字段名 `startTime/endTime` 已确认)

- [ ] **Step 2: progress 类型加字段**(PipelineEngine.ts 或 pipeline/types.ts 的 progress 类型)

```typescript
dimensionsDurations?: (number | undefined)[];
sectionsDurations?: (number | undefined)[];
```
(可选字段;执行时 Read 找 progress 事件类型定义)

- [ ] **Step 3: SubtaskList 加 durations prop + 显示**(SubtaskList.tsx)

```typescript
export function SubtaskList({ title, items, subIndex, durations }: {
  title: string;
  items: string[];
  subIndex?: number;
  durations?: (number | undefined)[];
}) {
```
JSX(行 40-54 的 item 渲染内,在 label 后加):
```tsx
{durations && durations[i] != null && (
  <span className="research-subtask-duration">{formatDuration(durations[i]!)}</span>
)}
```
新增 `formatDuration` 辅助(组件内或 utils):
```typescript
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(0)}s`;
  const m = Math.floor(ms / 60000); const s = Math.floor((ms % 60000) / 1000);
  return `${m}m ${s}s`;
}
```

- [ ] **Step 4: ActiveResearchView 传 durations**(行 157-161 / 166-170)

```tsx
<SubtaskList title={...} items={progress.dimensions} subIndex={...} durations={progress.dimensionsDurations} />
<SubtaskList title={...} items={progress.sections} subIndex={...} durations={progress.sectionsDurations} />
```

- [ ] **Step 5: research-dash.css 加 duration CSS**

```css
.leadero-root .research-subtask-duration {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  color: var(--fill-tertiary);
  flex-shrink: 0;
}
```
(注:SubtaskList item 需 `display: flex` 让 duration 靠右 — 执行时 Read `.research-subtask-item` 确认,若非 flex 则加)

- [ ] **Step 6: Commit**

```bash
git add src/core/pipeline/PipelineEngine.ts src/core/pipeline/types.ts src/react/components/Research/SubtaskList.tsx src/react/components/Research/ActiveResearchView.tsx addon/content/chat/react/leadero-research-dash.css
git commit -m "✨ feat(research): SubtaskList 显示每个 subtask 用时(progress 事件暴露 _iterationSummaries durations + mono 格式化)
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 3: 构建 + 部署 + 验证

- [ ] **Step 1: 全量构建**

Run: `npm run build`
Expected: scope check + tsc(类型正确,新字段 + durations prop)+ webpack 全绿。

- [ ] **Step 2: 部署**

Run: `npm run restart`
Expected: deploy 成功,Zotero 重启。

- [ ] **Step 3: GUI 验证清单(用户核对)**

| 页面 | 预期 |
|---|---|
| **Discovery domain 列表** | 每张领域卡显示 **stats 三联**(📄 paperCount / 👤 entityCount / 🔗 relationCount);新建领域后 stats 实时;挖掘后 entity/relation 增长 |
| **Research active task** | SubtaskList 每项显示 **用时**(mono:42s / 1m 12s / 2m 31s);未完成 subtask 无用时;进行中无用时 |
| **暗色** | stats 三联 / duration 数字 在暗色下配色正确(fill-secondary/tertiary) |
| **回归** | 现有 domain 卡片(name/status/scope)不变;SubtaskList icon/label 不变 |

- [ ] **Step 4: 数据回归** 确认 listDomains 仍返回 ResearchDomain[](加可选字段不破坏现有消费方);progress 事件加可选字段不破坏现有 listener。

---

## Verification(汇总)

- 构建:`npm run build` 全绿
- 部署:`npm run restart` 成功
- 视觉:Task 3 Step 3 清单符合
- 数据回归:Task 3 Step 4 向后兼容

## Execution Handoff

第四波 plan。批准后第一步:复制保存到 `docs/superpowers/plans/2026-07-06-leadero-design-migration-wave4.md`,再执行(建议 subagent-driven,后端改动需谨慎审核;或 inline 谨慎 Read 每 step)。

## 风险提示

- **后端改动**(Store getDomainStats SQL + PipelineEngine progress 事件)触及核心数据流。执行时 Read 确认 query 方法名 / progress 事件结构,**避免破坏现有逻辑**。
- **emoji 短期占位**(DomainList stats + 第二波 EntityCard)— CLAUDE.md 偏好 SVG,但短期 emoji 与 design-preview 一致,后续统一换 SVG(单独 task)。
- **i18n**:DomainList stats title 用英文短词(papers/entities/relations)避免新 i18n key 三层同步;若用户要本地化,后续补 ftl × 3 + i10n.d.ts + LOCALE_KEYS。
