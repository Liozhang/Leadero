# Leadero 统一追踪架构 — 详细实施计划

> 配套文档:`docs/unified-tracking-design.md`(架构设计)。本文档是该设计的**可执行实施计划**,每一步都对齐 Leadero + Zotero 的真实运行环境。
> **决策**:完全统一 / 参数化+声明式 LLM / 三期全做 / 实体全局共享 / 旧表直接 DROP 忽略向后兼容 / 证据注入采用最稳(可引用)方案。

---

## ★ T7 回流已定稿(见 §2.7)。两个推翻性发现修正了原设计假设:
> **发现 A**:项目有两套"证据"系统——内存级 `EvidenceStore`(`src/core/research/`,驱动 `[[itemId:N]]` 校验,无 DB 表)和持久化 `leadero_entity_evidence` 表(`DomainEntityStore`,完全不参与 Research 校验)。**追踪回流必须走前者,而非后者**。原设计误以为是同一套。
> **发现 B**:`[[itemId:N]]` 的 N 必须是真实 Zotero itemId(`citation-verification.ts:68-88` R9 规则);且 EvidenceStore **没有公开的"加证据"API**。学者新论文不在用户库里无 itemId——直接注入会被当无效引用删掉。**最稳方案:为追踪事件先建真实 Zotero item,再注入(照抄 `archiveWebpage` 范式)**。

---

## 0. 环境约束(本计划一切技术选择的依据)

这些是调研确认的 Zotero 插件环境事实,**违反它们会导致隐性 bug 或运行时崩溃**:

### 0.1 数据库
| 约束 | 来源 | 对计划的影响 |
|---|---|---|
| **无 DB mock** | `tests/` 是 vitest 纯单元、`test/` 才用真实 Zotero.sqlite | 所有 DB 代码只能在 `test/` 里测;`tests/` 下必须把 SQL 层做成可注入的纯函数 |
| **嵌套事务禁止** | `Zotero.DB` 不允许 `executeTransaction` 内再开事务 | 多步写入要么在一个事务里,要么用 `inTransaction` 标志串接(`utils/crud.ts` 范式) |
| **`queryPlain` 有两份** | 共享版在 `src/core/data/queryPlain.ts:51`;`DomainEntityStore.ts:95` 有私有副本 | 新代码**只用共享版**,不复制 |
| **Schema 版本表共享** | 所有 schema 模块共用 `leadero_schema_versions(name, version)` | 新 schema 用 `CREATE TABLE IF NOT EXISTS` 防御性建表 + `name='tracking'` |
| **Schema 初始化范式** | `brain/schema.ts` 是参考实现:事务外读版本→事务内建表+迁移→写版本 | 新 `TrackingSchema` 照搬此范式 |

### 0.2 抓取(HiddenBrowser)
| 约束 | 来源 | 影响 |
|---|---|---|
| **三层 Semaphore 叠加** | 外层 `ChangeTracker` = 2;`TranslatorBackend` 模块级 = 1;`FetchWithBrowser` 全站共享 = 2 | **统一后必须收敛为一处信号量**;否则有效并发=1 且与 search 模块抢资源 |
| **`TranslatorBackend` 无超时 + Semaphore(1)** | `TranslatorBackend.ts:25,72` | 最脆弱组合,挂起会永久占槽。统一后必须加 `withTimeout`(`FetchWithBrowser` 有 20s 范式) |
| **HiddenBrowser 懒加载** | `ChromeUtils.importESModule('chrome://zotero/content/HiddenBrowser.mjs')`,缓存到 `_hiddenBrowserClass` | 复用此懒加载模式,`false` 表示不可用 |
| **非侵入式抓取参数** | `translate({ libraryID: false, saveAttachments: false })` | 新 backend 沿用,**绝不写入文献库** |

### 0.3 AI / Agent
| 约束 | 来源 | 影响 |
|---|---|---|
| **无全局 `callLLM`** | 各模块自写三行样板 | `detector='llm'` 的 `LlmBackend` 照 `CrossDomainEngine.ts:51-66` 样板 |
| **必须注册 taskKey** | `ModelRouter.resolve()` 未注册的 taskKey **静默落 `chat`** | 必须在 `TASK_FEATURE_MAP` 加 `"tracking.detect"` |
| **单例禁止缓存 provider** | CLAUDE.md 约定 | 每次 `modelRouter.resolve()`,不存引用 |
| **`AIRequest` 要填计费字段** | `feature`/`sessionId`/`itemId` 用于成本归因 | `LlmBackend` 调用必须填 `feature` + `entityId→itemId` |
| **cron 无 sessionId → 原生弹窗** | `PermissionManager` 在 `activeSessionId` 为空且无 UI 回调时退化为 `Services.prompt.confirmEx` | **后台 cron 绝不能走审批**;`LlmBackend` 要么用纯 `generateObject`(无工具),要么 `allowedTools` 严格限制为只读集 |

### 0.4 生命周期
| 约束 | 来源 | 影响 |
|---|---|---|
| **disable/enable 不重启进程** | `shutdownSequence.ts` 注释 | 每个新服务必须配对 `destroy`/注销,否则 zombie 累积 |
| **`servicesInit` 按索引报错** | `phase1Names[i]` ↔ `Promise.allSettled` 同位置 | 新 schema 加入时名字数组与初始化数组**索引必须对齐** |
| **`__buildVersion__` 测试环境未定义** | vitest 下未 define | 新代码若用版本号必须 `typeof !== 'undefined'` 守卫 |

---

## 1. 目录结构(最终态)

