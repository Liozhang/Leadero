# Leadero 设计迁移第五波 — 后端数据补全(Usage 环比 / Tracking weekly / Semantic 高亮)+ 细致审核 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **本任务涉及后端 + 前端,完成后必须独立 subagent 审核**(用户要求 + CLAUDE.md "独立审核")。

**Goal:** 完成最后 3 项后端数据 + 前端显示,补全 design-preview 的"数据上下文"三件套:Usage 环比 / Tracking weeklyChange / Semantic query 高亮。**完成后细致审核**(code-reviewer subagent)。

**Architecture:** 三项数据基础/工具已有,改动小:
- Usage:TokenUsageStore 新增 `getStatsWithMonthOverMonth`(复用现有 from/to filter + created_at 索引),bridge 透传,前端 stat-sub 显示
- Tracking:TrackingStore 新增 `countEventsInTimeRange` + `listEvents` 加时间范围(detected_at 索引已有),handler 填充 weeklyChange,前端显示
- Semantic:**纯前端** — 复用 `highlightText()` 工具(utils/highlight.ts 已有,MarkdownRenderer 已用),SearchTab snippet 用 highlightText(snippet, searchQuery) + dangerouslySetInnerHTML,**零后端**

**Tech Stack:** TypeScript + React + CSS。

---

## Context

前四波(纯 CSS + TintedIcon + Chat/Usage 组件 + Discovery stats/Research duration)已完成,共 21 commits。第五波完成最后 3 项:

- **Usage stat card** 无环比(较上月 ↑12%)— 用户看不到用量趋势
- **Tracking 卡片** 无 weeklyChange(本周 +N)— 追踪列表无"近期变化"信号
- **Semantic snippet** 无 query 高亮 — 用户看不出"为什么命中"

**关键事实(已 Explore 核对)**:
- TokenUsageStore.getStats(行 333-468)**已支持 from/to 时间范围 filter**;`idx_tu_date` 索引已有(行 147)
- leadero_item_changes 表 + `idx_item_changes_item_time` 索引(detected_at)已有
- `highlightText(text, query)` 工具(`src/react/utils/highlight.ts:20-24`)已有,MarkdownRenderer/ThreadListView 已用,`.leadero-search-highlight` CSS 已有
- SemanticSearch.searchFullText(行 230)snippet = chunkText.slice(0,200);前端 SearchTab(行 255-257)纯文本渲染

## File Structure

| 文件 | 改动 | 责任 |
|---|---|---|
| `src/core/ai/TokenUsageStore.ts` | 新增 `getStatsWithMonthOverMonth` + 类型 | 本月 vs 上月 |
| `src/ui/usage/UsageWindowBridge.ts` | getStats handler 返回 monthOverMonth | bridge |
| `src/react/components/Usage/UsageDashboard.tsx` | stat-sub 显示环比 | 前端 |
| `src/core/tracking/TrackingStore.ts` | `countEventsInTimeRange` + `listEvents` 加时间范围 | 周统计 |
| `src/core/tool/builtin/handlers/tracking.ts` | listTrackedItems 填充 weeklyChange | handler |
| `src/types/tracking.ts` | EnrichedTrackedItem 加 weeklyChange? | 类型 |
| `src/react/components/Tracking/TargetList.tsx` | 显示 weeklyChange | 前端 |
| `src/react/components/Semantic/SearchTab.tsx` | snippet 用 highlightText | 高亮(纯前端) |

---

## Task 1: Usage 环比

- [ ] **Step 1: TokenUsageStore 加 getStatsWithMonthOverMonth**

Read `TokenUsageStore.ts:333-468`(getStats)确认 filter 结构。新增方法(复用现有 filter + SQL 模式):
```typescript
async getStatsWithMonthOverMonth(filter?: { from?: number; to?: number; ... }): Promise<{ current: number; previous: number; changePercent: number; direction: 'up'|'down'|'flat' } | undefined> {
  // current = 本月 SUM(total_tokens),previous = 上月;计算 changePercent
}
```
(执行时 Read 确认 getStats 的 filter 类型 + SQL 聚合模式,对齐)

