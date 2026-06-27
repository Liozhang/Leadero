# Item Tracker — 给 Zotero Item 加追踪层

**Date**: 2026-06-27
**Status**: Design approved, pending implementation plan
**Owner**: Leadero
**Replaces**: Page Monitor (`leadero_page_tracks` / `leadero_page_changes`)

---

## TL;DR

Leadero 现有 Page Monitor 是"独立 URL 追踪清单"，与 Zotero 主库分离、重复造资源管理。新设计**以 Zotero 为基地**：Leadero 不再维护独立资源清单，而是给 Zotero Item 加一层「追踪状态」——用户在 Zotero 选中 Item 启用追踪，Leadero 定期检查源页面、检测变化、发通知。Backend 复用 Zotero 已有能力（Translator / FeedReader 通过 FeedAdapter 间接 / GitHub API / scrape fallback），变化检测全程**确定性、零 AI 调用**。

---

## 1. 背景与动机

### 1.1 现状问题

Leadero 现有 Page Monitor（`src/core/tracking/`）：
- 维护独立 `leadero_page_tracks` 表，存 url/name/selector 等资源描述
- 用 scrape + md5 检测变化
- 变化后调 `PromptToolExecutor` 让 AI 生成 diff 摘要

三个问题：
1. **资源清单重复**：Zotero 已经管理 Item 库（含 url/title/authors/...），Leadero 又存一份
2. **抓取能力浪费**：Zotero Translator 覆盖数千站点、社区维护、自动更新；Leadero 自己写 scrape 等于绕远路
3. **AI diff 多余**：用户场景实际只要"有/无变化"信号，AI 摘要增加 LLM 调用成本和延迟，且依赖 provider 可用性

### 1.2 Zotero 能力调研结论（已确认）

基于 Zotero 源码调研（`D:\github_code\zotero`）的关键事实：

| 事实 | 证据 |
|------|------|
| `Zotero.Item` 类 140 个方法中**没有** refresh/reTranslate/reImport/updateFromWeb | `xpcom/data/item.js` |
| FeedItem.translate() 后立即脱离 feed 追踪链 | `feedItem.js:254-264` |
| Feed 更新明确跳过已 translate 的 FeedItem | `feed.js:460-463` "already translated. Skipping" |
| items 表无 sourceURL/lastVerified/autoUpdate 追踪字段 | `schema.js:2946, 2985, 3147` |
| Translate 系统无"对已有 Item 重新翻译"API | 全局搜 reTranslate/reImport/refetch 无结果 |
| 附件快照 importFromURL 一次性，无重新抓取 | `attachments.js:523-600` |

**结论**：Zotero 的 36 种 ItemType 全部是**一次性静态快照**，零追踪能力。这是 Leadero 要填的空白。

### 1.3 Leadero 已有相关能力（重要发现）

`src/core/tool/builtin/feedTools.ts` 已实现完整 RSS 工具栈：
- `rss-subscribe / rss-list-feeds / rss-update-feed / rss-list-items / rss-read-article / discover-rss-feeds / rss-score-relevance`
- 通过 `FeedAdapter`（`src/core/zotero/feedAdapter.ts`）封装 `Zotero.Feed`

**含义**：feed 内容订阅场景已经覆盖。新 Item Tracker 只负责"单个 Zotero Item 的源页面变化追踪"，不重复 RSS 功能。

---

## 2. 关键设计决策（含 rationale）

### 2.1 以 Zotero Item 为基座（不维护独立资源清单）

**决策**：Leadero 表只存「追踪状态」（itemID + lastHash + monitoring_mode），不存资源描述（title/authors/url 等），这些实时读 `Zotero.Item`。

**为什么**：
- 避免数据冗余和同步问题（Item 改了 title 不用同步到 Leadero）
- 删除 Item 时级联清理简单（按 itemID 删一行）
- Leadero 表永远不会和 Zotero 数据冲突

**为什么不**：维持原"独立 URL 清单"会让 Leadero 成为另一个迷你 Zotero，重复造轮子。

### 2.2 严格只追踪 Zotero Item（不接受独立 URL）