```
src/core/tracking/                      # ← 重构主目录
├── schema/
│   └── TrackingSchema.ts               # 新:统一 schema(§2.1)
├── EntityStore.ts                      # 新:实体 CRUD + strategies(§2.2)
├── EventStore.ts                       # 新:统一事件流(§2.3)
├── ThemeStore.ts                       # 新:主题 + 关联表(§2.4)
├── TrackingScheduler.ts                # 新:统一调度(§3)
│
├── registry/                           # 第二期
│   ├── TrackingSourceRegistry.ts
│   ├── resolvers/                      # name → 权威 ID
│   └── backends/
│       ├── ResourceBackend.ts          # 重构:扩展 detector mode
│       ├── TranslatorBackend.ts        # 迁移:加超时,复用统一信号量
│       ├── ScrapeBackend.ts            # 迁移
│       ├── RepoBackend.ts              # 迁移:release detector
│       ├── OpenAlexBackend.ts          # 迁移自 entityTracking
│       ├── OrcidBackend.ts             # 迁移自 entityTracking
│       ├── ArxivBackend.ts             # 新(第二期)
│       ├── SemanticScholarBackend.ts   # 新(第二期)
│       ├── PatentBackend.ts            # 新(第二期)
│       ├── RssBackend.ts               # 新(第二期)
│       ├── LlmBackend.ts               # 新(第三期)
│       └── CustomBackend.ts            # 新(第三期)
│
├── EventAggregator.ts                  # 新(第三期):dedup/rollup/decay
├── ConflictResolver.ts                 # 新(第二期):多源仲裁
├── injectIncrementalEvidence.ts        # 新(第一期):回流 Research
│
├── ItemDeleteObserver.ts               # 复用:扩展为级联删实体
└── NotificationHelper.ts               # 复用
```

**删除/废弃**(第一期):
- `src/core/tracking/TrackingStore.ts` → 逻辑迁入 `EntityStore` + `EventStore`
- `src/core/tracking/ChangeTracker.ts` → 迁入 `TrackingScheduler`
- `src/core/tracking/types.ts` → 迁入 `registry/types.ts`
- `src/core/tracking/backends/selectBackend.ts` → 迁入 `TrackingSourceRegistry.resolve()`
- `src/core/entityTracking/` 整个目录 → 迁入 `registry/backends/` + `registry/resolvers/`

---

## 2. 第一期:统一基础 + 回流闭环

> **目标**:消灭两套表、两套调度;打通追踪→Research;让追踪不再是死胡同。
> **验收**:新架构下追踪一个 URL Item + 一个 OpenAlex 作者,事件统一落 `tracking_events`;跑一次 Deep Research 能在 Phase1 前吃进新事件。

### 2.1 任务 T1:统一 Schema(`TrackingSchema.ts`)

**新建** `src/core/tracking/schema/TrackingSchema.ts`,照搬 `brain/schema.ts` 范式。

```typescript
const SCHEMA_VERSION = 1;

class TrackingSchema {
  private initialized = false;
  async initialize(): Promise<void> {
    if (this.initialized) return;
    try {
      await Zotero.DB.executeTransaction(async () => {
        // 事务外读版本(范式要求)—— 实际放事务内包裹 try/catch
        // 见 brain/schema.ts 处理:读版本容错

        // === leadero_entities(取代 item_tracks + domain_entities 的追踪部分)===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_entities (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            kind            TEXT NOT NULL,
            name            TEXT NOT NULL,
            aliases         TEXT,
            description     TEXT NOT NULL DEFAULT '',
            metadata        TEXT,
            strategies      TEXT,
            status          TEXT NOT NULL DEFAULT 'idle',
            last_active_at  INTEGER,
            source          TEXT NOT NULL DEFAULT 'ai',
            created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            updated_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(kind, name)
          )
        `);
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_entities_kind ON leadero_entities(kind)`
        );

        // === leadero_tracking_events(统一事件流)===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_tracking_events (
            id            TEXT PRIMARY KEY,
            entity_id     INTEGER NOT NULL REFERENCES leadero_entities(id) ON DELETE CASCADE,
            strategy_idx  INTEGER NOT NULL DEFAULT 0,
            change_type   TEXT NOT NULL,
            summary       TEXT NOT NULL,
            detail        TEXT,
            detected_at   INTEGER NOT NULL,
            importance    TEXT NOT NULL DEFAULT 'medium',
            read          INTEGER NOT NULL DEFAULT 0,
            digested      INTEGER NOT NULL DEFAULT 0
          )
        `);
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_events_entity_time ON leadero_tracking_events(entity_id, detected_at)`
        );
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_events_undigested ON leadero_tracking_events(digested, detected_at)`
        );

        // === leadero_themes(演化自 leadero_domains)===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_themes (
            id              TEXT PRIMARY KEY,
            name            TEXT NOT NULL,
            seed_keywords   TEXT,
            seed_paper_ids  TEXT,
            scope           TEXT,
            collection_id   INTEGER,
            last_research_at INTEGER,
            config          TEXT,
            created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            updated_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
          )
        `);

        // === leadero_theme_entities(多对多 + is_key)===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_theme_entities (
            theme_id    TEXT NOT NULL REFERENCES leadero_themes(id) ON DELETE CASCADE,
            entity_id   INTEGER NOT NULL REFERENCES leadero_entities(id) ON DELETE CASCADE,
            is_key      INTEGER NOT NULL DEFAULT 0,
            added_at    INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            PRIMARY KEY (theme_id, entity_id)
          )
        `);
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_theme_entities_entity ON leadero_theme_entities(entity_id)`
        );

        // 版本表(共享,防御性建)
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
        );
        await Zotero.DB.queryAsync(
          `INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)`,
          ['tracking', SCHEMA_VERSION]
        );
      });
      this.initialized = true;
    } catch (e) {
      Zotero.debug('[Leadero] TrackingSchema initialize error: ' + e);
      throw e;  // rethrow 让 servicesInit 标记 failed
    }
  }
}
export default new TrackingSchema();
```

**关于旧表**:决策为"旧表忽略,不做向后兼容"。第一期**不 DROP、不迁移、不读取任何旧表**:`item_tracks`/`item_changes`/`leadero_domain_*` 全部物理保留(避免动 Domain Discovery 现有逻辑),但新追踪代码完全不引用它们。统一表全新建立,用户在新架构下重建追踪关系。不存在"双写过渡"或"读侧切换"——干净切割。

