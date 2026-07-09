# LeaDero Hub — P4b 追踪 Design Spec

> **状态**：设计已确认（用户 2026-07-09），待 writing-plans 转实施计划。
> **前置**：P4a stats 已 merge master（`8b00d592`）。
> **执行方式**：subagent-driven（每 task implementer + 两阶段 review），同 P4a。
> **分支**：`feature/leadero-hub-p4b`（从 master `8b00d592` 开）。

## Goal

把 Hub 的 tracking 功能区从 HubPlaceholder 占位改为实装——**整体复用**既有 `TrackingDashboard` 组件，聚合 `tracking.*` handler 到 HubWindowBridge。

## Architecture

**整体复用模式（同 P4a stats）**：Hub tracking 主窗 = `<TrackingDashboard/>`（自带 list/detail/changelog view 路由 + TargetList/TargetDetail/ChangeLogView 子组件），`sidebar=null`（主窗全宽）。

**为什么不按 spec §7.4 拆分左栏+主窗**：
- `TrackingDashboard` 实现已是自包含 view 路由（list↔detail↔changelog 在组件内切换），独立窗口已验证可用
- 拆分到 Hub 左栏需重构既有自洽组件 + Context store（同 P3 research），YAGNI
- `trackRequest` = 通用 `bridgeRequest`（走 `window.__bridge`），聚合到 HubWindowBridge 后直接工作，无需专属句柄
- 用户 2026-07-09 确认选项 A（整体复用，主窗全宽）

> 注：spec §7.4「左栏列表 + 主窗 diff」是早期桌面范式设计意图；实现层 TrackingDashboard 选择了移动端式 view 路由。P4b 尊重实现（整体复用），与 P4a plan 修正 spec §17「过时描述」同一思路。

## 范围（P4b 聚焦）

P4 = tracking + search + stats（hubTypes 5 HubFunc 之三，当前都是 HubPlaceholder）。P4a = stats（done）。**P4b = tracking**。P4c = search（后续独立 plan）。

## 关键技术事实（探索已确认）

1. **`trackRequest` = `bridgeRequest`**（`src/react/utils/trackingBridge.ts:9` `export { bridgeRequest as trackRequest }`）——走 `window.__bridge`（Hub 共享），非专属句柄。聚合后 TrackingDashboard 全家直接工作。
2. **`tracking-dashboard` 根 `height: 100%`**（`leadero-tracking.css:13`，**非 100vh**）——容器友好，无 P4a 那个 100vh 溢出问题。
3. **TrackingDashboard 自包含**——view 路由 `list`/`changelog`/`detail`，子组件 TargetList / TargetDetail / ChangeLogView。
4. **`checkNow` 是 fire-and-forget**——`sendNotifyToIframe('tracking.checkComplete'/'checkError')`，类似 research 模式（非 stats 纯查询）。
5. **TrackingWindowBridge 9 个 method**：`getTargets` / `removeTarget` / `toggleTarget` / `getEvents` / `getAllEvents` / `markEventRead` / `getUnreadCount` / `checkNow` + `locale.getString`/`getAll`（Hub 已有）。
6. **module-level helper**：`getItemInfo` + `enrichTrack`（`TrackingWindowBridge:33-71`，tracking 业务逻辑；`enrichTrack` 依赖 `TrackingStore.countUnreadEvents`/`countEventsInTimeRange`）。

## File Structure

### 修改
| 文件 | 改动 |
|---|---|
| `src/ui/hub/HubWindowBridge.ts` | 聚合 `tracking.*` 8 method + module-level helper `getItemInfo`/`enrichTrack`（复制自 `TrackingWindowBridge:33-71`）+ `checkNow` fire-and-forget notify |
| `src/react/components/Hub/HubMainArea.tsx` | `func==='tracking'` → 渲染 `<TrackingDashboard/>`（stats 后、fallback 前），四元→五元 |
| `addon/content/chat/react/leadero-hub.css` | 条件：`hub-tracking-pane` wrapper（同 stats 模式，implementer 据渲染定） |

### 不改（YAGNI）
- TrackingDashboard 整体复用（自带 `tracking-*` i18n + `leadero-tracking.css` 已加载 via index.tsx）
- 不建 useTrackingHub / TrackingPane（tracking 无跨 pane 联动，view 路由在组件内）
- 不改 TrackingWindowBridge（独立窗口仍用原 bridge；Hub 聚合是**复制**非迁移）

## Task 分解（3 task，镜像 P4a）

