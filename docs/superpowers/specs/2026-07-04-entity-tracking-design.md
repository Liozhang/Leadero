# 领域实体追踪 — 作者/PI/实验室/机构追踪

**日期**：2026-07-04  
**状态**：Draft  
**作者**：Claude（brainstorming 协作产出）

---

## 1. 背景与目标

### 1.1 现状

Leadero 已有完整的**领域知识图谱**基础设施（Domain Lens）：

| 已有能力 | 状态 |
|---------|------|
| 实体类型体系 | `researcher` / `lab` / `institution` 类型定义完整（`types/discovery.ts`） |
| 元数据字段 | `ResearcherMetadata` 包含 `orcid` / `hIndex` / `googleScholar` / `affiliation` |
| 实体存储 | `DomainEntityStore` 支持增删改查，`metadata` JSON 列可存追踪状态 |
| 活动记录 | `DomainActivity` 表可记录实体的新产出 |
| 时间戳 | `last_active_at` 列已存在，可用于增量基线 |
| OpenAlex 搜索 | 已集成 `/works` 端点，支持 `author` 过滤参数 |

**缺口**：没有任何基于 ORCID / OpenAlex author ID 的**增量产出追踪**能力。用户无法追踪「某个 PI 最近有什么新论文」。

### 1.2 目标

实现**手动触发、增量更新**的作者/机构追踪：

1. 用户在 Domain Lens 中创建 `researcher` / `lab` / `institution` 实体，可填写 ORCID iD 或 OpenAlex ID
2. 用户点击「检查更新」→ 系统查询数据源，检测自上次检查以来的新论文
3. 新论文自动关联到实体的 `DomainActivity`，并更新 `last_active_at`
4. 双数据源互补：ORCID（终身 ID 稳定） + OpenAlex（论文元数据丰富）
5. 机构追踪通过 OpenAlex institution ID 实现（机构无 ORCID）

### 1.3 非目标

- ❌ Cron 自动轮询（仅手动触发）
- ❌ Google Scholar 抓取（无官方 API，反爬严格）
- ❌ 邮件/推送通知
- ❌ 跨设备同步
- ❌ 实体消歧 AI（用户需手动确认实体身份）

---

## 2. 总体架构

### 2.1 追踪触发流程

```
用户点击实体卡片「检查更新」
  │
  ▼
EntityTracker.check(entityId)
  │
  ├── 读取实体 metadata.tracking
  │     └── { source: 'orcid'|'openalex'|'manual', identifier: '...', lastCheckedAt: ts }
  │
  ├── ORCID 路径
  │     ├── GET https://api.orcid.org/v3.0/{orcid}/works (headers: Accept: application/json)
  │     ├── 过滤 lastCheckedAt 之后的 works
  │     ├── 对每个 work 的 DOI → OpenAlex 补全元数据（标题、期刊、引用数）
  │     └── 返回新增 papers
  │
  ├── OpenAlex 路径
  │     ├── GET https://api.openalex.org/works?filter=author_id:{id},from_publication_date:{date}
  │     └── 返回新增 papers
  │
  ├── 结果处理
  │     ├── 对每篇新 paper → 创建 DomainActivity (type: 'new_publication')
  │     ├── 更新 entity.last_active_at = max(papers 的 publication_date)
  │     └── 更新 metadata.tracking.lastCheckedAt = now
  │
  └── 返回 { added: number, papers: Array, error?: string }
```

### 2.2 双数据源策略

| 实体类型 | 数据源 | 增量查询方式 |
|---------|--------|------------|
| researcher | 有 ORCID → ORCID API（优先）；OpenAlex author ID | ORCID: 本地过滤 date > lastSeenDate；OpenAlex: `from_publication_date` filter |
| lab | PI 的 ORCID 或 OpenAlex author ID | 同 researcher |
| institution | OpenAlex institution ID | `/institutions/{id}/works?filter=from_publication_date` |