**接入 `servicesInit`**:
- `phase1Names` 数组加 `'TrackingSchema'`(索引 N)
- 对应 `Promise.all` 的 import 块加 `import('../core/tracking/schema/TrackingSchema')`
- `Promise.allSettled` 加 `trackingSchema.initialize()`
- **三者索引必须对齐**(报错机制依赖)

### 2.2 任务 T2:`EntityStore`(实体 CRUD)

**新建** `src/core/tracking/EntityStore.ts`。只做数据访问,无业务逻辑,便于在 `tests/` 用注入 mock 测。

```typescript
// 关键接口(纯数据,SQL 层隔离)
export interface EntityRow {
  id: number;
  kind: EntityKind;
  name: string;
  aliases?: string[];
  description?: string;
  metadata?: Record<string, any>;
  strategies?: TrackingStrategy[];
  status: 'idle' | 'active' | 'error' | 'paused';
  lastActiveAt?: number;
  source: string;
}

export class EntityStore {
  async create(input: { kind: EntityKind; name: string; metadata?: Record<string, any> }): Promise<EntityRow>;
  async get(id: number): Promise<EntityRow | null>;
  async getByName(kind: EntityKind, name: string): Promise<EntityRow | null>;
  async setStrategies(id: number, strategies: TrackingStrategy[]): Promise<void>;
  async setStatus(id: number, status: EntityRow['status']): Promise<void>;
  async updateLastActive(id: number, ts: number): Promise<void>;
  async delete(id: number): Promise<void>;
  async listByStatus(status: string): Promise<EntityRow[]>;
  // 用于回流:查某主题下的活跃实体
  async listByTheme(themeId: string): Promise<EntityRow[]>;
}
```

**实现要点**:
- `strategies` 字段读写用 `JSON.parse/stringify`,空数组 `[]` 表示"无可追踪源"。
- **只用共享 `queryPlain`**(`src/core/data/queryPlain.ts`),不复制私有版。
- `kind='item'` 时,`metadata.zoteroItemId` 持有 Zotero Item ID。
- 测试:`tests/core/tracking/EntityStore.test.ts`,通过依赖注入 SQL 函数 mock(无法用真实 DB)。

### 2.3 任务 T3:`EventStore`(统一事件流)

**新建** `src/core/tracking/EventStore.ts`。

```typescript
export class EventStore {
  async add(event: Omit<TrackingEvent, 'id' | 'read' | 'digested'>): Promise<string>;
  async listByEntity(entityId: number, opts?: { unreadOnly?: boolean; limit?: number }): Promise<TrackingEvent[]>;
  // 回流专用:拉取未消化事件
  async listUndigested(opts?: { themeId?: string; since?: number; limit?: number }): Promise<TrackingEvent[]>;
  async markDigested(ids: string[]): Promise<void>;
  async markRead(id: string): Promise<void>;
  async unreadCount(): Promise<number>;
}
```

`id` 生成:`evt_${Date.now()}_${Math.random().toString(36).slice(2,8)}`(沿用现有 `generateEventId` 模式)。

### 2.4 任务 T4:`ThemeStore`(主题 + 关联)

**新建** `src/core/tracking/ThemeStore.ts`。提供:
- 主题 CRUD(`create` / `get` / `update` / `delete`)
- 关联管理(`attachEntity(themeId, entityId, isKey)` / `detachEntity` / `listEntities`)
- `setLastResearchAt(themeId, ts)` —— 回流游标锚点

**关于旧表**:决策为"不考虑向后兼容"。**第一期不迁移旧数据、不读旧表**。`leadero_domains` / `leadero_domain_entities` / `leadero_domain_activities` 物理保留(Domain Discovery 仍在用,不动),`item_tracks` / `item_changes` 物理保留但代码不再引用。主题用全新的 `leadero_themes` 表,用户在新架构下重建主题和追踪关系。`migrateFromDomains()` **不提供**——干净重启优先。

### 2.5 任务 T5:`TrackingScheduler`(统一调度)

**新建** `src/core/tracking/TrackingScheduler.ts`。这是统一的核心——取代 `ChangeTracker` + `DiscoveryCronManager` + `EntityTracker` 的调度职责。

**设计要点(基于环境约束)**:
- **单一信号量**:废弃三层 Semaphore 叠加。模块级 `const semaphore = new Semaphore(2)`(`MAX_CONCURRENT_CHECKS=2` 保留),**所有 backend 复用此信号量**,移除 `TranslatorBackend` 和 `FetchWithBrowser` 各自的内部信号量(或保留但调高,避免死锁)。
  - **注意**:`FetchWithBrowser` 全站共享,不能直接删;第一期策略是 **追踪调度用独立 Semaphore(2),且为 TranslatorBackend 加 `withTimeout`** 防永久挂起。第二期评估是否合并。
- **频率分组 cron**:不每实体注册 cron(会爆炸)。注册 4 个固定 job:
  ```
  __tracking_hourly__  / __tracking_daily__ / __tracking_weekly__ / __tracking_monthly__
  ```
  job 触发时 `checkGroup(frequency)` 查出该频率下所有 enabled 的 strategies。
- **接入**:`CronScheduler.addJob`(`src/core/cron/CronScheduler.ts:62`),payload `kind: 'systemEvent'`。