### Task 1: HubWindowBridge 聚合 tracking.*
- 复制 module-level helper `getItemInfo` + `enrichTrack`（`TrackingWindowBridge:33-71`）
- 加 8 个 case（`getTargets`/`removeTarget`/`toggleTarget`/`getEvents`/`getAllEvents`/`markEventRead`/`getUnreadCount`/`checkNow`），插入 `default` 前
- `checkNow` 逐字保留 fire-and-forget + `sendNotifyToIframe('tracking.checkComplete'/'checkError')`
- 跳过 `locale.getString`/`getAll`（Hub 已有，用 buildLeaderoAPI/resolveAllLocaleKeys）
- 无新字段（tracking 无 store 缓存，每次直接 listAllTracks）
- 验证 `npx tsc --noEmit` + commit

### Task 2: HubMainArea tracking → TrackingDashboard
- `import { TrackingDashboard } from '../Tracking/TrackingDashboard';`
- 五元：`graph → research → stats → tracking → fallback`
- 不传 props（TrackingDashboard 无 props）
- 验证 tsc + commit

### Task 3: 验证 + 条件 CSS
- `npm run build`（check-css-scope + gen-locale-keys + tsc + webpack）
- 条件 `hub-tracking-pane` wrapper：`tracking-dashboard` 已 `height:100%`，wrapper 主要 `flex:1; min-width:0; min-height:0` 撑满 hub-content；**大概率不需覆盖 height**（与 P4a 不同）。implementer 据渲染定。
- `npm test` 加载验证
- 条件 commit（如加 wrapper）

## 子决策

1. **helper 复制 vs 共享模块**：**复制** `getItemInfo`/`enrichTrack` 到 HubWindowBridge。理由：与 P4a 一致 + 重复仅 2 处未达 ≥3 阈值 + 不改既有 TrackingWindowBridge（YAGNI）。
2. **CSS wrapper**：加 `hub-tracking-pane`（条件性）。`tracking-dashboard` 已 `height:100%`，wrapper 主要管 `flex:1` 水平撑满；预期不需覆盖 height（与 P4a 的 100vh 覆盖不同）。

## 风险 / 验证点（plan 阶段核实）

1. **checkNow notify 转发链**：HubWindowBridge.`sendNotifyToIframe` 发 `tracking.checkComplete`/`checkError` 到 Hub iframe。需确认 TargetList/TargetDetail/ChangeLogView **监听**这些 notify 并刷新（plan 读组件确认监听方 + 刷新逻辑）。HubWindowBridge 的 `sendNotifyToIframe` override 只 throttle `research.progress`，tracking.notify 不被 throttle，直接发——需确认 BaseWindowBridge 的 notify 到达 iframe 后组件能收。
2. **enrichTrack 依赖**：`TrackingStore.countUnreadEvents`/`countEventsInTimeRange` + `TrackedItem`/`EnrichedTrackedItem` 类型，复制时 import 路径核对（HubWindowBridge 与 TrackingWindowBridge 同在 `src/ui/<dir>/`，到 `src/core` 都是 `../../`，路径一致）。
3. **HubWindowBridge 文件大小**：P4a 后 ~490 行，P4b 加 ~80 行（8 case + 2 helper）→ ~570 行，过 500「考虑拆分」门槛。**P4b 不拆**（聚合 bridge 设计，拆分是独立重构，YAGNI），但记录此观察：P4c 后或 P5 前应考虑把各功能区 handler 提取到独立模块（如 `hubHandlers/tracking.ts`）。

## 与 P4a 差异

| 维度 | P4a stats | P4b tracking |
|---|---|---|
| method 数 | 10（usage 6 + profile 4） | 8（tracking） |
| 新字段 | `usageStore` + `_profileAbortController` | 无 |
| helper | 去 `resolveLocaleKey`（双定义规避） | 复制 `getItemInfo` + `enrichTrack` |
| 动作模式 | 纯查询 + profile abort | `checkNow` fire-and-forget notify |
| CSS | 覆盖 `height:100vh`（确定性 bug） | 预期不需覆盖（`height:100%` 已对） |

## Self-Review

- **Placeholder 扫描**：无 TBD/TODO；风险点 #1（notify 监听）标「plan 阶段核实」，是明确的后续验证而非含糊。
- **内部一致**：Architecture（整体复用）与 Task 分解（T2 整体挂入）一致；子决策与 File Structure 一致。
- **范围**：P4b 单一功能区（tracking），适合单 plan，不需拆分。
- **歧义**：「条件 CSS」在 T3 明确为「implementer 据渲染定 + 预期不需覆盖 height」，与 P4a 同模式，无歧义。
