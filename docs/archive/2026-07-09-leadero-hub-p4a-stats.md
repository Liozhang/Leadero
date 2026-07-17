# LeaDero Hub — P4a 统计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Checkbox (`- [ ]`) tracking.

**Goal:** 把 Hub 统计功能区（stats）从 HubPlaceholder 占位改为实装——整体复用 UsageDashboard，聚合 `usage.*` + `profile.*` handler 到 HubWindowBridge。

**Architecture:** stats 是展示型（`sidebar=null` 主窗全宽，无跨 pane 联动）→ **不建 Context store**（YAGNI，对比 P3 research 的 Context 是因左栏+主窗联动）。直接复用 UsageDashboard 整体挂入 HubMainArea stats 分支；Bridge 聚合 `usage.*`（6）+ `profile.*`（4）+ `locale.getString`（让 UsageDashboard 的 tokens/reading/profile 三 tab 全功能）。

**Tech Stack:** TypeScript + React + TokenUsageStore + ReadingTimeStore + ProfileManager + leadero design tokens。

**Spec:** `docs/superpowers/specs/2026-07-07-leadero-hub-design.md` §7.5（统计）、§17 P4
**P3:** 已完成 merge `a5bfdd33`（master 最新）
**复制源:** UsageWindowBridge (`src/ui/usage/UsageWindowBridge.ts:1-165`)

---

## 范围说明（P4a 聚焦）

P4 拆 P4a/b/c（用户批准，brainstorm 记录）。P4a = stats（最简，先做）。P4b tracking / P4c search 后续独立 plan。

**spec §17 P4 描述过时**：原写「追踪/设置/对话」，但 `hubTypes.ts:5-7` 注释明确「对话（chat）独立窗口、设置归 Zotero preferences，Hub 不含 chat/settings」。`HubFunc` 实际 5 个：graph/search/research/tracking/stats。P4 实际 = tracking + search + stats 三 HubFunc 实装（当前都是 HubPlaceholder）。P4a = stats。

---

## File Structure

### 修改
| 文件 | 改动 |
|---|---|
| `src/ui/hub/HubWindowBridge.ts` | 聚合 `usage.*` 6 + `profile.*` 4 + `locale.getString`（复制 UsageWindowBridge:42-147）+ `usageStore` 字段 + `_profileAbortController` + destroy 合并 abort 清理 |
| `src/react/components/Hub/HubMainArea.tsx` | `func==='stats'` → 渲染 `<UsageDashboard/>`（research 分支后、fallback 前） |

### 不改（YAGNI）
- UsageDashboard 整体复用（自带 `usage-*` i18n + `leadero-usage.css` 已加载 via index.tsx:47）
- 不建 useStatsHub / StatsPane（stats 无跨 pane 联动，YAGNI）

---

## Task 1: HubWindowBridge 聚合 usage.* + profile.*

**Files:**
- Modify: `src/ui/hub/HubWindowBridge.ts`

- [ ] **Step 1: 加字段 + helper（从 UsageWindowBridge 复制）**

读 `src/ui/usage/UsageWindowBridge.ts:1-165`（复制源）。HubWindowBridge 类内加字段（复制 UsageWindowBridge:24-25，**字段名用 `usageStore` 避免与 research 的字段冲突**）：
```typescript
private usageStore: any = null;
private _profileAbortController: { aborted: boolean } | null = null;
```

顶部加 module-level helper（复制 UsageWindowBridge:11-21）：
```typescript
import { config } from '../../../package.json';

/** Resolve a single locale key via Fluent. */
function resolveLocaleKey(key: string, args?: Record<string, unknown>): string {
  const loc = addon.data.locale?.current;
  if (!loc) return key;
  const [msg] = loc.formatMessagesSync([{ id: `${config.addonRef}-${key}`, args }]);
  return msg?.value || key;
}
```
> **核对**：HubWindowBridge 顶部现有 import（P2/P3 已加 buildLeaderoAPI/resolveAllLocaleKeys/extractSessionReport/toResearchSessionSummary）。`config` import 若已有则去重；`resolveLocaleKey` 是新 helper（P3 research 用的是另一套 locale.getString 实现？读 HubWindowBridge 现有 locale.getString case 确认——P3 Task 1 已复制 locale.getString case，核对它用的 helper，若已有 resolveLocaleKey 则不重复定义）。