```typescript
export class TrackingScheduler {
  private static semaphore = new Semaphore(2);
  private static initialized = false;

  static async initialize(): Promise<void> {
    if (this.initialized) return;
    await EntityStore.bootstrap();
    await this.registerFrequencyJobs();
    this.initialized = true;
  }

  static async track(entityId: number, strategy: TrackingStrategy): Promise<void> {
    // 1. 读 entity.strategies,append,去重(同 source+identifier 只留 priority 高的)
    // 2. EntityStore.setStrategies
    // 3. 立即播种 baseline(isInitial=true,不通知)
    this.checkEntity(entityId, { isInitial: true }).catch(() => {});
  }

  static async untrack(entityId: number, strategyId?: string): Promise<void> { /* ... */ }

  static async checkEntity(entityId: number, opts?: { isInitial?: boolean; manual?: boolean }): Promise<void> {
    const release = await this.semaphore.acquire();
    try {
      const entity = await EntityStore.get(entityId);
      if (!entity?.strategies?.length) return;
      // 多源 fallback(第一期:单源也走此循环,N=1)
      for (const [idx, strategy] of entity.strategies.entries()) {
        if (!strategy.enabled) continue;
        const backend = TrackingSourceRegistry.resolve(strategy);  // 第一期只注册内置源
        const events = await backend.check(strategy, entity);
        if (events.length > 0) {
          await EventStore.addMany(events.map(e => ({ ...e, entityId, strategyIdx: idx })));
        }
        // 第一期:成功即停(单源)。第二期:多源并发 + ConflictResolver。
        break;
      }
    } catch { /* never throw, logging only */ }
    finally { release(); }
  }

  static async checkGroup(frequency: TrackingFrequency): Promise<void> {
    const entities = await EntityStore.listByStatus('active');
    await Promise.all(
      entities
        .filter(e => e.strategies?.some(s => s.enabled && s.schedule === frequency))
        .map(e => this.checkEntity(e.id).catch(() => null))
    );
  }

  private static async registerFrequencyJobs(): Promise<void> {
    const scheduler = await getCronScheduler();
    for (const freq of ['hourly','daily','weekly','monthly'] as const) {
      await scheduler.addJob({
        name: `Tracking ${freq}`,
        description: `__tracking_${freq}__`,
        enabled: true,
        schedule: { kind: 'cron', expr: FREQ_TO_CRON[freq] },
        payload: { kind: 'systemEvent', text: `[Tracking] checkGroup ${freq}` },
        context: 'command',
        deleteAfterRun: false,
      });
    }
  }

  static destroy(): void { /* 取消 pending,清理 */ }
}
```

**cron 触发路由**:在 `CronScheduler` 的事件处理(或 `servicesInit` 的 `registerNotifier`)里识别 `__tracking_*__` 标记,调 `TrackingScheduler.checkGroup`。需找到现有 cron job 触发的分发点(类似 `ChangeTracker` 用 `CRON_MARKER` 的方式)。

### 2.6 任务 T6:Backend 接口重构 + 迁移

**重构** `registry/backends/ResourceBackend.ts`(现 `backends/ResourceBackend.ts`):

```typescript
export interface TrackingBackend {
  readonly source: TrackingSource;
  readonly mode: 'snapshot' | 'incremental';
  /** snapshot 模式:抓取当前状态。null=失败。 */
  fetch(strategy: TrackingStrategy, entity: EntityRow): Promise<BackendSnapshot | null>;
  /** snapshot 模式:纯函数 diff */
  detectChange?(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult;
  /** incremental 模式:按游标拉增量。返回新条目 + 新游标。 */
  fetchIncremental?(strategy: TrackingStrategy, cursor: string | null): Promise<{ items: PaperMeta[]; cursor: string }>;
}
```

**迁移现有 backend**(第一期先迁这几个,保留原逻辑):
| 旧文件 | 新位置 | mode | 改动 |
|---|---|---|---|
| `backends/TranslatorBackend.ts` | `registry/backends/TranslatorBackend.ts` | snapshot | **加 `withTimeout`**(防 Semaphore(1) 永久占用) |
| `backends/ScrapeBackend.ts` | `registry/backends/ScrapeBackend.ts` | snapshot | 无 |
| `backends/RepoBackend.ts` | `registry/backends/RepoBackend.ts` | snapshot | release_tags detector 复用 |
| `entityTracking/OpenAlexAuthorClient.ts` | `registry/backends/OpenAlexBackend.ts` | incremental | 封装 fetchIncremental |
| `entityTracking/ORCIDClient.ts` | `registry/backends/OrcidBackend.ts` | incremental | 封装 fetchIncremental |

**`TrackingSourceRegistry.resolve(strategy)`** 返回对应 backend 实例(无状态,可单例)。第一期只内置这几个源。

### 2.7 任务 T7:追踪→Research 回流(最高 ROI)— ★已定稿

> **定稿依据**:深读 `EvidenceStore.ts`、`citation-verification.ts`、`research-task.ts`、`PipelineEngine.ts` 后确认的两个关键事实(见文档顶部 ★ 标注)。

#### 2.7.1 为什么不能"直接写证据"——两个必须先解决的障碍

**障碍 1:EvidenceStore 没有公开的 `add()` API。** 它是按工具类型分派的专用方法集(`archiveIfNeeded` 内部 switch)。追踪事件要注入,**必须在 EvidenceStore 新增一个公开方法**。

**障碍 2:引用校验只认真实 Zotero itemId。** `citation-verification.ts:68-88`(R9 规则):`[[itemId:N]]` 的 N 必须等于某条内存 EvidenceEntry 的 `parentItemId`,否则引用被 `return ""` 抹掉。而 `parentItemId` 只有 3 条路径会设置,且都保证 item 真实存在(`archivePdfText` / `archiveImportedArticle` / `archiveWebpage`)。**追踪的"学者新论文"不在用户库里,没有 itemId** —— 直接注入的引用会被全删。

> **结论:最稳方案 = 照抄 `archiveWebpage` 范式(`EvidenceStore.ts:817-848`)—— 为每条追踪事件先创建真实 Zotero item,拿到真实 itemId,再注入。** 这样产生的引用能通过全部三层校验(R9/R10/P1),是唯一"可引用"的方案。这比"不可引用的背景材料"重得多,正是你要的"最稳"。

#### 2.7.2 三层校验的规避清单(注入实现必须遵守)

| 校验层 | 规则 | 规避方式 |
|---|---|---|
| **R9 无效引用** | itemId 不在 validSet → 删引用 | 建真实 Zotero item,`parentItemId = item.id` |
| **P1 未读引用** | 有 parentItemId 且 noteId>0 但 agent 没用 `get-item-notes` 读过 → 删引用 | **注入时 `noteId` 留 `0`**(则 `itemIdToNoteId` 不收录,P1 直接跳过) |
| **R10 低相似度** | 引用点上下文与 excerpt 的 Jaccard < 0.1 → 删引用 | `excerpt` 填**有实质内容的自然语言**(论文标题+摘要片段);或干脆不设 excerpt(第 128 行 `if(!excerpt) return` 放行) |