**决策**：`track-item` 工具的输入必须是 `itemID`，不接受裸 URL。用户想追踪一个 URL 必须先用 Zotero 原生方式导入为 Item。

**为什么**：
- 强制工作流统一（所有"我关注的资源"都在 Zotero 库里）
- 数据模型简单（itemID 为主键，1:1 关联）
- 概念清晰（Leadero 是 Item 的 superpower，不是替代品）

**代价**：用户看到感兴趣的 URL 必须先导入 Zotero 才能追踪。但 Zotero 导入已经是一键操作（浏览器 connector / `rss-read-article` / drag&drop），代价可接受。

### 2.3 变化检测全程不用 AI

**决策**：删除原 `summarizeChange / buildDiffTool / PromptToolExecutor` 调用。Backend 用确定性抓取（Translator 是 JS 翻译器不是 AI；GitHub API 是结构化；scrape 是 HTML+hash），detectChange 是纯函数。

**为什么**：
- 用户场景实际只要"有/无变化"信号（用户在 brainstorming 阶段明确确认）
- 不依赖 LLM provider 可用性，更稳定
- 节省 LLM 调用成本和延迟
- `fieldChanges`（结构化字段对比，如 `date: A→B`）作为可选轻量提示，是确定性 diff 不是 AI

### 2.4 Backend 自动选择（不允许用户覆盖）

**决策**：按 `item.itemType + item.url` 自动选 Backend，移除 `backendHint` 字段。

**为什么**：
- 减少用户认知负担
- 避免"用户选错 backend 导致检测失败"
- 边界 case（如 GitHub 私有仓库）由 Backend 自己报错，不需要用户预先判断

### 2.5 监控模式二元开关（active / passive）

**决策**：每条追踪记录有 `monitoringMode: 'active' | 'passive'`。active 注册 cron 定期检查；passive 仅存储，手动触发。

**为什么**：
- 满足"是否长期跟踪由用户设定"的需求
- 二元比"多频率档位"简单，比"持续/有期限/仅记录三档"少一个状态
- 频率由 `frequency` 字段独立控制（hourly/daily/weekly/monthly）

### 2.6 数据库 schema v1→v2 废弃旧表

**决策**：`SCHEMA_VERSION` 升到 2 时 `DROP TABLE leadero_page_tracks` + `leadero_page_changes`。不保留旧数据。

**为什么**：
- 旧设计基于 URL，新设计基于 Item，语义不兼容
- 严格"只追踪 Item"意味着旧数据无法直接迁移（必须先有 Zotero Item）
- 保留旧表会增加长期维护负担

**代价**：用户已有的 page monitor 追踪数据会丢失。需要 release note 显著提示。

### 2.7 FeedBackend 去掉（最终 Backend 数 = 3）

**决策**：Backend 仅 3 个——`TranslatorBackend / RepoBackend / ScrapeBackend`，不再有 `FeedBackend`。

**为什么**：
- Leadero 已有 `rss-*` 工具栈专门处理 feed 订阅
- "追踪某 Item 的 url 是 feed"场景几乎不存在（用户会用 `rss-subscribe`）
- 减少 backend 数量简化决策逻辑

---

## 3. 架构总览