- [ ] **Step 2: handleRequest switch 加 usage.* + profile.* case**

在 research.* case 之后、`default` 之前，完整复制 UsageWindowBridge:42-147 的 case（**逐字复制，store 字段名 `this.store` → `this.usageStore`**）：
- `usage.getHeatmap` / `getStats` / `getItemNames` / `getCollectionNames` / `getReadingStats` / `getReadingHeatmap`（6）
- `profile.getModel` / `extract` / `abort` / `clear`（4）

> **关键 1**：`usage.getHeatmap`/`getStats` 的 `this.store` 改为 `this.usageStore`（Step 1 字段名），逻辑不变（lazy import TokenUsageStore + initialize + 缓存）。
>
> **关键 2**：`profile.extract` 的 progress 用 `this.iframeWindow.postMessage({ type: 'leadero-profile-progress', phase }, '*')`（UsageWindowBridge:115-119）。HubWindowBridge 继承 BaseWindowBridge，`this.iframeWindow` = Hub iframe（BaseWindowBridge 提供，P3 已验证可用）。**逐字保留**，ProfileDashboard 在 Hub iframe 内监听 `leadero-profile-progress` message 即收。
>
> **关键 3**：`profile.abort` 的 abort 机制（`_profileAbortController.aborted = true`）+ `profile.extract` 的 AbortError 检测（`e.name === 'AbortError'` → `{ aborted: true }`）逐字保留。
>
> **locale.getString**：P3 Task 1 已复制 locale.getString case（用某 helper）。**核对** HubWindowBridge 现有 locale.getString 用的 helper 是否与 Step 1 的 resolveLocaleKey 一致——若一致不重复；若不同（P3 用了别的实现），保留 P3 现有 + 不重复加 resolveLocaleKey helper（避免双定义）。

- [ ] **Step 3: destroy 合并 abort 清理**

读 HubWindowBridge 现有 destroy（P3 override 含 `destroyThrottle()` + `super.destroy()`）。合并 profile abort 清理（复制 UsageWindowBridge:158-164）：
```typescript
destroy(): void {
  if (this._profileAbortController) {
    this._profileAbortController.aborted = true;
    this._profileAbortController = null;
  }
  this.destroyThrottle();
  super.destroy();
}
```

- [ ] **Step 4: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/hub/HubWindowBridge.ts
git commit -m "✨ feat(hub): P4a Task 1 — HubWindowBridge 聚合 usage.* + profile.* handler"
```

---

## Task 2: HubMainArea stats → UsageDashboard

**Files:**
- Modify: `src/react/components/Hub/HubMainArea.tsx`

- [ ] **Step 1: 加 stats 分支**

读 `src/react/components/Hub/HubMainArea.tsx`（P3 已改 research 分支 :24-25）。import UsageDashboard + 加 stats 分支（research 后、fallback 前）：
```tsx
import { UsageDashboard } from '../Usage/UsageDashboard';
// hub-content 三元改四元：
{func === 'graph' ? (
  <GraphPane domainId="" />
) : func === 'research' ? (
  <ResearchPane />
) : func === 'stats' ? (
  <UsageDashboard />
) : (
  <HubPlaceholder func={func} />
)}
```

> UsageDashboard 自带 tab（tokens/reading/profile）+ 工具条（range/breakdownView toggle）+ stat-grid + 热力图，整体挂入 hub-content（主窗全宽，`sidebar=null`）。不传 `initialTab`（默认 tokens）。UsageDashboard 用 `usageRequest`（= bridgeRequest = `window.__bridge`），Hub iframe 共享，Task 1 聚合 usage.*/profile.* 后全功能工作。
>
> **注意**：UsageDashboard 不渲染 `<main>`（它返回 `<div>` 容器），在 HubMainArea 的 hub-content 内（GraphPane/ResearchPane 同模式），无 main 嵌套问题。

- [ ] **Step 2: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Hub/HubMainArea.tsx
git commit -m "✨ feat(hub): P4a Task 2 — HubMainArea stats → UsageDashboard"
```