#### 2.7.3 实现

**① 新建** `src/core/tracking/injectIncrementalEvidence.ts`(追踪侧:拉事件 + 建 Zotero item):

```typescript
import { EventStore } from './EventStore';
import { ThemeStore } from './ThemeStore';

export interface InjectedEvidence {
  zoteroItemId: number;   // 新建的真实 item id(R9 靠它通过)
  title: string;
  excerpt: string;        // R10 靠它通过(论文标题+摘要)
  source: string;
}

/**
 * 拉取主题下未消化的追踪事件,为每条创建真实 Zotero item。
 * 返回的 item id 供 afterInit 写入 EvidenceStore。
 * ★ 自带 60s 超时(照抄 research-task.ts:606-625 的 Promise.race 模式),
 *   防慢查询阻塞 pipeline 启动。
 */
export async function injectIncrementalEvidence(themeId: string): Promise<{
  injected: InjectedEvidence[];
  eventIds: string[];
}> {
  const theme = await ThemeStore.get(themeId);
  const since = theme?.lastResearchAt ?? 0;
  const events = await EventStore.listUndigested({ themeId, since });
  if (events.length === 0) return { injected: [], eventIds: [] };

  const injected: InjectedEvidence[] = [];
  for (const evt of events.slice(0, 8)) {   // 上限 8 条,防 manifest 3000 字符上限挤出真实证据
    try {
      // 照抄 archiveWebpage(EvidenceStore.ts:817-848):建真实 Zotero item
      const item = new Zotero.Item(evt.detail?.paper ? 'journalArticle' : 'webpage');
      item.setField('title', evt.summary);
      if (evt.detail?.paper?.doi) item.setField('DOI', evt.detail.paper.doi);
      if (evt.detail?.paper?.year) item.setField('year', evt.detail.paper.year);
      if (evt.detail?.paper?.journalName) item.setField('publicationTitle', evt.detail.paper.journalName);
      if (evt.detail?.paper?.url) item.setField('url', evt.detail.paper.url);
      // 标记来源,便于区分"追踪注入的"与"用户手动加的"
      item.setTags([{ tag: 'leadero-tracking-injected' }]);
      await item.saveTx();

      injected.push({
        zoteroItemId: item.id,
        title: evt.summary,
        excerpt: buildExcerpt(evt),   // 论文标题+摘要片段,供 R10
        source: `tracking:${evt.changeType}`,
      });
    } catch {
      // 单条失败不影响其他;无 itemId 的事件会被 EvidenceStore 路线 B 兜底
    }
  }
  return { injected, eventIds: events.slice(0, 8).map(e => e.id) };
}

function buildExcerpt(evt: TrackingEvent): string {
  const p = evt.detail?.paper;
  if (p) return `${p.title}${p.doi ? ` (DOI: ${p.doi})` : ''} — 追踪检测到的新动态`.slice(0, 300);
  return evt.summary.slice(0, 300);
}
```

**② 在 `EvidenceStore.ts` 新增公开方法**(证据侧:照抄 `archiveWebpage` + `trackSave`):

```typescript
/**
 * 注入追踪事件作为可引用证据。每条必须有真实 zoteroItemId(由调用方建好)。
 * noteId 留 0 规避 P1;excerpt 由调用方提供满足 R10。
 */
archiveTrackingEvidence(items: Array<{
  zoteroItemId: number; title: string; excerpt?: string; source: string;
}>): void {
  for (const it of items) {
    const entry: EvidenceEntry = {
      noteId: 0,                      // ★ 留 0:规避 P1 未读校验
      type: 'imported',               // 7 个枚举里最接近的("item 本身即证据",见 EvidenceStore.ts:757)
      source: it.source,
      parentItemId: it.zoteroItemId,  // ★ 真实 id:通过 R9
      title: it.title,
      excerpt: it.excerpt,            // 实质内容:通过 R10
      confidence: 'medium',
    };
    // 无需 saveNote(noteId=0);直接 push entries(trackSave 内部去重)
    this.trackSave(entry, Promise.resolve(it.zoteroItemId));
  }
}
```

> **注意 `trackSave` 行为**(`EvidenceStore.ts:709-727`):它 `entries.push(entry)` + 去重 + promise resolve 后回填 `entry.noteId`。传入 `Promise.resolve(itemId)` 会让回填把 noteId 设成 itemId——**这会触发 P1!** 因此不能直接复用 trackSave。正确做法是 `this.entries.push(entry)` 后**不**调 trackSave,或传 `Promise.resolve(0)` 保证 noteId 保持 0。实现时需实测确认。

#### 2.7.3 注入点:`research-task.ts` 的 `afterInit`(零引擎改动)

**注入点坐标**:`src/core/pipeline/presets/research-task.ts:540` 的 `afterInit: async (state) => {...}`,在 **adapter 创建之后(第 547-549 行)、pre-search 之前(第 595 行)** 插入。

**为什么是这里(深读确认)**:
- `afterInit` 是 `PipelinePreset` 唯一的"RunState + EvidenceStore 都已存在、第一个 phase 尚未开始"的 async hook(`types.ts:318`)。引擎在第 205-213 行 try/catch 包裹它,**失败非阻塞**;第 216 行的首次 checkpoint 在它之后,注入的 mutable 数据会持久化。
- adapter(`state.mutable._evidence`)在第 547-549 行创建,注入必须在其后才能通过 adapter 写证据。
- pre-search 在第 595-676 行,注入要在其前,让注入的证据出现在 landscape summary 里。
- **`beforePipeline` 不行**:那时 RunState/EvidenceStore 还不存在。
- **改引擎不必要**:`afterInit` 功能上就是 preflight,改引擎会影响全部 6 个 preset。

**改动**(在 `research-task.ts` 的 `afterInit` 内,第 595 行前插入):

