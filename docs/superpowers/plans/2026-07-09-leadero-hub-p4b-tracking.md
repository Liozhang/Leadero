# LeaDero Hub — P4b 追踪 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 Hub tracking 功能区从 HubPlaceholder 占位改为实装——整体复用 TrackingDashboard，聚合 `tracking.*` handler 到 HubWindowBridge。

**Architecture:** tracking 整体复用 TrackingDashboard（主窗全宽 `sidebar=null`，同 P4a stats 模式）。Bridge 聚合 `tracking.*`（8 method）+ module-level helper `getItemInfo`/`enrichTrack` + `checkNow` fire-and-forget notify。`trackRequest` = 通用 `bridgeRequest`（走 `window.__bridge`），聚合后 TrackingDashboard 全家直接工作。

**Tech Stack:** TypeScript + React + TrackingStore + ChangeTracker + leadero design tokens。

**Spec:** `docs/superpowers/specs/2026-07-09-leadero-hub-p4b-tracking-design.md`
**P4a:** 已 merge master `8b00d592`（P4b 分支基线 = master）
**复制源:** TrackingWindowBridge (`src/ui/tracking/TrackingWindowBridge.ts:1-225`)

---

## 范围说明（P4b 聚焦）

P4 = tracking + search + stats（hubTypes 5 HubFunc 之三，当前都是 HubPlaceholder）。P4a = stats（done）。**P4b = tracking**。P4c = search（后续独立 plan）。

整体复用 TrackingDashboard（自包含 list/detail/changelog view 路由），**不拆 Hub 左栏**（用户确认选项 A，YAGNI；spec §7.4 左栏范式由组件内 view 路由实现）。

## notify 链路（已核实，风险解除）

`checkNow` 用 `sendNotifyToIframe('tracking.checkComplete'/'checkError')`。组件侧 `TargetList.tsx:48/52` + `TargetDetail.tsx:77/84` 用 `onBackendEvent`（`src/react/utils/bridge.ts:57-72`）监听。`onBackendEvent` 走通用 `window.__bridge.on()`（PostMessageBridge notify 订阅，research 已验证同链路）。故 `checkNow` 直接 `sendNotifyToIframe`（逐字复制），**无需额外接线**。

---

## File Structure

### 修改
| 文件 | 改动 |
|---|---|
| `src/ui/hub/HubWindowBridge.ts` | 聚合 `tracking.*` 8 method + module-level helper `getItemInfo`/`enrichTrack`/`EnrichedTrackedItem`（复制 `TrackingWindowBridge:20-71`）+ `checkNow` fire-and-forget |
| `src/react/components/Hub/HubMainArea.tsx` | `func==='tracking'` → `<TrackingDashboard/>`（stats 后、fallback 前），四元→五元 |
| `addon/content/chat/react/leadero-hub.css` | 条件 `hub-tracking-pane` wrapper（同 stats 模式，implementer 据渲染定） |

### 不改（YAGNI）
- TrackingDashboard 整体复用（自带 `tracking-*` i18n + `leadero-tracking.css` 已加载 via index.tsx）
- 不建 useTrackingHub / TrackingPane（tracking 无跨 pane 联动，view 路由在组件内）
- 不改 TrackingWindowBridge（独立窗口仍用原 bridge；Hub 聚合是**复制**非迁移）

---

## Task 1: HubWindowBridge 聚合 tracking.*

**Files:**
- Modify: `src/ui/hub/HubWindowBridge.ts`

- [ ] **Step 1: 加 import + module-level helper + interface（从 TrackingWindowBridge 复制）**

读 `src/ui/tracking/TrackingWindowBridge.ts:18-71`（复制源）。

(a) HubWindowBridge.ts 顶部 import 区（现有 `import { extractSessionReport, toResearchSessionSummary } from '../../core/pipeline/sessionAdapters';` 之后）加：
```typescript
import type { TrackedItem } from '../../core/tracking/types';
```

(b) module-level 区（现有 `extractReport` 函数之后、`export class` 之前）逐字复制 `TrackingWindowBridge:20-71`：
- `interface EnrichedTrackedItem { ... }`（:20-31）
- `async function getItemInfo(itemId: number): Promise<{ title: string; itemType: string; url: string; } | null> { ... }`（:33-49）
- `async function enrichTrack(track: TrackedItem): Promise<EnrichedTrackedItem> { ... }`（:51-71，内部 `import('../../core/tracking/TrackingStore')`）

> **核对（关键）**：HubWindowBridge 与 TrackingWindowBridge 同在 `src/ui/<dir>/`，到 `src/core/tracking/types` 和 `src/core/tracking/TrackingStore` 都是 `../../core/...`，**路径一致，逐字复制无需改路径**。

- [ ] **Step 2: handleRequest switch 加 tracking.* case**