```
┌─────────────────────────────────────────────────────────────────┐
│  Zotero Item 库（基座，已存在，Leadero 不碰）                       │
│  items 表 + ItemData + attachments + 36 种 ItemType              │
└────────────────────┬────────────────────────────────────────────┘
                     │ 1:1 关联（Leadero 新表 FK 指向 itemID）
┌────────────────────┴────────────────────────────────────────────┐
│  Leadero 追踪层（仅做 Zotero 没做的事）                            │
│                                                                   │
│  数据层                                                           │
│    leadero_item_tracks   (item_id PK, monitoring_mode, last_hash)│
│    leadero_item_changes  (id, item_id FK, change_type, read)     │
├──────────────────────────────────────────────────────────────────┤
│  引擎层（ChangeTracker 重构）                                      │
│    trackItem / untrackItem / checkItem                           │
│       │                                                          │
│       ▼ 委托                                                     │
│    ResourceBackend 接口（按 Item.itemType + url 自动选）           │
│       ├─ TranslatorBackend  调 Zotero.Translators（默认优先）      │
│       ├─ RepoBackend        GitHub Releases API                  │
│       └─ ScrapeBackend      scrape + md5（fallback）              │
├──────────────────────────────────────────────────────────────────┤
│  调度层（CronScheduler 复用）                                      │
│    active mode  → 注册 cron job                                  │
│    passive mode → 不注册，仅手动触发                               │
├──────────────────────────────────────────────────────────────────┤
│  通知层（NotificationHelper 复用）                                 │
└──────────────────────────────────────────────────────────────────┘
                     │
┌────────────────────┴────────────────────────────────────────────┐
│  UI 层（双入口）                                                   │
│                                                                   │
│  入口 1：Zotero Item 右键菜单（主要入口）                            │
│    Track this item / Untrack / Check now                          │
│                                                                   │
│  入口 2：Leadero 独立窗口                                          │
│    Tracked Items Dashboard（已追踪 Item 列表 + 变化时间线）          │
│    不再有"添加 URL"表单                                            │
├──────────────────────────────────────────────────────────────────┤
│  原子工具层（注册到 Leadero tool 系统，AI agent 可调用）             │
│    track-item / untrack-item / list-tracked-items                │
│    list-item-changes / check-item-now                            │
└──────────────────────────────────────────────────────────────────┘
```

### 职责边界

| 谁 | 做什么 |
|----|--------|
| Zotero | Item 生命周期管理、元数据抓取（Translator）、ItemType 分类 |
| Leadero 追踪层 | 仅管理「追踪状态 + 变化检测 + 通知」，从不存储 Item 本身 |
| Translator | 抓取层完全委托，Leadero 调用结果做 hash 对比 |

### Leadero 表里不存的字段（避免重复 Zotero）

- title / creators / date / DOI / publicationTitle / url / itemType

### Leadero 表里只存的字段（追踪状态独有）

- itemId (FK) / monitoring_mode / lastHash / lastContent / lastChecked / changeCount / schedule / frequency

---

## 4. 数据模型

### 4.1 `leadero_item_tracks`（替代 `leadero_page_tracks`）

```sql
CREATE TABLE IF NOT EXISTS leadero_item_tracks (
  item_id         INTEGER PRIMARY KEY,        -- FK items.itemID（无强制，注释说明）
  monitoring_mode INTEGER NOT NULL DEFAULT 1, -- 1=active, 0=passive（查询热字段）
  last_checked    INTEGER NOT NULL DEFAULT 0, -- 用于排序"最久未检查"
  updated_at      INTEGER NOT NULL,
  data            TEXT NOT NULL               -- JSON blob，TypeScript 类型 round-trip
);

CREATE INDEX IF NOT EXISTS idx_item_tracks_mode_check
  ON leadero_item_tracks(monitoring_mode, last_checked);
```

**data blob 字段**（追踪状态独有，不重复 Zotero）：
```typescript
interface TrackedItem {
  itemId: number;              // PK，与列 item_id 同步
  schedule: string;            // cron 表达式
  frequency: 'hourly'|'daily'|'weekly'|'monthly';
  lastHash: string;            // 元数据/内容指纹
  lastContent: string;         // ≤10k 截断快照
  lastSeenUrl: string;         // 上次检查时观察到的 item.url（快照，非 Item 当前 url）
  lastChecked: number;
  changeCount: number;
  monitoringMode: 'active'|'passive';
  createdAt: number;
  updatedAt: number;
}
```

**关于 `lastSeenUrl`**：这是"上次检查时的 url 快照"，不属于"Item 的当前元数据"（当前元数据从 `Zotero.Item.url` 实时读）。它专门用于检测 url 是否变化——每次 `checkItem` 开头对比 `item.url !== trackedItem.lastSeenUrl`，若不同则视为 url 变化，清空 `lastHash` 重新 baseline。

### 4.2 `leadero_item_changes`（替代 `leadero_page_changes`）