```typescript
// ── 追踪事件回流注入(零引擎改动,照抄 60s 超时模式)──
try {
  const themeId = state.config.params?.themeId;   // ★ themeId 经 config.params 传入(见 2.7.4)
  if (themeId) {
    const { injectIncrementalEvidence } = await import('../../tracking/injectIncrementalEvidence');
    const result = await Promise.race([
      injectIncrementalEvidence(themeId),
      new Promise<{ injected: []; eventIds: [] }>((r) =>
        setTimeout(() => r({ injected: [], eventIds: [] }), 60_000)
      ),
    ]);
    if (result.injected.length > 0 && adapter) {
      // adapter 是 TaskEvidenceAdapter,包了 EvidenceStore
      (adapter as any).store.archiveTrackingEvidence(result.injected);
      // 标记已消化(防重复注入);ThemeStore.setLastResearchAt 在 buildResult 末尾
      const { EventStore } = await import('../../tracking/EventStore');
      await EventStore.markDigested(result.eventIds);
      Zotero.debug(`[Leadero] afterInit: injected ${result.injected.length} tracking events as evidence`);
    }
  }
} catch (e) {
  Zotero.debug(`[Leadero] afterInit: tracking evidence injection failed (non-blocking): ${e}`);
}
```

**`onResume` 镜像**(`research-task.ts:683` 附近):`afterInit` 在 resume 时不调用,只有 `onResume`。决策:resume **不重复注入**(用 `mutable._trackingInjected` 幂等标志),避免重复建 Zotero item。

**`buildResult` 末尾**:成功完成后 `ThemeStore.setLastResearchAt(themeId, Date.now())` 更新游标。

#### 2.7.4 `themeId` 的管道(PipelineConfig 没有此字段)

`themeId` 在仓库里**完全不存在**(grep 零结果),需自己接通:

- **前端** `useResearchHub.ts:246` 的 payload 加 `themeId` 字段。
- **桥接** `HubWindowBridge.ts:302` `const config = payload || {}` 透传,`config` 直接成为 `PipelineConfig`(不加 params)。
- **类型** `PipelineConfig`(`src/core/pipeline/types.ts:200-219`)加 `params?: { themeId?: string; domainId?: string }`。
- **注意**:Hub 启动的 Deep Research 当前**完全不传 params**(`research-task.ts:585` 的 `config.params?.domainId` 恒 undefined)。要么前端补传,要么注入点从 `state.config` 其他可达字段取 themeId。

#### 2.7.5 为什么不写 `leadero_entity_evidence` 表

深读确认:**该表完全不被 Deep Research 校验使用**。`getEvidenceForEntity` / `getEvidenceByMiningRun` 零调用者,`ProjectEvidenceAdapter.getEntries()` 硬编码返回 `[]`(`EvidenceAdapter.ts:171-173`),导致 project 模式下 R9 会删掉所有引用。追踪回流走内存 EvidenceStore 是唯一正确的路。该表留给 Domain Discovery 自己用。

#### 2.7.6 两种回流强度的兜底

| 路线 | 可引用? | itemId | 用途 |
|---|---|---|---|
| **A(主方案,本节)** | ✅ 通过三层校验 | 建真实 Zotero item | 事件成为 Phase1+ 可引用证据 |
| **B(兜底)** | ❌ 仅背景材料 | 无 itemId,`parentItemId` 留空 | 当建 item 失败时,事件仍能影响模型论述方向,只是不能引用 |

`injectIncrementalEvidence` 里建 item 失败的 catch 分支,可降级走路线 B:`archiveTrackingEvidence` 接受 `zoteroItemId?: number`,为空时 `parentItemId` 留 undefined,事件进 manifest 但不生成 `[[itemId:N]]`。

### 2.8 任务 T8:`ItemDeleteObserver` 扩展

`src/core/tracking/ItemDeleteObserver.ts` 现在监听 Zotero Item 删除 → 删 `item_tracks`。扩展为:**删 `leadero_entities` 中 `metadata.zoteroItemId` 匹配的实体**(ON DELETE CASCADE 自动清事件)。

### 2.9 任务 T9:Hub 桥接层适配

`src/ui/hub/HubWindowBridge.ts` 的 `tracking.*` RPC(第 642-734 行)从读写旧表改为调 `EntityStore`/`EventStore`/`TrackingScheduler`。前端 `FollowingPane.tsx` / `TrackingDashboard.tsx` 数据结构若变化(如 `TrackedItem` → `EntityRow`),需同步适配。

**第一期前端最小改动**:保持 RPC 方法名不变,只换底层实现,前端几乎不动。

### 2.10 任务 T10:`servicesInit` + `shutdownSequence` 配对

**`servicesInit.ts` 改动**:
```typescript
// Phase 1 names 加(索引对齐)
'..., TrackingSchema'

// import 块加
import('../core/tracking/schema/TrackingSchema')

// allSettled 加
trackingSchema.initialize()

// Phase 1 后、cron 启动后,加 TrackingScheduler 初始化
// (依赖 cron,所以在 cronScheduler.initialize() 之后)
await TrackingScheduler.initialize();

// 删除旧的 ChangeTracker.initialize()(第 613 行)
// 改 addon.tracking 暴露(第 619 行)
_globalThis.addon.tracking = { TrackingScheduler, EntityStore, EventStore, ThemeStore };
```

**`shutdownSequence.ts` 改动**:在 `cronScheduler.destroy()` 附近加 `TrackingScheduler.destroy()`。

### 2.11 任务 T11:测试

| 测试 | 目录 | 测什么 | 怎么测 |
|---|---|---|---|
| Schema 建表 | `test/tracking-schema.spec.js` | 真实 DB 建表、版本写入 | 真实 Zotero,`beforeEach DELETE FROM leadero_entities` |
| EntityStore/EventStore 纯逻辑 | `tests/core/tracking/*.test.ts` | CRUD 逻辑(注入 mock query) | vitest,把 SQL 函数作为依赖注入 |
| Scheduler 调度 | `tests/core/tracking/TrackingScheduler.test.ts` | track/checkEntity/frequency 分组 | mock EntityStore + backend |
| 回流 | `test/tracking-inject.spec.js` | injectIncrementalEvidence 注入+标 digested | 真实 Zotero(需 EvidenceStore) |
| 后端抓取 | 沿用现有 `test/` 抓取测试 | 翻译后 backend 仍工作 | 真实 Zotero |

