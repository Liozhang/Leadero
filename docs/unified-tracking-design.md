# Leadero 统一追踪架构设计

> **状态**:设计稿,待评审
> **决策组合**:完全统一 + 参数化&声明式 LLM 自定义 + 全栈打通(广度/质量/回流) + 实体全局共享主题作视图
> **向后兼容**:**不考虑**。升级时清空旧 `item_tracks` 追踪状态(Zotero Item 本身不删),用户在新架构下重新设置追踪。不写迁移脚本,不双轨并行。
> **目标**:把 Leadero 从"追踪两类特定对象(ORCID 作者 + URL 网页)的通知器",重构为**以实体为中心、多源 fallback、主题组织、自定义追踪源、并反哺 Deep Research 的情报系统**。

---

## 0. 一句话原则

> **一切皆实体(Entity)。追踪策略是实体的属性。主题只是实体的视图过滤器。追踪产生的事件必须被消费(通知人 + 喂给 Research)。**

---

## 1. 现状诊断(基于真实代码)

| 维度 | 现状 | 问题 |
|---|---|---|
| **存储** | 两套并行:`leadero_item_tracks`(Zotero Item) + `leadero_domain_entities`(域实体) | 主键语义不同(item_id vs 自增+type+name+domain_id),无法统一查询 |
| **事件** | 两套:`leadero_item_changes`(独立) + `leadero_domain_activities`(domain_id NOT NULL) | 事件流割裂,且 activities 强绑 domain |
| **调度** | `ChangeTracker`(每 Item 一个 cron job) + `DiscoveryCronManager`(每 domain 一个 job) + `EntityTracker`(注册但无调用方) | 调度入口分散,`EntityTracker.check()` 无任何调用方(半成品/死代码) |
| **ID 解析** | **无**。`metadata.tracking.source/identifier` 全代码库无人写入 | ORCID/OpenAlex 追踪功能实质上不可用 |
| **追踪→Research** | `research-project.ts` 的 `onPhaseComplete` 只 `syncToBrain`+`updateDomain`,**完全不读 tracking 事件** | 追踪是死胡同,信息不被消费 |
| **自定义** | 无 | 用户无法追踪任意源 |

**关键证据**:
- `EntityTracker` 仅在 `src/hooks/servicesInit.ts:99` 注册,无 `check()` 调用方。
- `tracking.source/identifier` 在 `src/` 全域无写入点(grep 零结果)。
- `research-project.ts:107-154` 的 `onPhaseComplete` 无任何 tracking 读取。

---

## 2. 终态架构

```
┌─────────────────────────────────────────────────────────────┐
│                    主题 (Theme / Domain)                      │
│         seed_keywords / seed_papers / collection_id          │
│                    (仅视图过滤器,不持有追踪)                  │
└────────────────────────────┬────────────────────────────────┘
                             │ 过滤
                             ▼
┌─────────────────────────────────────────────────────────────┐
│              实体 (Entity) — 全局共享,单一模型                 │
│  kind ∈ {item, researcher, institution, dataset,             │
│           venue, software, ...}                              │
│  strategies: TrackingStrategy[]   ← 追踪策略(实体属性)        │
└────────────────────────────┬────────────────────────────────┘
                             │
         ┌───────────────────┼───────────────────┐
         ▼                   ▼                   ▼
   ① 提取(resolver)   ② 统一调度          ③ 多源 fallback
   name → 权威 ID      TrackingScheduler    strategies[] 并发/顺序
   (网络查询)          (单入口)             去重 + 冲突仲裁
                             │
                             ▼
┌─────────────────────────────────────────────────────────────┐
│            统一事件流 (tracking_events)                       │
│  subject_id / kind / change_type / summary / detected_at     │
│  + ④ 去噪聚合层 (dedup / rollup / decay)                     │
└──────────┬──────────────────────────────┬───────────────────┘
           ▼                              ▼
   ⑤ 用户通知                         ⑥ 追踪→Research 回流
   (FollowingPane /                    (Phase1 前增量注入:
    TrackingDashboard)                  自上次 Research 以来的事件
                                        作为高优先级种子证据)
```

---

## 3. 数据模型(新 schema,不考虑迁移)

### 3.1 实体表 `leadero_entities`(取代 item_tracks + 重构 domain_entities)