```sql
CREATE TABLE IF NOT EXISTS leadero_item_changes (
  id          TEXT PRIMARY KEY,
  item_id     INTEGER NOT NULL,            -- 关联 Zotero items.itemID
  detected_at INTEGER NOT NULL,
  read        INTEGER NOT NULL DEFAULT 0,
  change_type TEXT NOT NULL DEFAULT 'content',  -- metadata|content|release
  data        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_item_changes_item_time
  ON leadero_item_changes(item_id, detected_at);
CREATE INDEX IF NOT EXISTS idx_item_changes_unread
  ON leadero_item_changes(read, detected_at);
CREATE INDEX IF NOT EXISTS idx_item_changes_type
  ON leadero_item_changes(change_type, detected_at);
```

**data blob 字段**：
```typescript
interface ItemChangeEvent {
  id: string;
  itemId: number;
  detectedAt: number;
  changeType: 'metadata' | 'content' | 'release';
  oldHash: string;
  newHash: string;
  fieldChanges?: Array<{ field: string; from: string; to: string }>;
  releaseTags?: string[];              // RepoBackend 新增的 tag 列表（可选）
  read: boolean;
}
```

**注意**：`diffSummary`（原 AI 生成）已删除——按"全程不用 AI"决定。

### 4.3 与现有 schema 差异

| 维度 | 旧（page_tracks） | 新（item_tracks） |
|------|-------------------|-------------------|
| 主键 | `id TEXT`（自生成） | `item_id INTEGER`（关联 Zotero Item） |
| 查询热字段 | `enabled` | `monitoring_mode` + `last_checked` |
| data 里存什么 | 完整资源信息（url/name/selector） | 仅追踪状态 |
| 变化表外键 | `track_id TEXT` | `item_id INTEGER` |
| 变化表新增字段 | — | `change_type` |

### 4.4 迁移策略

`SCHEMA_VERSION` 从 1 → 2：
1. 检测 `leadero_schema_versions` 当前版本
2. 若 `< 2`：DROP 旧表 `leadero_page_tracks` + `leadero_page_changes`
3. CREATE 新表 `leadero_item_tracks` + `leadero_item_changes`
4. UPSERT `leadero_schema_versions` 设为 2
5. 全程在 `Zotero.DB.executeTransaction` 内

**破坏性变更**：用户原有 Page Monitor 数据丢失。Release note 必须显著提示。

---

## 5. Backend 接口与实现

### 5.1 ResourceBackend 接口

```typescript
interface ResourceBackend {
  fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null>;
  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult;
}

interface BackendSnapshot {
  hash: string;        // md5 主指纹
  content?: string;    // ≤10k 截断快照
  metadata?: Record<string, string>;   // TranslatorBackend 抓的结构化字段
  releaseTags?: string[];              // RepoBackend 专用
}

interface ChangeResult {
  changed: boolean;
  changeType: 'metadata' | 'content' | 'release';
  fieldChanges?: Array<{ field: string; from: string; to: string }>;
  releaseTags?: string[];              // 新增的 tag 列表
}
```

### 5.2 三个 Backend 实现

| Backend | 输入 | 流程 | changeType |
|---------|------|------|------------|
| **TranslatorBackend**（默认优先） | `item.url` | `Zotero.Translators.getWebTranslatorsForLocation(url)` → HiddenBrowser 加载 → Translate 抓 metadata → md5(metadata) | `metadata` |
| **RepoBackend** | github.com/:owner/:repo（仅当 `item.itemType === 'computerProgram'`） | `GET /repos/:owner/:repo/releases`（带 `If-None-Match` ETag）→ 记录 tag 集合 | `release` |
| **ScrapeBackend**（fallback） | `item.url` | `fetchFullTextWithMetadata(url)` → 失败回退 `fetchWithBrowser` → md5(text) | `content` |

### 5.3 自动选择策略

```typescript
async function selectBackend(item: ZoteroItemRef): Promise<ResourceBackend> {
  // 1. GitHub 仓库
  if (item.itemType === 'computerProgram'
      && /^https?:\/\/github\.com\//i.test(item.url)) {
    return new RepoBackend();
  }
  // 2. 默认 Translator（覆盖大多数学术站点）
  const translators = await Zotero.Translators.getWebTranslatorsForLocation(item.url);
  if (translators[0]?.length > 0) {
    return new TranslatorBackend();
  }
  // 3. fallback scrape
  return new ScrapeBackend();
}
```

### 5.4 关键不变量