- [ ] **Step 2: getStats 返回加 monthOverMonth**

把 monthOverMonth 并入 getStats 返回(或在 bridge handler 调 getStatsWithMonthOverMonth 拼装)。**推荐**:getStats 内部算 monthOverMonth(基于 filter.from 的月份),返回 `{ ...stats, monthOverMonth }`。

- [ ] **Step 3: 类型 + bridge**

TokenUsageStats 类型加 `monthOverMonth?: {...}`。UsageWindowBridge getStats handler 透传(已透传 payload,store 返回即返回)。

- [ ] **Step 4: UsageDashboard stat-sub 显示**

Read UsageDashboard stat card(行 ~355-408)确认。在 stat card 加 stat-sub(环比):
```tsx
{stats?.monthOverMonth && (
  <span className={`stat-sub mom-${stats.monthOverMonth.direction}`}>
    {stats.monthOverMonth.direction === 'up' ? '↑' : stats.monthOverMonth.direction === 'down' ? '↓' : '→'}
    {Math.abs(stats.monthOverMonth.changePercent).toFixed(1)}%
  </span>
)}
```

- [ ] **Step 5: Commit**

```bash
git add src/core/ai/TokenUsageStore.ts src/ui/usage/UsageWindowBridge.ts src/react/components/Usage/UsageDashboard.tsx
git commit -m "✨ feat(usage): stat card 显示环比(本月 vs 上月,getStatsWithMonthOverMonth)
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 2: Tracking weeklyChange

- [ ] **Step 1: TrackingStore listEvents 加时间范围 + countEventsInTimeRange**

Read `TrackingStore.ts:261-300`(listEvents)确认 filter 结构。加 from/to:
```typescript
if (filter.from !== undefined) { clauses.push('detected_at >= ?'); params.push(filter.from); }
if (filter.to !== undefined) { clauses.push('detected_at < ?'); params.push(filter.to); }
```
新增:
```typescript
async countEventsInTimeRange(itemId: number, fromMs: number, toMs: number): Promise<number> {
  // SELECT COUNT(*) FROM leadero_item_changes WHERE item_id = ? AND detected_at >= ? AND detected_at < ?
}
```

- [ ] **Step 2: handler listTrackedItems 填充 weeklyChange**

Read `tracking.ts:120-184` 确认。在返回的 EnrichedTrackedItem 加 weeklyChange:
```typescript
const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
const weeklyChange = await Store.countEventsInTimeRange(t.itemId, sevenDaysAgo, Date.now());
return { ...t, weeklyChange };
```

- [ ] **Step 3: 类型 EnrichedTrackedItem 加 weeklyChange?**

`src/types/tracking.ts` EnrichedTrackedItem 加 `weeklyChange?: number`。

- [ ] **Step 4: TargetList 显示 weeklyChange**

Read TargetList stats 区(第二波加的 tracking-target-stats)。加 weeklyChange span:
```tsx
{(t.weeklyChange ?? 0) > 0 && (
  <span className="tracking-target-weekly" title={getString('tracking-weekly-changes')}>+{t.weeklyChange}</span>
)}
```
CSS(.tracking-target-weekly)用 accent-green(本周新增 = 正向)+ mono。

- [ ] **Step 5: Commit**

```bash
git add src/core/tracking/TrackingStore.ts src/core/tool/builtin/handlers/tracking.ts src/types/tracking.ts src/react/components/Tracking/TargetList.tsx addon/content/chat/react/leadero-tracking.css
git commit -m "✨ feat(tracking): 卡片显示 weeklyChange(本周 +N,countEventsInTimeRange 7 天)
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 3: Semantic query 高亮(纯前端)

- [ ] **Step 1: SearchTab snippet 用 highlightText**

Read `SearchTab.tsx:255-257` + 确认 searchQuery state。改 snippet 渲染:
```tsx
{r.snippet && (
  <div
    className="semantic-result-snippet"
    dangerouslySetInnerHTML={{ __html: highlightText(r.snippet, searchQuery) }}
  />
)}
```
import `highlightText` from `../../utils/highlight`。