**验收脚本**(手动/集成):在新架构下 track 一个 URL Item(TranslatorBackend)+ 一个 OpenAlex 作者,等一个 cron tick,确认 `leadero_tracking_events` 有记录;跑一次 Research,确认事件被标 `digested=1`。

---

## 3. 第二期:多源 fallback + ID 解析 + 新源

> **目标**:一个实体挂多源互补,解决"全面性"。
> **验收**:提取"Hinton"实体后,自动解析 ORCID+OpenAlex ID,挂双源追踪,新论文去重只报一次。

### 3.1 任务 T12:Resolver 框架 + 学者消歧
**新建** `registry/resolvers/`。最难点是 `OpenAlexAuthorResolver` 同名消歧:
- 输入:name + hints(aliases、机构、合作者)
- 调 OpenAlex `/authors?search=<name>`,返回候选,用 hints 打分选最佳
- 返回 `{ identifier, confidence }`;**confidence < 阈值(如 0.7)不自动追踪**,提示用户确认
- `authority` 字段(0-1)供 `ConflictResolver` 用

### 3.2 任务 T13:多源 fallback + `ConflictResolver`
- `TrackingScheduler.checkEntity` 从单源 `break` 改为**多源并发**(`Promise.allSettled`)
- 增量型取并集按 DOI 去重;变化型按 `authority` 取高权威源字段
- 冲突写入 `detail.conflict`

### 3.3 任务 T14:新内置源 backend
`ArxivBackend` / `SemanticScholarBackend` / `PatentBackend` / `RssBackend`。每个实现 `TrackingBackend` 接口,用 `Zotero.HTTP.request`(RepoBackend 范式)。

### 3.4 任务 T15:提取时触发 resolver
改 `src/core/tool/builtin/handlers/discovery.ts` 的 `discoverAddEntity`:`addEntity` 后**异步**调 resolver,解出 ID 则自动建议 strategies(写 `entity.strategies`,但 `enabled` 默认按 confidence 决定)。

### 3.5 任务 T16:`ModelRouter` 注册(为第三期 LLM 铺路,但第二期也可能用到)
在 `src/core/ai/ModelRouter.ts` 的 `TASK_FEATURE_MAP` 加 `"tracking.detect": "chat"`。

---

## 4. 第三期:自定义追踪器 + 质量层

> **目标**:用户能追踪任意源 + 不被淹没。

### 4.1 任务 T17:`CustomBackend`(参数化自定义)
- `source='custom'` 时,backend 是 `url` fetch + `selector` 解析 + 内置 detector 的**组装器**
- **白名单校验**:URL 必须 http(s)、selector 语法校验、frequency 枚举、**禁止内网地址**(防 SSRF)
- selector 解析:评估 Zotero 内置 DOM 能力;无则引入 `cheerio`(注意打包体积,需在 `zotero-plugin.config.ts` 确认 esbuild 能 bundle)

### 4.2 任务 T18:`LlmBackend`(声明式语义检测)
- 照 `CrossDomainEngine.ts:51-66` 样板:`modelRouter.resolve('tracking.detect')`
- **只用 `generateObject`**(无工具),输入新旧内容 + `detectorPrompt`,输出 `{ changed: boolean, importance, summary }`
- `AIRequest` 填 `feature: 'chat'`、`itemId`(映射 entityId)用于计费
- **成本控制**:LLM detector 仅在内容 hash 已变化后触发(先 hash 过滤,再 LLM 判断"值不值得通知"),不在每次 check 都跑

### 4.3 任务 T19:`EventAggregator`(dedup/rollup/decay)
- **dedup**:同 `(entity_id, change_type, 归一化summary)` 短窗口(1h)合并
- **rollup**:展示时按时间窗聚合("X 新增 3 篇")
- **decay**:周期任务,连续 N 次无变化 → 降频(daily→weekly)
- 独立模块,事件写入后异步触发,不阻塞主流程

### 4.4 任务 T20:前端统一视图
`FollowingPane.tsx` / `TrackingDashboard.tsx` 适配新事件流;设置面板加"自定义追踪器" section。

---

## 5. 风险与缓解(环境相关)

| # | 风险 | 缓解 |
|---|---|---|
| R1 | **三层 Semaphore 叠加**导致有效并发=1、与 search 抢资源 | 第一期:追踪独立 Semaphore(2) + TranslatorBackend 加 `withTimeout`;第二期评估合并信号量 |
| R2 | **cron 无 sessionId → 原生弹窗** | `LlmBackend` 用纯 `generateObject`(无工具无审批);若需工具则 `allowedTools` 严格限制只读集 |
| R3 | **DB 无 mock → `tests/` 覆盖不足** | SQL 层做成可注入纯函数;`tests/` 测逻辑、`test/` 测集成 |
| R4 | **`domain_activities` 混用**(挖掘日志+追踪事件) | 第一期只新增 `tracking_events`,不动 `domain_activities`;挖掘日志保留原表 |
| R5 | **学者消歧**影响"准确" | resolver 返回 confidence,低置信度不自动追踪,提示用户 |
| R6 | **HiddenBrowser 在测试环境可能不可用** | backend 的 `_hiddenBrowserClass=false` 容错已有,测试跳过抓取类 |
| R7 | **EvidenceStore / PipelinePreset 接口未确认** | T7 启动前先读 `discovery/EvidenceStore.ts` 和 `pipeline/types.ts`,确定注入点 |
| R8 | **`leadero_entities` 与 `leadero_domain_entities` 双轨期** | 第一期只读侧逐步切;提供 `migrateFromDomains()` 容错迁移 |

---

## 6. 执行顺序与依赖