- Backend 是无状态 Strategy：状态在 `leadero_item_tracks` 表里
- `detectChange` 是纯函数：给定两 snapshot 输出 ChangeResult，无副作用
- Backend 抛错被上层 catch，记录到 `lastCheckError`（不入库）

### 5.5 Backend 切换 = URL 变化

Backend 选择基于 `item.itemType + item.url`，所以"Backend 切换"唯一触发源是 `item.url` 变化（itemType 用户极少改）。处理流程统一在 §6.4 描述。

---

## 6. 调度与监控模式

### 6.1 CronScheduler 集成

```typescript
const CRON_MARKER = '__item_track__:';

async function registerCronForItem(itemId: number, schedule: string): Promise<void> {
  const scheduler = await getScheduler();
  const existing = await findJobForItem(itemId);
  if (existing) {
    await scheduler.updateJob(existing.id, { schedule: { kind: 'cron', expr: schedule } });
    return;
  }
  await scheduler.addJob({
    name: `Item Tracker: #${itemId}`,
    description: `${CRON_MARKER}${itemId}`,
    enabled: true,
    schedule: { kind: 'cron', expr: schedule },
    payload: { kind: 'systemEvent', text: `[ItemTracker] Check ${itemId}` },
    context: 'command',
    deleteAfterRun: false,
  });
}
```

`CronScheduler` tick → `systemEvent` → `ChangeTracker.checkItem(itemId)`。

### 6.2 监控模式

```typescript
async function trackItem(itemId: number, opts: { mode, frequency }) {
  await Store.upsertTrack({ itemId, monitoringMode: opts.mode, schedule: cronFor(opts.frequency ?? 'daily'), ... });
  if (opts.mode === 'active') {
    await registerCronForItem(itemId, schedule);
  } else {
    await unregisterCronForItem(itemId);   // passive 必须确保不占 cron
  }
  // 播种 baseline（不触发 change event）
  ChangeTracker.checkItem(itemId, { isInitial: true }).catch(() => {});
}
```

passive 模式的检查入口：
- UI 点 "Check now" → `checkItem(itemId, { manual: true })`
- 原子工具 `check-item-now(itemID)` → 同上

### 6.3 Item 删除级联清理

```typescript
Zotero.Notifier.registerObserver({ notify(event, type, ids) {
  if (type !== 'item' || event !== 'delete') return;
  for (const itemId of ids) {
    Store.deleteTrack(itemId).catch(() => {});
    unregisterCronForItem(itemId).catch(() => {});
  }
}}, ['item']);
```

**约束**：Notifier observer 必须在 `hooks.onLoad` 阶段注册，不能在模块加载时（Gecko 启动早期 Notifier 未就绪）。

### 6.4 Item.url 变化处理（含 Backend 切换）

每次 `checkItem(itemId)` 开头对比：

```typescript
const currentItem = await Zotero.Items.getAsync(itemId);
const tracked = await Store.getTrack(itemId);
if (currentItem.url !== tracked.lastSeenUrl) {
  // URL 变了 → Backend 选择会变 → 旧 lastHash 不再适用
  await Store.updateTrack(itemId, {
    lastHash: '',
    lastSeenUrl: currentItem.url,
    lastContent: '',
  });
  // 本次 check 作为新 baseline（isInitial=true），不报变化
  return ChangeTracker.checkItem(itemId, { isInitial: true, ... });
}
// url 没变 → 正常 selectBackend + 抓取 + 对比
```

这样 Backend 切换（如 Nature 文章页改成 GitHub 主页）和 url 变更都被同一逻辑处理，无歧义。

---

## 7. UI 入口

### 7.1 Zotero Item 右键菜单（主入口）

```
[选中 Zotero Item 右键]
├─ Track this item...   → 弹出 mini 对话框选 mode/frequency → trackItem
├─ Untrack              → untrackItem（仅已追踪 Item 显示）
└─ Check now            → checkItem({manual:true})
```

**追踪状态徽章**：Item 列表标题旁显示图标（已追踪/有未读变化）。

### 7.2 Leadero 独立窗口（重新定位）

```
Tracked Items Dashboard（替代原 TrackingDashboard）
┌────────────────────────────────────────────────┐
│ Tracked Items (12)            [Filter: All ▼]  │
├────────────────────────────────────────────────┤
│ 📄 Paper title                                 │
│    journalArticle · daily · ⚠ 2 unread changes │ ← 实时读 Zotero Item
├────────────────────────────────────────────────┤
│ 💻 my-repo/tool                                │
│    computerProgram · daily · ✓ up to date      │
└────────────────────────────────────────────────┘
```

点击卡片 → 变化时间线（`ChangeTimeline` 复用，展示 `fieldChanges` 而非 `diffSummary`）。

**移除**：
- ❌ "AddTargetForm"（添加 URL 表单）
- ❌ `diffSummary` 展示 → 改为 `fieldChanges` 或纯"内容已变化"

### 7.3 i18n 三层同步

新增 locale keys（按 CLAUDE.md 规范）：
- `tracker-menu-track` / `tracker-menu-untrack` / `tracker-menu-check-now`
- `tracker-mode-active` / `tracker-mode-passive`
- `tracker-change-type-metadata` / `-content` / `-release`
- `tracker-state-up-to-date` / `tracker-state-n-unread`

三层：FTL 文件 + `typings/i10n.d.ts` + Bridge `LOCALE_KEYS` 同步。

### 7.4 Bridge 通信约束（CLAUDE.md 合规）

- async handler 必须用 `setTimeout(() => {...}, 0)` 包裹
- postMessage 节流/批量
- Window Manager unload handler **禁止**调 `this.bridge?.destroy()`（Gecko 同名窗口 unload 误杀）
- destroy 必须清理所有 listener 和定时器

---

## 8. 原子工具规格

### 8.1 工具体系对齐

按 Leadero 现有 tool 系统模式：
- Handler 文件：`src/core/tool/builtin/handlers/tracking.ts`，导出 default 对象，key 是 kebab-case 工具名
- Definition：`src/core/tool/builtin/definitions/tracking-*.yaml`，yaml frontmatter 定义 `ToolConfig`
- Registry：`registry.ts` 通过 `...spread` 聚合到 `executeTool`

不加入 `TOOL_FEATURE_MAP`（不调用 AI）。

### 8.2 五个工具

**1. `track-item`** — 给 Zotero Item 启用追踪

```yaml
parameters:
  - { name: itemId, type: integer, required: true }
  - { name: mode, type: string, enum: [active, passive], default: active }
  - { name: frequency, type: string, enum: [hourly, daily, weekly, monthly], default: daily }