```sql
CREATE TABLE leadero_entities (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  kind            TEXT NOT NULL,        -- 'item' | 'researcher' | 'institution' | 'dataset' | 'venue' | 'software' | 'custom'
  name            TEXT NOT NULL,
  aliases         TEXT,                 -- JSON array
  description     TEXT NOT NULL DEFAULT '',
  metadata        TEXT,                 -- JSON: 保留域信息、confidence、source_urls 等
  -- 追踪策略序列化为 JSON 字段(实体属性,非外键)
  strategies      TEXT,                 -- JSON: TrackingStrategy[]
  status          TEXT NOT NULL DEFAULT 'idle',  -- 'idle' | 'active' | 'error' | 'paused'
  last_active_at  INTEGER,
  source          TEXT NOT NULL DEFAULT 'ai',    -- 'ai' | 'manual' | 'resolver'
  created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  updated_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  UNIQUE(kind, name)
);
CREATE INDEX idx_entities_kind ON leadero_entities(kind);
CREATE INDEX idx_entities_status ON leadero_entities(status);
```

**设计要点**:
- `kind='item'` 的实体,在 `metadata.zoteroItemId` 里持有 Zotero Item ID —— Item 不占独立表,而是实体的一种。
- **去掉 `domain_id NOT NULL`**。实体全局共享。主题与实体的多对多关系见 §3.3。
- `strategies` 是 JSON 数组,允许多源 fallback。

### 3.2 统一事件流 `leadero_tracking_events`(取代 item_changes + domain_activities 追踪事件部分)

```sql
CREATE TABLE leadero_tracking_events (
  id            TEXT PRIMARY KEY,       -- 'evt_{timestamp}_{rand}'
  entity_id     INTEGER NOT NULL REFERENCES leadero_entities(id) ON DELETE CASCADE,
  strategy_idx  INTEGER NOT NULL DEFAULT 0,  -- 来自 entity.strategies 的第几个源
  change_type   TEXT NOT NULL,          -- 'new_publication' | 'content' | 'metadata' | 'release' | 'semantic' | 'custom'
  summary       TEXT NOT NULL,          -- 人类可读摘要
  detail        TEXT,                   -- JSON: fieldChanges / releaseTags / paper meta 等
  detected_at   INTEGER NOT NULL,
  importance    TEXT NOT NULL DEFAULT 'medium',  -- 'high' | 'medium' | 'low' (用于 rollup/通知分级)
  read          INTEGER NOT NULL DEFAULT 0,
  digested      INTEGER NOT NULL DEFAULT 0       -- 是否已被 Research 消费(见 §6)
);
CREATE INDEX idx_events_entity_time ON leadero_tracking_events(entity_id, detected_at);
CREATE INDEX idx_events_unread ON leadero_tracking_events(read, detected_at);
CREATE INDEX idx_events_undigested ON leadero_tracking_events(digested, detected_at);
```

**关键**:`digested` 字段是追踪→Research 回流的锚点(§6)。

### 3.3 主题表 `leadero_themes` + 主题-实体关联(多对多)

```sql
CREATE TABLE leadero_themes (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  seed_keywords   TEXT,                 -- JSON array
  seed_paper_ids  TEXT,                 -- JSON array
  scope           TEXT,
  collection_id   INTEGER,              -- 绑 Zotero 文献夹
  last_research_at INTEGER,             -- 上次 Deep Research 时间(回流锚点)
  config          TEXT,
  created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  updated_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

CREATE TABLE leadero_theme_entities (
  theme_id    TEXT NOT NULL REFERENCES leadero_themes(id) ON DELETE CASCADE,
  entity_id   INTEGER NOT NULL REFERENCES leadero_entities(id) ON DELETE CASCADE,
  is_key      INTEGER NOT NULL DEFAULT 0,   -- 是否为该主题的"关键实体"
  added_at    INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  PRIMARY KEY (theme_id, entity_id)
);
CREATE INDEX idx_theme_entities_entity ON leadero_theme_entities(entity_id);
```

**设计要点**:
- `is_key` 标记关键实体(主题锚),决定 Research 的优先关注对象。
- `last_research_at` 是回流的时间游标(§6)。
- 旧 `leadero_domains` 重命名/演化为 `leadero_themes`;旧 `leadero_domain_entities` 数据并入 `leadero_entities` + `leadero_theme_entities`。

---

## 4. 核心数据结构(TypeScript)