在 stats 区块（`profile.clear` case，当前 :477-482）之后、`default`（当前 :483）之前，加分组注释 + 完整复制 `TrackingWindowBridge:90-203` 的 8 个 case（**逐字复制，跳过 `locale.getString`/`locale.getAll` :206-214，Hub 已有**）：

```typescript
        // === 追踪（P4b：聚合 TrackingWindowBridge） ===
        case 'tracking.getTargets': { ... }        // 复制 :90-105
        case 'tracking.removeTarget': { ... }      // 复制 :108-116
        case 'tracking.toggleTarget': { ... }      // 复制 :119-126
        case 'tracking.getEvents': { ... }         // 复制 :129-142
        case 'tracking.getAllEvents': { ... }      // 复制 :145-160
        case 'tracking.markEventRead': { ... }     // 复制 :163-169
        case 'tracking.getUnreadCount': { ... }    // 复制 :172-177
        case 'tracking.checkNow': { ... }          // 复制 :180-203
```

> **关键 1（checkNow fire-and-forget，逐字保留）**：立即 `sendResponse(id, { started: true }, ...)` → async IIFE `ChangeTracker.checkItem` → 成功 `sendNotifyToIframe('tracking.checkComplete', { itemId })` / 失败 `sendNotifyToIframe('tracking.checkError', { itemId, error })` → `return`（跳过统一 sendResponse）。`sendNotifyToIframe` 是 BaseWindowBridge 方法，HubWindowBridge override 仅 throttle `research.progress`，tracking.notify 不被 throttle 直接发（链路已核实，见上「notify 链路」）。
>
> **关键 2（无字段改名）**：tracking 不用 store 缓存字段（每次直接 `import('../../core/tracking/TrackingStore')` / `ChangeTracker`），与 P4a 的 `this.store`→`this.usageStore` 不同——**无任何 this 字段需改**。
>
> **关键 3（locale 跳过）**：`locale.getString`（Hub :378 用 buildLeaderoAPI）/ `locale.getAll`（Hub :83 用 resolveAllLocaleKeys）已存在，**不复制** TrackingWindowBridge:206-214。
>
> **关键 4（helper 调用）**：`tracking.getTargets` 内调 `enrichTrack`（Step 1 复制的 module-level helper），逐字保留。

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit` → PASS（0 error）

- [ ] **Step 4: Commit**

```bash
git add src/ui/hub/HubWindowBridge.ts
git commit -m "✨ feat(hub): P4b Task 1 — HubWindowBridge 聚合 tracking.* handler"
```

---

## Task 2: HubMainArea tracking → TrackingDashboard

**Files:**
- Modify: `src/react/components/Hub/HubMainArea.tsx`

- [ ] **Step 1: 加 tracking 分支（四元→五元）**

读 `src/react/components/Hub/HubMainArea.tsx`（当前四元 graph/research/stats/fallback）。import TrackingDashboard（UsageDashboard import 之后）+ 加 tracking 分支（stats 后、fallback 前）：

```tsx
import { TrackingDashboard } from '../Tracking/TrackingDashboard';
```
hub-content 四元改五元：
```tsx
{func === 'graph' ? (
  <GraphPane domainId="" />
) : func === 'research' ? (
  <ResearchPane />
) : func === 'stats' ? (
  <div className="hub-stats-pane">
    <UsageDashboard />
  </div>
) : func === 'tracking' ? (
  <TrackingDashboard />
) : (
  <HubPlaceholder func={func} />
)}
```

> **TrackingDashboard 无 props**（自包含 view 路由 `list`/`changelog`/`detail`，`export const TrackingDashboard: React.FC = () =>`）。import 路径 `../Tracking/TrackingDashboard`（HubMainArea 在 `src/react/components/Hub/`，TrackingDashboard 在 `src/react/components/Tracking/`）。
>
> **注意**：tracking 分支先裸渲染 `<TrackingDashboard/>`（不加 wrapper），Task 3 再决定是否包 `hub-tracking-pane` wrapper（同 P4a 流程：Task 2 纯接入，Task 3 条件 CSS）。

- [ ] **Step 2: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Hub/HubMainArea.tsx
git commit -m "✨ feat(hub): P4b Task 2 — HubMainArea tracking → TrackingDashboard"
```

---

## Task 3: 验证 + 条件 CSS

**Files:** 无（验证）或 `addon/content/chat/react/leadero-hub.css` + `src/react/components/Hub/HubMainArea.tsx`（如需 wrapper）

- [ ] **Step 1: build**

Run: `npm run build` → 成功（check-css-scope + gen-locale-keys + tsc + webpack）

- [ ] **Step 2: CSS wrapper（条件性，implementer 据 build 后代码分析决定）**