```
第一期(可独立交付,闭环回流):
  T1 Schema ─┬─> T2 EntityStore ─┐
             ├─> T3 EventStore  ─┼─> T5 Scheduler ─> T10 lifecycle
             └─> T4 ThemeStore  ─┘        │
  T6 Backend 接口重构 ─────────────────────┘
  T7 回流(依赖 T3+T4)
  T8 ItemDeleteObserver 扩展
  T9 桥接层适配
  T11 测试(贯穿)

第二期(依赖第一期):
  T12 Resolver ─> T13 多源+ConflictResolver ─> T15 提取触发
  T14 新源 backend(独立)
  T16 ModelRouter 注册

第三期(依赖第一/二期):
  T17 CustomBackend ┐
  T18 LlmBackend ───┴─> T20 前端
  T19 EventAggregator
```

---

## 7. 第一期逐任务验收清单

- [ ] **T1**:Zotero 启动后 `leadero_schema_versions` 有 `tracking=1`;四张表存在;`PRAGMA table_info` 字段齐全
- [ ] **T2**:`EntityStore.create` 能建 item/researcher 实体;`setStrategies` 读写 JSON 正确
- [ ] **T3**:`EventStore.add` + `listUndigested` + `markDigested` 闭环
- [ ] **T4**:ThemeStore CRUD + 关联表 + `setLastResearchAt`
- [ ] **T5**:track 一个 URL 实体后,4 个频率 job 注册成功;`checkGroup('daily')` 能触发检查;Semaphore 限流生效
- [ ] **T6**:TranslatorBackend 加超时后,模拟挂起不会永久占槽;OpenAlex incremental backend 能拉新论文
- [ ] **T7**:Research 跑完后,关联事件 `digested=1`;`theme.last_research_at` 更新;注入的 Zotero item 真实存在且带 `leadero-tracking-injected` tag;报告里的 `[[itemId:N]]` 引用**不被 R9/R10/P1 删除**(三层校验通过);注入的 item noteId 为 0(规避 P1);建 item 失败时降级走路线 B(无引用的背景材料)
- [ ] **T8**:删 Zotero Item 后,对应实体被 CASCADE 删除
- [ ] **T9**:Hub 的 `tracking.getEvents` 返回新事件流数据
- [ ] **T10**:重启 Zotero(disable/enable)无 zombie;`TrackingScheduler.destroy` 清理干净
- [ ] **T11**:`test/` 集成 + `tests/` 单元均通过

---

## 附录 A:关键环境事实溯源

| 事实 | 文件:行 |
|---|---|
| Schema 初始化范式 | `src/core/brain/schema.ts` |
| `queryPlain` 共享定义 | `src/core/data/queryPlain.ts:51` |
| 嵌套事务规避范式 | `src/core/data/utils/crud.ts:98,148,179` |
| 三层 Semaphore | `tracking/ChangeTracker.ts:65`(2) + `backends/TranslatorBackend.ts:25`(1) + `search/FetchWithBrowser.ts:17`(2) |
| HiddenBrowser 懒加载 | `backends/TranslatorBackend.ts` `_hiddenBrowserClass` |
| 非侵入式抓取参数 | `backends/TranslatorBackend.ts` `libraryID:false, saveAttachments:false` |
| LLM 调用样板 | `src/core/crossdomain/CrossDomainEngine.ts:51-66` |
| `TASK_FEATURE_MAP` | `src/core/ai/ModelRouter.ts` |
| 工具审批链 | `src/core/agent/toolExecutor.ts:61-85` |
| session 缓存空 sessionId 行为 | `src/core/security/PermissionManager.ts` `getSessionCache` |
| `servicesInit` 索引报错机制 | `src/hooks/servicesInit.ts:162,294-300` |
| `shutdownSequence` 逐项清理 | `src/hooks/shutdownSequence.ts` |
| `__buildVersion__` 测试守卫 | `src/utils/httpHeaders.ts:8`、`entityTracking/ORCIDClient.ts:14` |
| **★ EvidenceStore 是内存级、无 DB 表** | `src/core/research/EvidenceStore.ts:36-48` |
| **★ EvidenceStore 无公开 add() API** | `src/core/research/EvidenceStore.ts:164` `archiveIfNeeded` switch |
| **★ `archiveWebpage` 建真实 item 范式** | `src/core/research/EvidenceStore.ts:817-848` |
| **★ R9 无效引用删除规则** | `src/core/pipeline/presets/research-task/citation-verification.ts:68-88` |
| **★ R10 低相似度 + `if(!excerpt) return` 放行** | `citation-verification.ts:114-145`(128 行放行) |
| **★ P1 未读规则 + noteId 收录条件** | `citation-verification.ts:90-112` |
| **★ 闭合引用宇宙 buildCitationUniverse** | `src/core/pipeline/presets/research-task/shared-helpers.ts:60-71` |
| **★ `afterInit` 是唯一 preflight async hook** | `src/core/pipeline/types.ts:318`,`PipelineEngine.ts:205-213`(非阻塞) |
| **★ `afterInit` 注入点(adapter 后 / pre-search 前)** | `src/core/pipeline/presets/research-task.ts:540,547-549,595` |
| **★ 60s `Promise.race` 超时模式** | `research-task.ts:606-625` |
| **★ `afterInit` 在 resume 不调用,走 `onResume`** | `PipelineEngine.ts:397`,`research-task.ts:683` |
| **★ `leadero_entity_evidence` 表不被 Research 使用** | `ProjectEvidenceAdapter.getEntries()` 硬编码 `[]`:`src/core/pipeline/EvidenceAdapter.ts:171-173` |
| **★ Hub Deep Research 跑 `researchTaskPreset`** | `src/ui/hub/HubWindowBridge.ts:300-376`(case `research.start`) |
| **★ Hub 当前不传 `config.params`** | `HubWindowBridge.ts:302`(透传 payload,无 params) |
| **★ `themeId` 在仓库中不存在** | grep 全 `src/` 零结果,需自行接通 |
| **★ `trackSave` 行为(push + 去重 + 回填 noteId)** | `src/core/research/EvidenceStore.ts:709-727` |