```typescript
// === 实体 ===
type EntityKind =
  | 'item' | 'researcher' | 'institution' | 'dataset'
  | 'venue' | 'software' | 'custom';

interface TrackedEntity {
  id: number;
  kind: EntityKind;
  name: string;
  aliases?: string[];
  description?: string;
  metadata?: Record<string, any>;   // kind=item 时含 zoteroItemId
  strategies: TrackingStrategy[];   // ← 追踪策略(实体属性)
  status: 'idle' | 'active' | 'error' | 'paused';
  lastActiveAt?: number;
}

// === 追踪策略(多源 fallback + 自定义) ===
interface TrackingStrategy {
  id: string;                       // 策略实例 ID
  source: TrackingSource;           // 数据源
  identifier: string;               // 该源下的稳定 ID / URL
  detector: DetectorType;           // 检测器
  detectorPrompt?: string;          // detector='llm' 时的语义判断提示
  selector?: string;                // source='url' 时的 CSS 选择器(只看这部分)
  schedule: TrackingFrequency;      // 'hourly' | 'daily' | 'weekly' | 'monthly'
  priority: number;                 // fallback 顺序 / 权威性排序
  enabled: boolean;
  lastSync?: { at: number; cursor: string };  // 增量游标
  isCustom?: boolean;               // 用户自定义标记
}

type TrackingSource =
  | 'url' | 'github'                // 内置:网页/仓库
  | 'orcid' | 'openalex_author' | 'openalex_institution'  // 内置:学术
  | 'arxiv' | 'semantic_scholar' | 'patent' | 'rss'       // 内置:扩展源
  | 'custom';                       // 用户自定义(参数化)

type DetectorType =
  | 'content_hash'                  // 正文 hash 比对(内置,零成本)
  | 'metadata_diff'                 // 元数据字段 diff(内置,零成本)
  | 'incremental'                   // 增量游标(新论文列表,内置)
  | 'release_tags'                  // GitHub release(GitHub API)
  | 'llm';                          // 声明式语义判断(复用 agent 沙箱)

type TrackingFrequency = 'hourly' | 'daily' | 'weekly' | 'monthly';

// === 事件 ===
interface TrackingEvent {
  id: string;
  entityId: number;
  strategyIdx: number;
  changeType: 'new_publication' | 'content' | 'metadata' | 'release' | 'semantic' | 'custom';
  summary: string;
  detail?: { fieldChanges?: FieldChange[]; releaseTags?: string[]; paper?: PaperMeta };
  detectedAt: number;
  importance: 'high' | 'medium' | 'low';
  read: boolean;
  digested: boolean;
}
```

---

## 5. TrackingSourceRegistry — 追踪源注册表

**核心抽象**:内置源与用户自定义源是同一等公民,统一注册。

```
src/core/tracking/
├── registry/
│   ├── TrackingSourceRegistry.ts   # register/resolve/enumerate
│   ├── resolvers/                  # name → 权威 ID(网络查询)
│   │   ├── OrcidResolver.ts
│   │   ├── OpenAlexAuthorResolver.ts
│   │   ├── OpenAlexInstitutionResolver.ts
│   │   ├── GithubResolver.ts
│   │   └── index.ts
│   ├── backends/                   # fetch + detect(复用现有 + 新增)
│   │   ├── ResourceBackend.ts      # 接口(已存在,扩展 detector mode)
│   │   ├── url/                    # TranslatorBackend / ScrapeBackend(复用)
│   │   ├── GithubBackend.ts        # RepoBackend(复用)+ release_tags detector
│   │   ├── OpenAlexBackend.ts      # incremental detector
│   │   ├── OrcidBackend.ts
│   │   ├── ArxivBackend.ts         # 新增
│   │   ├── SemanticScholarBackend.ts  # 新增
│   │   ├── PatentBackend.ts        # 新增
│   │   ├── RssBackend.ts           # 新增
│   │   ├── LlmBackend.ts           # 声明式语义检测(复用 agent + permission)
│   │   └── CustomBackend.ts        # 参数化自定义(url+selector+detector 组合)
│   └── types.ts
```

### Resolver(第二期核心):name → identifier

```typescript
interface SourceResolver {
  source: TrackingSource;
  /** 给定实体名(+可选线索),返回该源的稳定 ID。null=解不出。 */
  resolve(name: string, hints?: { type: EntityKind; aliases?: string[]; urls?: string[] }): Promise<ResolvedId | null>;
  /** 权威性评分,用于多源冲突仲裁(§7) */
  authority: number;  // 0-1
}
interface ResolvedId { identifier: string; confidence: number; }
```

