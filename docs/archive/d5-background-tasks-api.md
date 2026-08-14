# D5 后台任务视图 — 后端 API 设计

> 范围：为独立窗口的"后台任务视图"（D5）设计后端查询 API，让前端能一览 cron 定时任务、RSS feeds、tracking 变更监控的运行状态。
> 性质：API 设计规范，含数据模型、RPC 接口、前端 client、实现优先级、以及调研中发现的连带 bug。
> 依据：对 `src/core/cron/`、`src/core/tracking/`、`src/core/zotero/feedAdapter.ts`、`src/ui/hub/HubWindowBridge.ts` 的只读调研。
> 日期：2026-08-01

---

## 一、现状结论（调研摘要）

三个子系统**完全独立**，无统一聚合，且 bridge 暴露程度差异极大：

| 子系统                 | 存储完备度                                                                             | 已有 bridge RPC                                                  | 关键缺口                                       |
| ---------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------- |
| **Cron**               | ✅ 最完备（`CronJobState` 含 nextRun/lastRun/status/error/duration/consecutiveErrors） | ❌ **零基础**（仅 pref 开关）                                    | 无任何查询 RPC                                 |
| **Tracking (unified)** | ✅ 列式表 + 索引，可 SQL 聚合                                                          | ⚠️ 有 `unifiedTracking.*`（仅 HubWindowBridge，chat 独立窗口无） | entity 级 error 状态从不写入；nextRun 不持久化 |
| **Tracking (legacy)**  | ⚠️ JSON blob，正在废弃                                                                 | ⚠️ 有 `tracking.*`（仅 HubWindowBridge）                         | handler 的 total/分页有 bug                    |
| **Feeds**              | ⚠️ 纯代理 Zotero，无 leadero 表                                                        | ❌ **零基础**                                                    | unreadCount 是 N+1 现算                        |

**统一聚合不存在**：`hub.getHomeStats` 聚合的是 brain/research/discovery，**完全不含** cron/feeds/tracking。`TaskRegistry` 只管 agent 子任务，语义不匹配（内存态短生命周期 vs 持久化长期定义），**不复用**。

---

## 二、设计原则

1. **纯读模型聚合，不新建表**：参考 `hub.getHomeStats`，在 bridge 层聚合三个子系统的现有查询方法，产出总览 DTO。各子系统存储不改。
2. **fire-and-forget 范式统一**：手动触发（check-now / run-now / refresh-feed）走 `tracking.checkNow` 已验证的模式——立即返回 `{started:true}`，完成后 notify。**不阻塞 RPC**。
3. **按子系统分 RPC，再做总览聚合**：先暴露 `cron.*` / `feeds.*`（零基础），再补 `unifiedTracking.*` 给 chat 独立窗口（复用 Hub 已有逻辑），最后加 `backgroundTasks.getOverview` 聚合三者。
4. **过滤内部占位任务**：cron 列表需排除 legacy tracking 的 `Item Tracker: #<id>` 和 discovery 的 `__discovery_domain__` 等 systemEvent 占位锚点（按 payload.kind 或 description marker），只显示用户创建的任务。

---

## 三、数据模型（总览 DTO）

### `BackgroundTaskOverview`（聚合总览）

```ts
interface BackgroundTaskOverview {
  cron: {
    total: number; // 用户任务数（排除占位锚点）
    enabled: number; // enabled=true 的
    failing: number; // lastStatus==='error' 的
    nextRunAt: number | null; // 最近一个待执行时间
  };
  feeds: {
    total: number; // 订阅源数
    unread: number; // 全局未读总数
    errors: number; // lastError 非空的
    nextUpdate: number | null; // 最近一个预计刷新（lastUpdate + refreshInterval）
  };
  tracking: {
    totalEntities: number; // unified trackable entities
    unread: number; // unified 未读事件数
    failing: number; // ⚠️ 当前恒为 0（见已知缺口 T-1）
    legacyItems: number; // legacy tracked items（迁移期并存）
  };
  services: {
    cron: "healthy" | "failed" | "disabled"; // 来自 appStateManager + pref
    tracking: "healthy" | "failed";
    feeds: "healthy" | "failed"; // 探测 Zotero.Feeds 可用性
  };
}
```

### `CronTaskSummary`（cron 详情）