---

## Task 3: 验证 + i18n/CSS 微调

**Files:** 无（验证）或 `addon/content/chat/react/leadero-hub.css`（如需微调）

- [ ] **Step 1: build**

Run: `npm run build` → 成功（check-css-scope + gen-locale-keys + tsc + webpack）

- [ ] **Step 2: CSS 微调（条件性，据 build 后实际渲染决定）**

UsageDashboard 自带 `leadero-usage.css`（已加载）。在 Hub `hub-content` 内若布局需微调（padding/scroll/高度），在 HubMainArea stats 分支包 wrapper div + 加 CSS（用 token）：
```tsx
) : func === 'stats' ? (
  <div className="hub-stats-pane"><UsageDashboard /></div>
) : (
```
+ leadero-hub.css（用 token，.leadero-root 起始）：
```css
.leadero-root .hub-stats-pane {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: var(--space-3);
}
```
> **implementer 据 build 后实际渲染决定**：若 UsageDashboard 直接挂入布局正常（Hub hub-content 已 flex 容器），跳过 wrapper/CSS。若需滚动/边距，加 wrapper + CSS。CSS 规范同 P3 Task 7（.leadero-root 起始、全 token、禁渐变/毛玻璃）。

- [ ] **Step 3: Zotero 加载验证（不实测，仅加载确认）**

Run: `npm test` → 插件加载无错（既有 223-229 pass + 7 domain-lens-store flaky 与 P4a 无关，同 P3）

- [ ] **Step 4: Commit（如有 CSS 改动）**

```bash
git add src/react/components/Hub/HubMainArea.tsx addon/content/chat/react/leadero-hub.css
git commit -m "✨ feat(hub): P4a Task 3 — stats pane CSS 微调（如需）"
```
（若无 CSS 改动，跳过 commit，Task 3 仅验证。）

---

## Self-Review

**1. Spec 覆盖**
- stats 主窗全宽 + stat-grid + 阅读热力图 → Task 2（整体复用 UsageDashboard，含 stat-grid + Heatmap 组件）✓
- 时间 toggle（今日/本周/本月）+ 维度 toggle（Token/阅读/资料）→ UsageDashboard 自带（range: 7d/30d/all + dashboardTab: tokens/reading/profile state）✓
- Bridge 聚合 → Task 1（usage.* + profile.*）✓
- 阅读热力图（20周×7天，--accent-blue alpha 色阶）→ UsageDashboard Heatmap 组件（leadero-usage.css 自带）✓

**2. Placeholder 扫描**
- profile.* progress postMessage 机制——复制源逻辑，标注 `this.iframeWindow`（BaseWindowBridge 提供）
- Task 3 CSS 微调标"条件性，implementer 据渲染决定"——可接受（Task 3 是验证 + 条件改动，非核心逻辑）
- locale.getString helper 双定义风险——Step 1 标注"核对 P3 现有，避免双定义"

**3. 类型一致**
- `usageStore` 字段（Task 1 Step 1）→ usage.getHeatmap/getStats 用 `this.usageStore`（Step 2 标注 store→usageStore 改名）✓
- `_profileAbortController` → profile.extract/abort/clear + destroy 一致 ✓
- UsageDashboard Props（`initialTab?` 可选）→ HubMainArea 不传（默认 tokens）✓

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-09-leadero-hub-p4a-stats.md`.

**执行方式**：subagent-driven（每 task implementer + 两阶段 review），同 P1/P2/P3。

**分支**：`feature/leadero-hub-p4a`（从 master `a5bfdd33` 开）

> **关键提醒**：
> - Task 1（usage.* + profile.* 聚合）：复制 UsageWindowBridge:42-147。注意 profile.extract 的 progress postMessage（`this.iframeWindow`）+ abort 机制。store 字段用 `usageStore`（避 research 冲突）。locale.getString helper 避双定义。
> - Task 2：UsageDashboard 整体挂入，无 Context（YAGNI）。
> - Task 3：CSS 微调条件性（implementer 据渲染决定）。
> - P4a 不实测（用户决定，P7 兜底）。
> - P4b tracking / P4c search 后续独立 plan（不在此 plan 范围）。