**举例**:`OpenAlexAuthorResolver.resolve('Geoffrey Hinton')` → 调 OpenAlex search API,做同名消歧,返回 `{ identifier: 'A9214...', confidence: 0.92 }`。同名学者消歧是这个模块最难的活,决定"准确"。

### Backend:fetch + detect

```typescript
interface TrackingBackend {
  source: TrackingSource;
  mode: 'snapshot' | 'incremental';   // 决定 detect 签名
  fetch(ctx: FetchContext): Promise<BackendSnapshot | null>;
  detect?(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult;       // snapshot 模式
  detectIncremental?(cursor: string): Promise<{ newItems: PaperMeta[]; cursor: string }>;  // incremental 模式
}
```

**安全红线落地**:
- 用户自定义(`source='custom'`)**只能选 `url` 作 fetch + 内置 detector 组合**,或 `detector='llm'` 复用 agent 沙箱。
- **绝不执行用户代码**。CustomBackend 是参数组装器,不是代码运行器。

---

## 6. 追踪→Research 回流(最高优先级闭环)

### 当前裂缝
`research-project.ts` 的 `onPhaseComplete` 只写 domain/brain,**从不读 tracking 事件**。追踪信息是死胡同。

### 设计:Phase 1 前增量注入

在 Deep Research pipeline 的 **Phase 1 Exploration 之前**,新增一个 **`injectIncrementalEvidence` 步骤**(研究项目预设的新前置 hook):

```
research.run(themeId, question)
  ↓
[新增] injectIncrementalEvidence(themeId, since=theme.last_research_at)
  │  SELECT * FROM leadero_tracking_events
  │  WHERE entity_id IN (该主题关联的实体)
  │    AND detected_at > since
  │    AND digested = 0
  │  → 转成高优先级种子证据,推入 EvidenceStore
  │  → 标记 digested = 1
  ↓
Phase 1: Exploration(现在能"看见"最近一个月的新论文/新 release)
  ↓
Phase 2-5: ...(原样)
  ↓
onPhaseComplete: theme.last_research_at = now
```

**接入点**:`src/core/pipeline/presets/research-project.ts` 的 preset 定义,在 `phases` 数组前加一个 `beforeRun` hook;`EvidenceStore` 已有持久化能力可直接复用。

**价值**:追踪不再是通知器,而是 Research 的实时耳目。这是整个统一方案 ROI 最高的闭环。

---

## 7. 事件去噪聚合(质量层,否则用户被淹没)

多源 fallback 会重复报同一事件。三层处理:

1. **dedup**(写入时):同一 `(entity_id, change_type, 归一化summary)` 在短窗口(如 1h)内只保留一条,合并多源信息到 `detail.sources`。
2. **rollup**(展示/通知时):一段时间窗(如一夜)内同 entity 的多条事件,聚合成"X 新增 3 篇论文"一条摘要通知。
3. **decay**(周期任务):某 strategy 连续 N 次检查无变化,自动降频(daily→weekly);长时间无活动实体标 `status='idle'`。

**实现**:独立的 `EventAggregator` 模块,在事件写入后异步触发,不阻塞检测主流程。

---

## 8. 多源冲突仲裁

多源返回不一致(ORCID 说 5 篇,OpenAlex 说 3 篇)。规则:

- **按 `resolver.authority` 排序**,高权威源的结果优先。
- 增量型(new_publication):**取并集,去重**(按 DOI/title),不丢信息。`detail.sources` 记录每篇来自哪个源。
- 变化型(content/metadata):若多源都报变化,**以最高权威源的字段为准**;若仅低权威源报变化而高权威源未报,**标记 `importance='low'` 待复核**。
- 冲突写入 `detail.conflict` 字段,前端可提示用户"多源不一致"。

---

## 9. 自定义追踪器(参数化 + 声明式 LLM)

### 用户可见形态(UI / 配置)

```yaml
# 用户在设置里定义一个自定义追踪器(数据,不是代码)
name: "NeurIPS 2026 deadline"
source: url
identifier: "https://neurips.cc/Conferences/2026/Dates"
selector: ".important-dates"      # CSS 选择器:只看这部分变化
detector: content_hash            # 内置检测器
schedule: weekly
```