```ts
interface CronTaskSummary {
  id: string;
  name: string;
  enabled: boolean;
  description?: string;
  scheduleText: string; // human-friendly（cron handler 已有 parseSchedule）
  nextRunAt: number | null;
  lastRunAt: number | null;
  lastStatus: "ok" | "error" | "skipped" | null;
  lastError?: string;
  consecutiveErrors: number;
}
```

> 字段全部来自 `CronJob` + `CronJobState`（`src/core/cron/types.ts`），比现有 `cronListJobs` handler 保留更多字段（后者丢了 lastError/consecutiveErrors/description）。

### `FeedSummary`（已有，`src/types/feeds.ts:44-52`）

```ts
interface FeedSummary {
  key: string;
  name: string;
  url: string;
  itemCount: number;
  unreadCount: number;
  lastUpdate: number | null;
  lastError: string | null;
}
```

> 新增计算字段 `nextUpdate?: number`（= lastUpdate + refreshInterval\*3600e3，API 层算）。

---

## 四、RPC 接口设计

全部挂在 **SidebarBridge / ChatWindowBridge 共享的 handler 层**（`src/bridge/handlers/`），通过 `registerHandlers` 注册，两种窗口都能调。

### 4.1 Cron（新建）

| RPC           | 入参                            | 返回                      | 说明                                                                                              |
| ------------- | ------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------- |
| `cron.list`   | `{ includeInternal?: boolean }` | `CronTaskSummary[]`       | 列用户任务；`includeInternal=false`（默认）时过滤 systemEvent 占位（legacy tracking / discovery） |
| `cron.get`    | `{ id }`                        | `CronTaskSummary \| null` | 单个                                                                                              |
| `cron.runNow` | `{ id }`                        | `{ started: true }`       | **fire-and-forget**：立即返回，完成后 notify `cron.runComplete`（含 success/error）               |
| `cron.toggle` | `{ id, enabled }`               | `{ updated: true }`       | 启用/禁用                                                                                         |
| `cron.delete` | `{ id }`                        | `{ deleted: true }`       |                                                                                                   |

**实现要点**：

- `cron.list` 调 `CronScheduler.listJobs()`，在 handler 层过滤 `payload.kind === 'systemEvent'`（排除占位）+ map 成 `CronTaskSummary`（保留 lastError/consecutiveErrors）。
- `cron.runNow` 复用 `tracking.checkNow` 的范式（HubWindowBridge:873-900）：立即返回，异步调 `CronScheduler.runJob`，完成后 `ctx.notify('progress', {type:'cron_runComplete', id, success, error})`。

### 4.2 Feeds（新建）

| RPC                 | 入参      | 返回                             | 说明                                                  |
| ------------------- | --------- | -------------------------------- | ----------------------------------------------------- |
| `feeds.list`        | —         | `FeedSummary[]`（含 nextUpdate） | 调 `FeedAdapter.getAllFeeds()`，API 层补算 nextUpdate |
| `feeds.unreadCount` | —         | `{ total: number }`              | **优化路径**：避免 getAllFeeds 的 N+1（见 F-1）       |
| `feeds.refresh`     | `{ key }` | `{ started: true }`              | fire-and-forget，notify `feeds.refreshComplete`       |
| `feeds.markRead`    | `{ key }` | `{ updated: true }`              | 调 `FeedAdapter.markFeedRead(key)`                    |

**实现要点**：

- `feeds.list` 复用 `getAllFeeds()`（feedTools.ts:76-104 已有），但 **unreadCount 的 N+1 问题**（feedAdapter.ts:88-89 对每个 feed 全量 getItems）需优化（F-1）。
- `nextUpdate`：`lastUpdate ? lastUpdate + refreshInterval*3600e3 : null`。

### 4.3 Tracking（复用 Hub 已有，迁移到共享 handler）

tracking 的 `unifiedTracking.*` 和 `tracking.*` RPC **当前只注册在 HubWindowBridge**。D5 需要把它们**下沉到共享 handler 层**（`src/bridge/handlers/trackingRpc.ts` 新建），让 SidebarBridge 和 ChatWindowBridge 都能用。

涉及的 RPC（从 HubWindowBridge 平移）：

- `unifiedTracking.getEntities` / `getEvents` / `unreadCount` / `rollup` / `markRead` / `checkNow` / `trackEntity` / `untrackEntity`
- `tracking.getTargets` / `getEvents` / `markEventRead` / `checkNow`（legacy，迁移期保留）