`tracking-dashboard` 根已 `height: 100%`（`leadero-tracking.css:13`，**非 100vh**），无 P4a 那个溢出问题。但作为 `hub-content`（row flex, `overflow:hidden`）的 item，可能需 wrapper 确保 flex 撑满（同 stats 模式）。

**implementer 读 `leadero-tracking.css:10-22`（.tracking-dashboard）+ `leadero-hub.css:255-260`（.hub-content）判断**：
- 若 TrackingDashboard 裸挂入 hub-content 布局正常（tracking-dashboard `height:100%` + hub-content flex 已够），**跳过 wrapper**（与 P4a 不同，P4a 必须覆盖 100vh）。
- 若需确保水平 flex 撑满，加 wrapper（同 stats）：

HubMainArea tracking 分支包 wrapper：
```tsx
) : func === 'tracking' ? (
  <div className="hub-tracking-pane">
    <TrackingDashboard />
  </div>
) : (
```
+ leadero-hub.css（`hub-stats-pane` 规则后）：
```css
/* ==================== Tracking Pane（P4b：整体复用 TrackingDashboard） ==================== */
/* tracking-dashboard 已 height:100%（leadero-tracking.css:13，非 100vh），无需覆盖 height。
   wrapper 仅管 flex 撑满 hub-content（同 hub-stats-pane 模式）。 */
.leadero-root .hub-tracking-pane {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
```
> **与 P4a 差异**：**不覆盖 `.tracking-dashboard` 的 height**（它已 `100%` 正确）。wrapper 只做 flex 撑满。CSS 规范同 P4a Task 3（`.leadero-root` 起始、全 token、禁渐变/毛玻璃）。

- [ ] **Step 3: Zotero 加载验证（不实测，仅加载确认）**

Run: `npm test` → 插件加载无错（既有 pass + 7 domain-lens-store flaky 与 P4b 无关，同 P4a）

- [ ] **Step 4: Commit（如加 wrapper/CSS）**

```bash
git add src/react/components/Hub/HubMainArea.tsx addon/content/chat/react/leadero-hub.css
git commit -m "✨ feat(hub): P4b Task 3 — tracking pane wrapper（如需）"
```
（若无 wrapper 改动，跳过 commit，Task 3 仅验证。）

---

## Self-Review

**1. Spec 覆盖**
- 整体复用 TrackingDashboard（主窗全宽）→ Task 2 ✓
- Bridge 聚合 tracking.*（8 method + helper + checkNow notify）→ Task 1 ✓
- 条件 wrapper → Task 3 ✓
- notify 链路 → 已核实（onBackendEvent 通用），Task 1 checkNow 逐字复制 ✓
- 不拆 Hub 左栏（YAGNI）→ 整体复用，无 Context store ✓

**2. Placeholder 扫描**
- Task 3 CSS 标"条件性，implementer 据渲染定"——可接受（同 P4a Task 3，且给出明确判断标准：读 tracking-dashboard height:100% + hub-content flex）
- Task 1 helper/case 用行号引用（复制源明确）+ 关键改动点列出——同 P4a plan 风格，可执行
- 无 TBD/TODO

**3. 类型一致**
- `TrackedItem` import（Task 1 Step 1）→ `enrichTrack(track: TrackedItem)` 用 ✓
- `EnrichedTrackedItem` interface → `enrichTrack` 返回 + `getTargets` 结果 ✓
- TrackingDashboard 无 props → HubMainArea 不传 ✓
- import 路径 `../../core/tracking/...` 同级一致（Hub 与 Tracking bridge 同在 src/ui/）✓

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-09-leadero-hub-p4b-tracking.md`.

**执行方式**：subagent-driven（每 task implementer + 两阶段 review），同 P4a。

**分支**：`feature/leadero-hub-p4b`（从 master `8b00d592` 开，已建）

> **关键提醒**：
> - Task 1：复制 `TrackingWindowBridge:18-71`（import + interface + 2 helper）+ `:90-203`（8 case，跳过 locale）。checkNow 逐字保留 fire-and-forget + sendNotifyToIframe。**无新字段**（与 P4a 不同）。import 路径同级无需改。
> - Task 2：TrackingDashboard 整体挂入，五元。先裸渲染（Task 3 再 wrapper）。
> - Task 3：wrapper 条件性，**不需覆盖 height**（tracking-dashboard 已 100%，与 P4a 覆盖 100vh 不同）。
> - P4b 不实测（同 P4a，P7 兜底）。
> - P4c search 后续独立 plan。
> - HubWindowBridge 加 P4b 后 ~570 行（P4a 492 + ~80），过 500「考虑拆分」门槛——P4b 不拆（聚合 bridge 设计，YAGNI），记观察，P4c 后或 P5 前考虑提取 handler 模块。