```

Handler 流程：校验 itemId 存在 → upsert leadero_item_tracks → 若 active 注册 cron → 播种 baseline。
返回：`{ itemId, mode, schedule, backend }`

**2. `untrack-item`** — 取消追踪

```yaml
parameters:
  - { name: itemId, type: integer, required: true }
```

Handler：注销 cron → 删 leadero_item_tracks 行 → 级联删 leadero_item_changes。
返回：`{ itemId, removed: true }`

**3. `list-tracked-items`** — 列出已追踪 Items

```yaml
parameters:
  - { name: mode, type: string, enum: [active, passive] }
  - { name: itemType, type: string }
  - { name: hasUnreadChanges, type: boolean, default: false }
  - { name: limit, type: integer, default: 50, maximum: 500 }
```

Handler：查 leadero_item_tracks + JOIN Zotero items（IN 子句 ≤999 保护）→ 实时读 Item 元信息。
返回：`{ total, items: [{ itemId, title, itemType, url, mode, lastChecked, changeCount, unreadCount }] }`

**4. `list-item-changes`** — 列出变化事件

```yaml
parameters:
  - { name: itemId, type: integer }
  - { name: changeType, type: string, enum: [metadata, content, release] }
  - { name: unreadOnly, type: boolean, default: false }
  - { name: limit, type: integer, default: 50, maximum: 500 }
  - { name: offset, type: integer, default: 0 }
```

返回：`{ total, events: [{ id, itemId, detectedAt, changeType, fieldChanges, read }] }`

**5. `check-item-now`** — 立即触发检查

```yaml
parameters:
  - { name: itemId, type: integer, required: true }