**不复制代码**：把 HubWindowBridge 里的 case 分支抽成独立 handler 函数，两处 bridge 都注册。

### 4.4 总览聚合（新建）

| RPC                           | 入参 | 返回                     | 说明                         |
| ----------------------------- | ---- | ------------------------ | ---------------------------- |
| `backgroundTasks.getOverview` | —    | `BackgroundTaskOverview` | 并行调三个子系统的查询，聚合 |

**实现**（参考 `hub.getHomeStats` 的并行聚合模式）：

```ts
async function handleBackgroundTasksOverview(
  ctx,
): Promise<BackgroundTaskOverview> {
  const [cronJobs, feeds, trackableEntities, unreadEvents] = await Promise.all([
    cronScheduler.listJobs().catch(() => []),
    feedAdapter.getAllFeeds().catch(() => []),
    entityStore.listTrackable().catch(() => []),
    eventStore.unreadCount().catch(() => 0),
  ]);
  // 过滤 cron 占位、计算 feeds nextUpdate/unread、组装 services 状态...
}
```

---

## 五、前端 Client

新建 `src/react/utils/backgroundTasksBridge.ts`（仿 `trackingBridge.ts` 模式）：

```ts
export const backgroundTasks = {
  getOverview: () =>
    request<BackgroundTaskOverview>("backgroundTasks.getOverview"),
  cron: {
    list: () => request<CronTaskSummary[]>("cron.list"),
    runNow: (id: string) => request("cron.runNow", { id }),
    toggle: (id: string, enabled: boolean) =>
      request("cron.toggle", { id, enabled }),
  },
  feeds: {
    list: () => request<FeedSummary[]>("feeds.list"),
    refresh: (key: string) => request("feeds.refresh", { key }),
    markRead: (key: string) => request("feeds.markRead", { key }),
  },
};
```

订阅完成通知（复用现有 bridge.on('progress') 机制）：

- `cron_runComplete` → 刷新 cron.list
- `feeds_refreshComplete` → 刷新 feeds.list
- `tracking.checkComplete` → 刷新 overview（已有）

---

## 六、UI 组件（D5 前端，本文档简述）

挂在 D4 操作面板下方（独立窗口右侧）：

```
ActionPanel
├── OverlayCards（审批，D4 已做）
└── BackgroundTasksSection（D5 新增）
    ├── 🔄 运行中 (overview)
    │   ├── Cron: 3 任务，1 失败，下次 2h后
    │   ├── Feeds: 5 源，12 未读
    │   └── Tracking: 8 实体，3 未读
    └── [展开详情] → 各子系统的任务列表 + 手动触发按钮
```

数据获取：`useEffect` 调 `backgroundTasks.getOverview()`，30s 轮询 + 事件驱动刷新。

---

## 七、已知缺口与连带 Bug（实现时建议一并修）

### 存储层缺口（影响 API 数据完整性）

| ID      | 缺口                                                                              | 影响                               | 建议                                                                                 |
| ------- | --------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------ |
| **T-1** | tracking entity 的 `error` 状态从不写入（checkEntity 失败只进内存 failureCounts） | `overview.tracking.failing` 恒为 0 | 在 checkEntity 的 catch 里 `entityStore.update(id, {status:'error'})`，成功后恢复    |
| **T-2** | tracking unified 的 nextRun 不持久化（重启后 anchors 重置）                       | "下次检查时间"重启后跳变           | 短期：API 不展示 nextRun，只展示 lastActiveAt；长期：持久化到 entity metadata        |
| **C-1** | cron 无执行历史表（只留最后一次）                                                 | 无法看"最近几次运行"               | 若需要历史，新建 `leadero_cron_runs` 表；MVP 不做                                    |
| **F-1** | feeds unreadCount 是 N+1 现算（每 feed 全量 getItems）                            | overview 高频轮询慢                | 用 Zotero SQL 直接 `SELECT COUNT(*) FROM feedItems WHERE feedID=? AND isRead=0` 聚合 |

### 连带 Bug（调研中发现，与 API 正确性相关）