或进阶语义版:

```yaml
name: "某博客架构更新"
source: url
identifier: "https://blog.example.com"
detector: llm                     # 声明式语义判断
detectorPrompt: "只有关于模型架构更新的文章才提醒我,翻译并总结要点"
schedule: daily
```

### 安全保证(第三轮红线)

| 允许 | 禁止 |
|---|---|
| `source: url` + `selector` + 内置 detector 组合 | 用户提交任意 JS/代码片段 |
| `detector: llm` + prompt(走 agent + permission 沙箱) | 用户脚本被 cron 直接执行 |
| 参数校验白名单(URL 协议、selector 语法、频率枚举) | 任意网络请求到内网地址 |

**复用**:`LlmBackend` 复用 `AgentEngine` + 既有 permission 系统(`docs/security.md`)。`CustomBackend` 复用 `ScrapeBackend` 的抓取 + `selector` 解析(需引入轻量 CSS 选择器解析,如 `cheerio` 或 Zotero 内置解析)。

---

## 10. 三期交付计划

> 终态锁定 §2 架构。分三期,每期独立可验证。不考虑向后兼容,故无迁移脚本环节。

### 第一期:统一基础 + 回流闭环
**目标**:消灭两套表、打通追踪→Research,让追踪不再是死胡同。

| 任务 | 文件 | 说明 |
|---|---|---|
| 新 schema:entities / tracking_events / themes / theme_entities | 新建 `src/core/tracking/schema.ts` | §3。在 `servicesInit` 初始化 |
| 统一调度入口 `TrackingScheduler` | 新建 `src/core/tracking/TrackingScheduler.ts` | 单一 `track/untrack/checkAll`,复用 `CronScheduler`(§11) |
| 实体存储 `EntityStore`(CRUD + strategies 读写) | 新建 `src/core/tracking/EntityStore.ts` | 取代 TrackingStore + 复用 domain_entities 逻辑 |
| 统一事件存储 `EventStore` | 新建 `src/core/tracking/EventStore.ts` | 取代 item_changes + domain_activities 追踪部分 |
| 迁移现有 backends 到新 Backend 接口 | 改 `src/core/tracking/backends/*.ts` | Translator/Scrape/Repo/OpenAlex/Orcid |
| **追踪→Research 回流** | 改 `research-project.ts` 加 `beforeRun` hook + 新建 `injectIncrementalEvidence` | §6,最高 ROI |
| 清理旧表 | 改 `servicesInit.ts` | 删 `item_tracks/item_changes` 初始化,旧 `domain_*` 表保留只读到新表 |

**验收**:能在新架构下追踪一个 URL Item + 一个 OpenAlex 作者,事件统一落 `tracking_events`,跑一次 Deep Research 能在 Phase1 前把新事件吃进去。

### 第二期:多源 fallback + ID 解析(resolver)+ 新内置源
**目标**:解决"全面性",一个实体挂多个源互补。

| 任务 | 说明 |
|---|---|
| `TrackingSourceRegistry` + Resolver 框架 | §5 |
| 学者消歧:`OpenAlexAuthorResolver` / `OrcidResolver`(最难点) | 同名学者 disambiguation |
| 多源 fallback 调度(并发/顺序 + dedup) | `TrackingScheduler` 扩展 |
| 新内置源:arxiv / semantic_scholar / patent / rss | §5 backends |
| 实体提取时触发 resolver | 改 `discovery.ts discoverAddEntity`:入库后异步解 ID、自动建议 strategies |
| 多源冲突仲裁 | §8 |

**验收**:提取"Hinton"实体后,系统自动解析 ORCID+OpenAlex ID,挂双源追踪,新论文去重后只报一次。

### 第三期:自定义追踪器 + 质量层
**目标**:用户能追踪任意源 + 不被淹没。

| 任务 | 说明 |
|---|---|
| 参数化自定义追踪器(`CustomBackend`) | §9,白名单校验 |
| 声明式 LLM detector(`LlmBackend`) | §9,复用 agent 沙箱 |
| 自定义追踪器 UI(设置面板) | SettingsPane 新增 section |
| 事件去噪聚合(`EventAggregator`:dedup/rollup/decay) | §7 |
| 前端统一视图改造 | FollowingPane / TrackingDashboard 适配新事件流 |

**验收**:用户能自定义追踪一个会议 deadline 页面(weekly + content_hash),以及一个博客(LLM 判断只报架构更新);一晚产生 10 条事件能 rollup 成 1 条摘要。