```

返回：`{ itemId, changed: bool, changeType?, fieldChanges?, checkedAt }`

### 8.3 与现有 RSS 工具的边界澄清

工具描述里必须明确（让 AI agent 正确选择）：

```
track-item: Track a Zotero Item's source page for changes.
  Use rss-subscribe instead if you want to follow an RSS/Atom feed's new articles.
  Use track-item when you have a specific Item (e.g., a paper, a repo page)
  and want to be notified when its source page changes.
```

### 8.4 关键设计约束

- 所有 handler 必须 catch 自己的错误，返回 `{ success: false, error }`，不抛出
- `list-tracked-items` 的 IN 查询分批 ≤999
- 工具的 i18n key 三层同步

---

## 9. 错误处理与边界 case

### 9.1 错误层级

| 层 | 错误 | 处理 |
|----|------|------|
| 网络层 | 4xx/5xx/timeout/DNS | 本次 check 视为失败，更新 lastChecked 不发 event；连续失败 N=3 次后通知 |
| Backend 层 | Translator 无匹配 / API rate limit / scrape 空 | Backend 内部 catch，抛 BackendError；上层记录 lastCheckError（不入库） |
| RepoBackend 专门 | GitHub 403 rate limit | 解析 `X-RateLimit-Reset` 头，调度下次推迟到 reset 之后 |
| 数据层 | migration / 事务冲突 / Item 已删 | migration 在 executeTransaction 内回滚；Notifier 已级联清理 |
| 调度层 | CronScheduler 不可用 / job 丢失 | 注册 cron catch，失败仅日志；启动时基于 CRON_MARKER 重发现 |
| UI/Bridge 层 | postMessage 失败 / 通知权限被拒 | NotificationHelper 静默降级；handler 用 setTimeout 包裹；子组件 re-throw 不污染父级 |

### 9.2 业务边界 case 决策表

| 边界情况 | 处理 | 用户反馈 |
|---------|------|---------|
| Item 无 url 字段 | 拒绝，`error: "Item has no URL to track"` | UI 灰掉菜单项 |
| Item.url 是 PDF | 接受，强制 ScrapeBackend | UI 提示"将监控 PDF 内容变化" |
| Item.url 是本地文件 (file://) | 拒绝，`error: "Cannot track local file URLs"` | UI 灰掉 + tooltip |
| 重复 track 同一 itemId | 幂等 upsert，更新 mode/frequency | UI 显示"已更新追踪设置" |
| Item 删除 | Notifier observer → 级联清 tracks + changes + cron | 静默清理 |
| Item.url 变化 | checkItem 时检测 → 清空 lastHash → 重置 baseline | UI 显示"URL 变更，已重置基线" |
| Backend 抓到空内容 | 视为失败，更新 lastChecked，不动 lastHash | 连续 3 次失败后通知 |
| GitHub API 401（私有仓库） | RepoBackend 报错，跳过本次 | UI 提示"私有仓库无法追踪" |
| 大量 Item 同时到期 | 信号量限并发 2（MAX_CONCURRENT_CHECKS） | 无 |
| changeCount >1000 | 不特殊处理，list-item-changes 强制 limit ≤500 | UI 分页 |

### 9.3 关键不变量

1. `leadero_item_tracks.itemId` ↔ Zotero `items.itemID` 一对一
2. `monitoring_mode = 'passive'` 时绝不能有 cron job
3. `lastHash` 为空时首次检查不报变化（`isInitial` flag 控制）
4. ChangeEvent 必须有对应的 itemId 行存在（删 Item 时事务级联）

---

## 10. 测试策略

按 `memory/testing-patterns.md` 模式：

| 层 | 覆盖 |
|----|------|
| 单元 | `selectBackend()` 决策、`detectChange()` 纯函数、`hashContent()` 截断 |
| 集成 | track → check → change detected → event persisted → untrack 全流程（in-memory Zotero mock） |
| 边界 | §9.2 每个边界 case 单独测（无 url / PDF / 本地文件 / 重复 track / url 变更 / Item 删除级联） |
| 回归 | schema migration v1→v2 不破坏旧表数据 |
| Mock | Mock `Zotero.Translators` / `Zotero.HTTP` / HiddenBrowser，不打真实网络 |

---

## 11. YAGNI 清单（明确不做）

- ❌ 不实现 backend 手动覆盖（用户改 backend）—— 完全自动
- ❌ 不存 AI diff 摘要 —— 用户明确不要
- ❌ 不实现"同一 Item 多视角追踪" —— 当前 1:1 关联已够
- ❌ 不实现变化事件 webhook / 邮件推送 —— 桌面通知足够
- ❌ 不实现跨设备同步追踪状态 —— Zotero sync 已处理 Item，追踪状态本地保留
- ❌ 不实现自动 cleanup 策略（按 unread 时间清）—— 用户手动管理
- ❌ 不实现 FeedBackend —— 已有 `rss-*` 工具栈覆盖
- ❌ 不接受裸 URL 输入 —— 严格只追踪 Zotero Item

---

## 12. 未来扩展点

预留但不实现：

- **GitLab/Bitbucket Backend**：增加新 Backend 类即可（按 RepoBackend 模式）
- **arXiv/CrossRef API Backend**：学术论文专用，按 DOI/ArXiv ID 查询 status
- **多视角追踪**：若未来需要"同时监控 metadata 和 release"，改主键为 `(item_id, tracking_perspective)`
- **变化事件邮件/webhook**：在通知层增加新 channel
- **跨设备同步**：在 Zotero sync 之上加 Leadero setting sync

---

## 13. 实施顺序建议

按依赖关系：

1. **数据层重构**：TrackingStore 改 schema、迁移逻辑、新表 CRUD
2. **Backend 接口与实现**：先 ScrapeBackend（搬迁现有逻辑）→ TranslatorBackend → RepoBackend
3. **ChangeTracker 引擎重构**：移除 AI diff，接入 Backend 抽象，保留调度集成
4. **原子工具**：5 个工具 handler + definition + registry 注册
5. **UI 改造**：右键菜单 + Dashboard 重构 + i18n 三层
6. **Notifier observer 集成**：Item 删除级联
7. **测试**：单元 + 集成 + 边界 case
8. **release note**：标注破坏性变更（Page Monitor 数据丢失）

---

## 14. 关键风险与缓解

| 风险 | 缓解 |
|------|------|
| 破坏性 schema migration 丢用户数据 | Release note 显著提示；提供旧表数据导出工具（可选） |
| Translator API 行为不稳定 | Backend 抛错上层 catch；ScrapeBackend 兜底 |
| GitHub API rate limit | ETag 缓存 + X-RateLimit-Reset 调度推迟 |
| Notifier 注册时机错误 | 严格在 hooks.onLoad 内注册 |
| Bridge unload 误杀 | Window Manager 不调 bridge.destroy（CLAUDE.md 已踩坑） |
| AI agent 工具误用（track-item vs rss-subscribe） | 工具 description 显式标注"何时不用本工具" |

---

## 附录 A：相关文件路径（现状）

**待重构**：
- `src/core/tracking/ChangeTracker.ts`
- `src/core/tracking/TrackingStore.ts`
- `src/core/tracking/types.ts`
- `src/core/tracking/NotificationHelper.ts`（复用）
- `src/react/components/Tracking/*`
- `src/ui/tracking/*`
- `addon/content/tracking/*`

**待新增**：
- `src/core/tracking/backends/ResourceBackend.ts`（接口）
- `src/core/tracking/backends/TranslatorBackend.ts`
- `src/core/tracking/backends/RepoBackend.ts`
- `src/core/tracking/backends/ScrapeBackend.ts`
- `src/core/tool/builtin/handlers/tracking.ts`
- `src/core/tool/builtin/definitions/tracking-*.yaml`

**待修改**：
- `src/core/tool/builtin/registry.ts`（注册 tracking handlers）

**Zotero 源码参考**（外部）：
- `D:\github_code\zotero\chrome\content\zotero\xpcom\data\item.js`
- `D:\github_code\zotero\chrome\content\zotero\xpcom\translation\translators.js`
- `D:\github_code\zotero\chrome\content\zotero\xpcom\feedReader.js`
- `D:\github_code\zotero\resource\feeds\FeedProcessor.mjs`