| ID      | Bug                                                                                                              | 位置                                          | 影响                                                              |
| ------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------- |
| **B-1** | `DiscoveryCronManager.tickPendingJobs` 调 `scheduler.listEnabled()`（CronScheduler 无此方法，只有 CronStore 有） | `DiscoveryCronManager.ts:172`                 | discovery 定时挖矿每 60s 抛 TypeError 被 catch 吞掉，**从未生效** |
| **B-2** | `listItemChanges` 的 `total` 是页长不是总数                                                                      | `handlers/tracking.ts:209`                    | 前端无法正确分页（应像 HubWindowBridge:835 那样并行 countEvents） |
| **B-3** | `rollupUnread` 的 `entityName` 永远 undefined（声明了未填充）                                                    | `EventAggregator.ts:90-95`                    | unifiedTracking.rollup 前端显示不出实体名                         |
| **B-4** | `EventStore` 的 limit 在 JS 层 slice，SQL 无 LIMIT                                                               | `EventStore.ts:149/155/164/193/203`           | 全表扫描，事件量大时性能地雷                                      |
| **B-5** | `listTrackedItems` 的 itemType 过滤在分页之后                                                                    | `handlers/tracking.ts:147 slice → 154 filter` | 带 itemType 时分页语义错误                                        |

**建议**：B-2/B-3/B-4 直接影响 D5 API 数据正确性，实现时一并修；B-1 是 discovery 的独立 bug，单独处理。

---

## 八、实现优先级

| 阶段   | 做什么                                                                      | 依赖                 |
| ------ | --------------------------------------------------------------------------- | -------------------- |
| **P0** | `cron.list` + `cron.runNow` + `cron.toggle`（bridge handler + 前端 client） | 无                   |
| **P0** | `feeds.list` + `feeds.refresh`（bridge handler + 前端 client）              | 无                   |
| **P0** | tracking RPC 下沉到共享 handler（从 HubWindowBridge 平移）                  | 无                   |
| **P1** | `backgroundTasks.getOverview` 聚合                                          | P0 三项完成          |
| **P1** | 前端 BackgroundTasksSection 组件（挂 D4 操作面板）                          | getOverview          |
| **P1** | 修 B-2/B-3（rollup entityName + listItemChanges total）                     | 与 tracking 下沉同步 |
| **P2** | 修 T-1（tracking error 状态写入）                                           | 改 checkEntity       |
| **P2** | 修 F-1（feeds unreadCount N+1 优化）                                        | 用 Zotero SQL        |
| **P3** | 修 B-1（discovery listEnabled）                                             | 独立                 |

---

## 九、语义坑（实现时注意）

1. **legacy 与 unified tracking 并存**：`tracking.getTargets`（item-based）和 `unifiedTracking.getEntities`（entity-based）是两个不相交数据源。overview 的 `tracking.totalEntities` 取 unified，`tracking.legacyItems` 单独列（迁移期过渡）。
2. **cron 占位过滤**：legacy tracking 的 `Item Tracker: #<id>`（payload.kind='systemEvent'）和 discovery 的 domain 任务（description 含 marker）不是用户任务，`cron.list` 默认过滤，`includeInternal=true` 才返回。
3. **feeds 不归 leadero 管**：refreshInterval 的定时刷新由 Zotero 自己跑，leadero 无感知。`nextUpdate` 是推算值，不保证准确。
4. **services 状态**：`appStateManager.setServiceStatus` 有写无读，需补一个 `getServiceStatuses()` 读方法供 overview 使用。

---

## 十、改动文件清单（预估）

### 后端

- `src/bridge/handlers/cronRpc.ts`（新建：cron.\* RPC handler）
- `src/bridge/handlers/feedsRpc.ts`（新建：feeds.\* RPC handler）
- `src/bridge/handlers/trackingRpc.ts`（新建：从 HubWindowBridge 平移 tracking/unifiedTracking RPC）
- `src/bridge/handlers/backgroundTasksRpc.ts`（新建：overview 聚合）
- `src/bridge/handlers/index.ts`（注册新 handler）
- `src/core/tracking/EventAggregator.ts`（修 B-3：填充 entityName）
- `src/core/tool/builtin/handlers/tracking.ts`（修 B-2：listItemChanges total）
- `src/core/tracking/TrackingScheduler.ts`（修 T-1：checkEntity 写 error 状态）

### 前端

- `src/react/utils/backgroundTasksBridge.ts`（新建：client）
- `src/react/components/Sidebar/BackgroundTasksSection.tsx`（新建：UI 组件）
- `src/react/components/Sidebar/ChatPane.tsx`（挂到 D4 操作面板）

### 类型

- `src/types/backgroundTasks.ts`（新建：BackgroundTaskOverview / CronTaskSummary）