---

## 11. 调度统一:如何复用现有 CronScheduler

现有两套调度要收敛:
- `ChangeTracker.registerCron()`:每 Item 一个 cron job(`CRON_MARKER` 标记)。
- `DiscoveryCronManager`:每 domain 一个 job。

**统一方案**:不每个实体注册一个 cron job(会爆炸),而是注册**少量固定 job**,按 schedule 分组:
- `__tracking_hourly__` / `__tracking_daily__` / `__tracking_weekly__` / `__tracking_monthly__` 共 4 个 job。
- job 触发时,`TrackingScheduler.checkGroup(frequency)` 查出该频率下所有 enabled 的 strategies,逐实体 check(复用 `Semaphore` 限流,现有 `MAX_CONCURRENT_CHECKS=2` 保留)。

**接入点**:复用 `CronScheduler.addJob`(`src/core/cron/CronScheduler.ts:62`),payload kind 用 `systemEvent`。在 `servicesInit` 注册这 4 个 job。

---

## 12. 主题(Theme)与实体的关系(回应"主题作视图")

- 实体**全局共享**,追踪策略是实体属性。
- 主题只决定"在当前视图显示哪些实体的活动"(`leadero_theme_entities` 多对多)。
- `is_key` 标记关键实体:Research 的优先关注对象、回流时高 importance。
- 取消关注主题 = 删 `theme_entities` 关联(**不删实体、不停追踪**)。实体追踪与主题解耦。
- 一个实体(Hinton)可属多个主题,追踪策略只此一份。

---

## 13. 风险与开放问题

| # | 风险 | 应对 |
|---|---|---|
| 1 | **学者同名消歧**(第二期)难度高,直接影响"准确" | resolver 返回 confidence;低置信度不自动追踪,提示用户确认;可用合作者网络/机构辅助消歧 |
| 2 | 多源 fallback 的 **API 配额/Token 成本**爆炸 | 按 frequency 分组调度(§11)已限流;LLM detector 默认仅在 change 后触发,不在每次 check 都跑 |
| 3 | `domain_activities` 表还承载"挖掘活动日志"(非追踪),不能简单删 | 第一期只迁移"追踪相关活动",挖掘日志保留在旧表或新建 `mining_activities` |
| 4 | CSS `selector` 解析依赖 | 评估 Zotero 内置 DOM 解析能力;无则引入 `cheerio`(注意插件打包体积) |
| 5 | `kind=item` 实体与 Zotero Item 删除同步 | 复用现有 `ItemDeleteObserver`(监听 Zotero 删除事件,级联删实体) |

---

## 14. 决策记录

| 决策 | 选择 | 理由 |
|---|---|---|
| 架构路线 | **完全统一** | 无技术债;不考虑向后兼容使迁移成本归零 |
| 自定义边界 | **参数化 + 声明式 LLM** | 强大到能语义判断,但不开任意代码执行口 |
| 首要闭环 | **追踪→Research 回流**(第一期含) | 最高 ROI;消灭"死胡同"是统一方案的灵魂 |
| 主题模型 | **实体全局共享,主题作视图** | 跨主题复用实体,追踪策略归实体 |

---

## 附:关键文件锚点(真实路径)

| 用途 | 路径 |
|---|---|
| 现有 Item 追踪 | `src/core/tracking/ChangeTracker.ts` / `TrackingStore.ts` |
| 现有实体追踪(半成品) | `src/core/entityTracking/EntityTracker.ts` |
| 域实体存储(重构基础) | `src/core/discovery/DomainEntityStore.ts` |
| 域 schema(演化为主题) | `src/core/discovery/DomainSchema.ts` |
| Research 预设(接入回流) | `src/core/pipeline/presets/research-project.ts` |
| Cron 调度(复用) | `src/core/cron/CronScheduler.ts` |
| 域级 cron(收敛) | `src/core/discovery/DiscoveryCronManager.ts` |
| 后端路由(复用+扩展) | `src/core/tracking/backends/selectBackend.ts` |
| 前端追踪视图 | `src/react/components/Hub/FollowingPane.tsx` / `Tracking/TrackingDashboard.tsx` |
| Hub 桥接层 | `src/ui/hub/HubWindowBridge.ts` |
| 服务初始化 | `src/hooks/servicesInit.ts` |