(注:highlightText 已有 escapeRegex + `<mark class="leadero-search-highlight">` + `.leadero-search-highlight` CSS 已有。零后端,零新 CSS)

- [ ] **Step 2: XSS 安全确认**

`highlightText` 用 `escapeRegex(query)` + text.replace(`<mark>`)。但 snippet 来自 PDF chunkText(用户内容),`dangerouslySetInnerHTML` 需 **先 escape snippet HTML** 再 highlight(防 XSS)。

Read `highlight.ts` 确认是否已 escape text。若未 escape,在 highlightText 内加 `escapeHtml(text)` 先转义(防 snippet 含 `<script>`)。

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Semantic/SearchTab.tsx src/react/utils/highlight.ts
git commit -m "✨ feat(semantic): snippet 高亮 query 命中词(<mark>,复用 highlightText 工具)
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 4: 构建 + 部署 + 验证

- [ ] **Step 1: 全量构建**

Run: `npm run build`
Expected: scope + tsc(类型正确,monthOverMonth/weeklyChange 字段)+ webpack 全绿。

- [ ] **Step 2: 部署**

Run: `npm run restart`

- [ ] **Step 3: GUI 验证清单**

| 页面 | 预期 |
|---|---|
| Usage stat card | **环比 sub**(↑12% / ↓5% / →0%),方向色(up 绿/down 红/flat 灰) |
| Tracking 卡片 | **weeklyChange**(+N,绿色 mono,本周新增) |
| Semantic 结果 | snippet **query 命中词高亮**(`<mark>`),中英文 query 都高亮 |
| 暗色 | 环比色 / weekly / mark 在暗色下可见 |
| 回归 | 现有 stat-value / changeCount / 纯 snippet 不破坏 |

---

## Task 5: 细致审核(独立 subagent,用户要求 + CLAUDE.md)

- [ ] **Step 1: 派 code-reviewer subagent 审第五波 3 项**

审核覆盖(CLAUDE.md "审核覆盖两方面 — 问题真实性和代码正确性"):
1. **问题真实性**:Usage 环比 SQL(本月 vs 上月边界)+ Tracking weeklyChange 时间窗口(7 天)+ Semantic 高亮 XSS 安全(escape)
2. **代码正确性**:类型(monthOverMonth/weeklyChange 可选字段向后兼容)+ 跨层(progress/bridge)+ 边界(空数据 / 除零 changePercent)

派 `code-reviewer` agent,prompt 含第五波 3 个 commit 的 diff + 关键文件。

- [ ] **Step 2: 修复审核发现的真实问题**(若有)

按审核报告修。修复后重新 build + deploy。

- [ ] **Step 3: 审核通过,标完成**

---

## Verification(汇总)

- 构建:`npm run build` 全绿
- 部署:`npm run restart` 成功
- 视觉:Task 4 Step 3 清单
- 审核:Task 5 code-reviewer 通过(问题真实性 + 代码正确性)

## Execution Handoff

第五波 plan(最后一波)。批准后第一步:复制保存到 `docs/superpowers/plans/2026-07-06-leadero-design-migration-wave5.md`,再执行。完成后全 5 波(~24 commits)+ 审核通过,用 `finishing-a-development-branch` 收尾(merge 到 master / 开 PR)。

## 风险提示

- **Usage 环比**:本月/上月边界(时区 + 月初)+ 除零(上月为 0 时 changePercent)
- **Tracking weeklyChange**:7 天窗口(确认 leadero 用 ms 时间戳)+ countEventsInTimeRange 性能(索引已有)
- **Semantic 高亮 XSS**:`dangerouslySetInnerHTML` 必须先 escapeHtml(snippet 来自 PDF,可能含 HTML)。highlightText 若未 escape,加 escapeHtml
- **中文高亮**:highlightText 整 query 匹配,中文长 query 匹配少。短期可接受(语义搜索 query 通常短),后续可加分词