| 场景 | 数据源 | 理由 |
|------|--------|------|
| researcher 有 ORCID iD | 优先 ORCID API，OpenAlex 补全 | ORCID 是作者自维护的权威列表 |
| researcher 有 OpenAlex author ID | OpenAlex `/authors/{id}/works` | 直接可用，元数据丰富 |
| researcher 只有名称 | OpenAlex `/works?search=author:{name}` → 用户确认 author ID | 名称搜索可能有多结果，需消歧 |
| lab | 关联 PI 的 ORCID / OpenAlex ID | Lab 无标准化全局 ID |
| institution | OpenAlex `/institutions/{id}/works` | 机构无 ORCID，OpenAlex institution ID 稳定 |
| 双源都有 | ORCID 为主，OpenAlex 补全 + 交叉验证 | 互补 |

### 2.3 ORCID API 细节

**公开数据（无需 token）**：
```
端点：GET https://api.orcid.org/v3.0/{orcid}/works
Header：Accept: application/json
速率限制：10,000 请求/天（公开层）
```

**Member API（需 token）**：
```
端点：同上
Header：Accept: application/json
       Authorization: Bearer {access_token}
速率限制：更高，且可获取 works 的完整信息（包括摘要等）
```

Token 配置：在 preferences 中新增 `apis.orcid.accessToken` 字段，用户从 ORCID 开发者页面获取。

**响应结构（公开层）**：
```json
{
  "group": [
    {
      "work-summary": [
        {
          "title": { "title": "..." },
          "publication-date": { "year": { "value": "2024" }, "month": { "value": "01" }, "day": { "value": "15" } },
          "external-ids": { "external-id": [
            { "external-id-type": "doi", "external-id-value": "10.xxx/yyy" },
            { "external-id-type": "pmid", "external-id-value": "12345678" }
          ]},
          "path": "/work/12345678"
        }
      ]
    }
  ]
}
```

**增量过滤**：
- 解析每篇 work 的 publication-date → ISO 日期字符串（优先用 day，无 day 用 month=01，无 month 用 year=01-01）
- 与 `metadata.tracking.lastCheckedAt` 比较，保留更新的
- 提取 DOI → 调 OpenAlex `/works/{doi}` 补全 citationCount、journal 等元数据
- 无 DOI 的 work：保留基本信息（标题、日期），但跳过元数据补全
```

### 2.4 数据流图

```
                     ┌─────────────┐
                     │  Domain Lens │
                     │   UI 层      │
                     └──────┬──────┘
                            │ 点击「检查更新」
                            ▼
              ┌─────────────────────────┐
              │   LensAggregator /      │
              │   EntityTracker         │
              │  (新增 core 模块)       │
              └──────────┬──────────────┘
                         │
           ┌─────────────┴─────────────┐
           │                           │
    ┌──────▼──────┐          ┌─────────▼────────┐
    │ ORCID Client │          │ OpenAlex Client  │
    │ (新增)       │          │ (扩展现有)       │
    │             │          │ - /authors/{id}/works │
    │             │          │ - /institutions/{id}/works │
    │             │          │ - /works/{doi}   │
    └──────┬──────┘          └─────────┬────────┘
           │                           │
           │   用 DOI 补全元数据        │
           └───────────┬───────────────┘
                       ▼
              ┌────────────────┐
              │ DomainActivity │
              │  (已有表)       │
              └────────────────┘
                       │
                       ▼
              ┌────────────────┐
              │ 更新 entity     │
              │ last_active_at  │
              └────────────────┘
```

---

## 3. 数据模型变更

### 3.1 实体 metadata.tracking 结构

`metadata` JSON 列新增追踪字段（无需 schema 变更）：

```json
{
  "orcid": "0000-0001-2345-6789",
  "hIndex": 42,
  "affiliation": "MIT CSAIL",
  "homepage": "https://...",
  "googleScholar": "https://...",
  // ↓ 新增追踪字段
  "tracking": {
    "source": "orcid",
    "identifier": "0000-0001-2345-6789",
    "openalexId": "A5023888390",
    "lastCheckedAt": 1717500000000,
    "lastSeenDate": "2024-06-01",
    "status": "active",
    "error": null
  }
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `source` | `'orcid'` \| `'openalex'` \| `'openalex_institution'` \| `'manual'` | 主要数据源 |
| `identifier` | string | ORCID iD / OpenAlex author ID / OpenAlex institution ID |
| `openalexId` | string \| null | OpenAlex author/institution ID（双源时存储） |
| `lastCheckedAt` | number | 上次检查的时间戳 |
| `lastSeenDate` | string | 已确认的最新论文日期（YYYY-MM-DD） |
| `status` | `'active'` \| `'error'` | 追踪状态 |
| `error` | string \| null | 上次检查的错误信息（如有） |

### 3.2 DomainActivity 记录

追踪产生的新 activity：

```json
{
  "domain_id": "dom_xxx",
  "activity_type": "new_publication",
  "title": "张三 新增论文: Attention Is All You Need Revisited",
  "description": "检测到自 2024-06-01 以来的 1 篇新论文",
  "importance": "medium",
  "related_entity_ids": [42],
  "timestamp": 1717500000000
}
```

| 字段 | 值 |
|------|----|
| `activity_type` | 固定 `new_publication` |
| `title` | `{实体名} 新增论文: {论文标题}` |
| `importance` | 单篇=`medium`，≥3 篇=`high` |
| `related_entity_ids` | `[entity.id]` |

---

## 4. 核心模块设计

### 4.1 ORCIDClient

**位置**：`src/core/entityTracking/ORCIDClient.ts`

```typescript
export interface OrcidWork {
  doi?: string;
  title: string;
  publicationDate: string;    // "2024-06-01"
  path: string;               // "/work/12345678"
}

export interface OrcidClient {
  fetchWorks(orcid: string, since?: Date): Promise<OrcidWork[]>;
}
```

**职责**：
- 调用 ORCID `/works` 端点
- 解析 publication-date 为 ISO 日期
- 提取 DOI（如果有）
- 无网络/解析错误时返回 `[]` + 可见错误信息

**边界**：不补全元数据，只返回原始 work 列表 + DOI。元数据补全交给 OpenAlex。

### 4.2 EntityTracker

**位置**：`src/core/entityTracking/EntityTracker.ts`

```typescript
export interface TrackResult {
  entityId: number;
  entityName: string;
  source: string;
  checkedAt: number;
  newPapers: Array<{
    title: string;
    doi?: string;
    year?: number;
    journalName?: string;
    citationCount?: number;
    url?: string;
  }>;
  added: number;
  error?: string;
}
```

**职责**：
1. 读取实体 metadata.tracking，决定数据源（ORCID / OpenAlex author / OpenAlex institution）
2. 调用对应 Client
3. 对每篇新论文：补全元数据（OpenAlex by DOI）
4. 批量创建 DomainActivity
5. 更新 entity 的 `last_active_at` 和 `metadata.tracking`
6. 返回 `TrackResult`

**增量过滤逻辑**：
```
newPapers = []
for work in sourceResults:
  pubDate = parse(work.publication_date)
  if pubDate > lastSeenDate:
    enriched = await OpenAlexClient.enrichByDoi(work.doi)
    newPapers.push(enriched)

if newPapers.length > 0:
  maxDate = max(p.publication_date for p in newPapers)
  entity.last_active_at = maxDate
  entity.metadata.tracking.lastSeenDate = maxDate
  batchCreateDomainActivity(newPapers)

注：institution 类型跳过 ORCID 步骤，直接用 OpenAlex /institutions/{id}/works
```

### 4.3 OpenAlex 扩展

**位置**：`src/core/tool/builtin/handlers/academic-search/sources.ts`

新增函数：

```typescript
// 新增：按 author ID 获取增量 works
export async function searchOpenAlexWorksByAuthor(args: {
  authorId: string;
  since?: Date;
  maxResults?: number;
}): Promise<any>

// 新增：按 institution ID 获取增量 works
export async function searchOpenAlexWorksByInstitution(args: {
  institutionId: string;
  since?: Date;
  maxResults?: number;
}): Promise<any>

// 新增：按 DOI 获取单篇论文详情（补全元数据）
export async function searchOpenAlexByDoi(args: {
  doi: string;
}): Promise<any>
```

`searchOpenAlex` 已有 `author` 参数，但传的是名称字符串（`authorships.author.display_name`），模糊匹配。新增的函数用 OpenAlex ID（author ID `A5023888390` 或 institution ID `I40233095`）精确查询，支持日期过滤。

### 4.4 模块边界

```
src/core/entityTracking/
├── ORCIDClient.ts        ← ORCID API 调用，解析 works（支持 Member API token）
├── OpenAlexAuthorClient.ts ← OpenAlex author/institution 查询
│                              (/authors/{id}/works, /institutions/{id}/works)
├── EntityTracker.ts      ← 编排层：读实体 → 调 Client → 补全 → 写 Activity
└── index.ts              ← 导出 singleton
```

**与现有模块的关系**：
- `EntityTracker` 依赖 `DomainEntityStore`（读/写实体）、`DomainActivity` 相关逻辑
- `ORCIDClient` / `OpenAlexAuthorClient` 无外部依赖，纯 HTTP + 解析
- 不引入新表、不引入新 Store、不引入新 Cron

---

## 5. UI 变更

### 5.1 实体卡片 — 新增「检查更新」按钮

**位置**：Domain Lens 实体列表（`LensAggregatesBar` 或实体卡片组件）

```
[Researcher 张三]
  ORCID: 0000-0001-2345-6789
  h-index: 42
  上次检查: 2024-06-01
  
  [🔄 检查更新]   ← 新增按钮
```

**交互**：
- 点击 → 按钮显示 spinner → `EntityTracker.check(entityId)`
- 完成后 → toast 通知：「发现 2 篇新论文」或「无新论文」
- 出错 → toast 通知错误信息（如 ORCID API 限流）

### 5.2 实体创建/编辑 — 新增追踪字段

在实体创建表单中新增可选字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| ORCID iD | text (placeholder: `0000-0001-XXXX-XXXX`) | 自动识别格式，researcher 类型可选 |
| OpenAlex Author ID | text (placeholder: `A5023888390`) | researcher / lab 类型可选 |
| OpenAlex Institution ID | text (placeholder: `I40233095`) | institution 类型可选 |
| ORCID Access Token | text (password type) | 在 preferences 中配置，用于 Member API |

**联动逻辑**：
- 用户输入 ORCID → 失焦时自动调用 ORCID API 验证 + 预填姓名/机构
- 用户输入 OpenAlex ID → 失焦时调用 OpenAlex `/authors/{id}` 或 `/institutions/{id}` 验证 + 预填元数据
- researcher/lab：优先 ORCID 追踪，OpenAlex ID 用于元数据补全
- institution：只用 OpenAlex institution ID

### 5.3 新增 Activity 展示

在 Domain Activity 时间线中，`activity_type = 'new_publication'` 的条目显示为：

```
📄 张三 新增论文
   Attention Is All You Need Revisited
   Nature Machine Intelligence · 2024
   [查看] [导入 Zotero]
```

**「导入 Zotero」按钮**：点击后调用 `import-article` 工具，用论文 DOI 导入。

---

## 6. 错误处理与可见反馈

| 错误场景 | 处理 |
|---------|------|
| ORCID API 限流/不可用 | 回退到 OpenAlex（如有 ID）；如无，返回错误信息 |
| ORCID Member API token 无效 | 回退到公开层；如公开层也失败，提示用户检查 token |
| OpenAlex API 限流 | 返回部分结果 + 提示「部分结果，请稍后重试」 |
| DOI 不存在（ORCID work 无 DOI） | 跳过该 work，记录日志 |
| 实体无 ORCID 也无 OpenAlex ID | 提示用户「请先填写 ORCID iD 或 OpenAlex Author/Institution ID」 |
| 网络超时 | 10s 超时，返回错误 |
| 解析失败 | 不影响其他 work，跳过解析失败的单条 |

**原则**：单条 work 失败不阻断整个批次；错误信息通过 UI toast 可见反馈。

---

## 7. 增量机制

### 7.1 基线建立

- 首次追踪时，`lastSeenDate` 设为 `null`，返回所有 works（首次全量）
- 后续追踪使用 `lastSeenDate` 过滤

### 7.2 增量查询

```
ORCID:        GET /{orcid}/works → 本地过滤 publication-date > lastSeenDate
OpenAlex auth: GET /works?filter=author_id:{id},from_publication_date:{date}
OpenAlex inst: GET /works?filter=author_institutions.id:{id},from_publication_date:{date}
```

### 7.3 状态更新

每次成功检查后：

```typescript
// 更新 metadata.tracking
metadata.tracking.lastCheckedAt = Date.now()
metadata.tracking.lastSeenDate = max(papers.map(p => p.publication_date))
metadata.tracking.status = 'active'
metadata.tracking.error = null
```

---

## 8. 复用关系

| 现有模块 | 复用方式 |
|---------|---------|
| `DomainEntityStore` | 读取/更新实体 metadata + last_active_at |
| `DomainActivity` 相关方法 | 创建追踪产生的 activity |
| `searchOpenAlex` (sources.ts) | 扩展现有 OpenAlex 搜索，新增 author ID 精确查询 |
| `MetadataExtractor` | 创建 Zotero item 时复用（「导入 Zotero」按钮） |
| `AcademicQueryAdapter` | 不直接复用（追踪是结构化查询，不是关键词搜索） |
| `DomainManager` | 不涉及（追踪不改变 domain 状态） |
| `DiscoveryCronManager` | 不使用（无 cron） |

---

## 9. 实施范围

### 9.1 新文件（4 个）

| 文件 | 职责 |
|------|------|
| `src/core/entityTracking/ORCIDClient.ts` | ORCID API 调用 + work 解析 |
| `src/core/entityTracking/OpenAlexAuthorClient.ts` | OpenAlex author/institution 查询 |
| `src/core/entityTracking/EntityTracker.ts` | 追踪编排：读实体 → 调 Client → 写 Activity |
| `src/core/entityTracking/index.ts` | 导出 singleton |

### 9.2 修改文件（6 个）

| 文件 | 变更 |
|------|------|
| `src/core/tool/builtin/handlers/academic-search/sources.ts` | 新增 `searchOpenAlexByAuthor` / `searchOpenAlexByDoi` / `searchOpenAlexWorksByInstitution` |
| `src/modules/prefs/prefApiKeys.ts` | 新增 `apis.orcid.accessToken` 偏好 |
| `src/react/components/Brain/lens/` (实体卡片组件) | 添加「检查更新」按钮 + 追踪状态显示 |
| `src/react/components/Brain/lens/` (实体创建/编辑表单) | 添加 ORCID / OpenAlex ID 输入字段 |
| `src/ui/brain/BrainWindowBridge.ts` | 注册 `entityTracker.check` handler |
| `src/core/hooks.ts` | 初始化 `entityTracker` 模块 |

### 9.3 不涉及

- 无新数据库表
- 无新 Store
- 无新 Cron job
- 无新窗口

---

## 10. 测试策略

| 测试点 | 方法 |
|--------|------|
| ORCIDClient 公开层解析 | Mock HTTP 响应，验证 work 解析正确性 |
| ORCIDClient Member API token | 验证 token 注入 Authorization header |
| OpenAlexAuthorClient author 日期过滤 | 传入 since 参数，验证 filter 参数正确拼接 |
| OpenAlexAuthorClient institution 查询 | 传入 institutionId，验证 `/institutions/{id}/works` 调用 |
| EntityTracker 增量逻辑 | Mock 两个 Client，验证只返回 lastSeenDate 之后的 papers |
| EntityTracker 错误降级 | ORCID 失败时回退 OpenAlex |
| EntityTracker institution 类型 | 验证只调用 OpenAlex institution endpoint |
| DomainActivity 创建 | 验证新 papers 正确生成 activity 记录 |
| metadata 更新 | 验证 tracking 字段正确写入 |
| UI 按钮状态 | 加载中 spinner、成功 toast、错误 toast |

---

## 11. 开放问题

| 问题 | 决定 |
|------|------|
| ORCID API token | ✅ 支持 Member API token（`apis.orcid.accessToken` 偏好），无 token 用公开层 |
| Institution 追踪 | ✅ 支持。通过 OpenAlex `/institutions/{id}/works` 查询，与 researcher 使用相同的增量机制 |
| Lab 追踪 | Lab 无标准化 ID。P1 方案：创建 lab 实体时关联 PI 的 ORCID，通过 PI 的产出间接追踪 lab |
| 批量追踪 | ❌ P2 不做（用户确认） |

### 11.1 Institution 追踪

机构追踪与 researcher 追踪共享同一基础设施，差异仅在数据源端点：

```
institution 实体
  ├── metadata.tracking.source = 'openalex_institution'
  ├── metadata.tracking.identifier = 'I40233095' (OpenAlex institution ID)
  └── 检查更新 → OpenAlex /institutions/{id}/works?filter=from_publication_date:{date}
```

机构实体不填 ORCID（机构无 ORCID），只能用 OpenAlex institution ID。创建时支持通过名称搜索自动匹配 institution ID。
