# Academic Brain 实施计划

> 基于 `docs/design-academic-brain.md` 设计文档和现有代码库模式分析
> 日期: 2026-05-25
> 状态: ✅ 已完成 — 核心模块均已实现（AcademicBrainStore, RelationBuilder, BrainTriggers, handlers/brain.ts, BrainWindowBridge）

---

## 一、代码库关键模式总结

在开始实施前，先总结从现有代码中提取的关键模式，作为后续每一步的参照。

### 1.1 Schema/Migration 模式（参照 `MemoryStore.ts`）

- 类模式：单例 class，私有 `initialized` 标志，`SCHEMA_VERSION` 静态常量
- 建表：`Zotero.DB.executeTransaction(async () => { ... })` 包裹所有 DDL
- 新表：`CREATE TABLE IF NOT EXISTS ...`
- 迁移：`PRAGMA table_info(tableName)` 检查列是否存在，再 `ALTER TABLE ADD COLUMN`
- 版本追踪：`Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true)` 存储在 Zotero preferences 中
- 导出：`export default new StoreClass()` 单例

### 1.2 Skill 注册模式（参照 `definitions/memory.ts` + `handlers/memory.ts`）

**定义文件**（`src/core/skill/builtin/definitions/brain.ts`）：
- 导出 `const definitions: SkillConfig[]`，包含所有工具的 `id`, `name`, `description`, `category`, `parameters`, `handler`
- `handler` 字段是字符串名，映射到 handlers 对象的方法名
- `isPreset: true`, `createdAt/updatedAt: Date.now()`

**聚合文件**（`src/core/skill/builtin/definitions.ts`）：
- `import brainDefs from "./definitions/brain"`，然后 `...brainDefs`

**Handler 文件**（`src/core/skill/builtin/handlers/brain.ts`）：
- 导出 `const handlers = { async handlerName(args) { ... } }`
- 使用 `await import(...)` 动态导入依赖模块（避免循环依赖）
- 所有方法返回 Promise，包含 `success` 字段

**注册文件**（`src/core/skill/builtin/registry.ts`）：
- `import brainHandlers from "./handlers/brain"` 然后 `...brainHandlers`

### 1.3 权限分类（参照 `SkillManager.ts` 第 324-417 行）

- `WRITE_SKILL_IDS`：写入类工具集合，需审批
- `TOOLBAR_SKILL_IDS`：工具栏可见工具集合
- 新增 brain 工具时需同时更新这两个集合

### 1.4 Preferences 模式

**类型声明**（`typings/prefs.d.ts`）：
- 在 `PluginPrefsMap` 接口中添加 `"brain.*"` 键值对

**工具函数**（`src/utils/prefs.ts`）：
- `getPref(key)` / `setPref(key, value)` — 带类型检查
- `getPrefDynamic(key)` / `setPrefDynamic(key, value)` — 无类型检查

**XUL 面板**（`addon/content/preferences.xhtml`）：
- 每个 Category 用 `<html:div class="pref-category">` 包裹
- checkbox 用 `preference="brain.xxx"` 属性自动绑定
- 输入框同理，用 `preference` 属性

### 1.5 菜单注册模式（参照 `menuManager.ts` 第 124-173 行）

- `registerToolsMenu(win)` 在 Tools 菜单下添加子菜单
- `ToolsMenuItemDef` 接口：`{ id, l10n, action, type? }`
- 菜单项通过 `oncommand` 调用 `Zotero.${config.addonInstance}.hooks.onShortcuts("${action}")`

### 1.6 Bridge API 模式（参照 `ChatWindowBridge.ts` 第 328-774 行）

- `handleRequest` 方法中的 `switch(method)` 路由请求
- 格式：`case 'brain.getStats': result = await api.brain.getStats(); break;`
- 新增 API 需要在 `LeaderoAPI.ts` 的 `buildLeaderoAPI()` 中注册

### 1.7 窗口管理模式（参照 `ProfileWindow.ts` + `window.ts` 第 18-36 行）

- HTML 入口文件放在 `addon/content/brain/brainWindow.html`
- 通过 `mainWindow.open("chrome://leadero/content/brain/brainWindow.html", ...)` 打开
- `window.ts` 中注册 `openBrain` shortcut，在 load 事件中动态 import 并初始化
- ProfileWindow 使用原生 DOM 操作（非 React），Brain Dashboard 需要嵌入 React iframe

### 1.8 React 组件模式（参照 `Header.tsx` + `index.tsx`）

- 函数组件 + `React.FC<Props>` 接口
- 使用 `useAtomValue` / `useSetAtom` 管理状态（Jotai）
- CSS 通过 `import` webpack asset/source 注入为 `<style>` 标签
- iframe 模式通过 `PostMessageBridge` 通信

### 1.9 Locale 模式

- FTL 文件：`addon/locale/{en-US,zh-CN,zh-TW}/preferences.ftl` 和 `addon.ftl`
- React iframe 中通过 `ChatWindowBridge.ts` 的 `locale.getAll` case（第 486-758 行）预加载所有 key
- 新增 locale key 必须加入该数组的 `localeKeys` 列表

---

## 二、实施步骤（按依赖顺序）

### Phase 0: 基础设施（Schema + Types + Preferences）

---

#### Step 0.1: 类型定义
**复杂度: S** | **预估: 0.5h**

**新建文件**: `src/types/brain.ts`

定义以下类型：
- `BrainKnowledge` — 知识条目（id, concept, description, level, domain, confidence, keywords, metadata, createdAt, updatedAt）
- `BrainRelation` — 关系（id, sourceId, targetId, relationType, strength, description, createdAt）
- `BrainProcessingLog` — 处理日志
- `BrainStats` — 统计数据
- `BrainSearchResult` — 搜索结果
- `BrainNetworkNode` / `BrainNetworkEdge` — 图谱数据
- `BrainExclusionEntry` — 排除条目
- `BrainExtractResult` — 提取结果
- `BrainGap` — 知识空白

参照 `src/types/memory.ts` 和 `src/types/skill.ts` 的风格。

---

#### Step 0.2: Preference 键声明
**复杂度: S** | **预估: 0.3h**

**修改文件**: `typings/prefs.d.ts`

在 `PluginPrefsMap` 接口末尾（约第 184 行之后）添加：
```
"brain.enabled": boolean;
"brain.manualOnly": boolean;
"brain.source.papers": boolean;
"brain.source.annotations": boolean;
"brain.source.notes": boolean;
"brain.source.conversations": boolean;
"brain.abstractionLevel": string;
"brain.batchLimit": number;
"brain.confidenceThreshold": number;
"brain.excludedCollections": string;
"brain.excludedTags": string;
"brain.autoCleanup": boolean;
"brain.cleanupInterval": number;
"brain.tokenWarningAccepted": boolean;
"brain.schemaVersion": number;
```

---

#### Step 0.3: 数据库 Schema（AcademicBrainStore）
**复杂度: L** | **预估: 2h**

**新建文件**: `src/core/brain/schema.ts`

**参照模式**: `src/core/memory/MemoryStore.ts` 第 1-76 行

- 单例 class `BrainSchema`
- `SCHEMA_VERSION = 1`
- `PREF_KEY = "brain.schemaVersion"`
- `initialize()` 方法中：
  1. 检查 `currentVersion` from `Zotero.Prefs.get(PREF_KEY, true)`
  2. 在 `Zotero.DB.executeTransaction` 中创建三张表 + 六个索引
  3. SQL 参照设计文档第七节，表名用 `leadero_` 前缀
  4. 为未来迁移预留 `if (currentVersion < N)` 结构

---

#### Step 0.4: AcademicBrainStore CRUD
**复杂度: XL** | **预估: 4h**

**新建文件**: `src/core/brain/AcademicBrainStore.ts`

**参照模式**: `src/core/memory/MemoryStore.ts` 第 78-284 行

单例 class，方法包括：

| 方法 | 说明 |
|---|---|
| `initialize()` | 调用 BrainSchema.initialize() |
| `addKnowledge(entry)` | INSERT OR REPLACE |
| `getKnowledge(id)` | SELECT by id |
| `updateKnowledge(id, updates)` | UPDATE |
| `deleteKnowledge(ids)` | DELETE (接受数组，分批执行避免 SQLITE_MAX_VARIABLE_NUMBER 999 限制) |
| `searchKnowledge(query, filters, page, pageSize)` | 动态构建 WHERE + 分页 |
| `getStats()` | COUNT + GROUP BY 统计 |
| `addRelation(entry)` | INSERT 关系 |
| `getRelationsForConcept(id)` | SELECT 关系 |
| `deleteRelationsForConcept(id)` | DELETE CASCADE |
| `getNetworkGraph(seedIds, depth, maxNodes)` | 递归扩展查询 |
| `logProcessing(itemId, sourceType, data)` | INSERT processing_log |
| `isProcessed(itemId, sourceType)` | 检查是否已处理 |
| `getProcessedCount()` | 统计已处理论文数 |
| `cleanup(olderThanDays)` | 清理孤立知识 |
| `exportKnowledge(ids, format)` | 导出为 JSON/CSV |
| `clearAll()` | 清空所有表 |

**关键注意事项**：
- DELETE 批量操作必须分批（每批 <999 个参数），参照 MEMORY.md "SQLite 变量限制"
- `UNIQUE(concept, domain)` 约束意味着同一概念在不同域中可独立存在
- `searchKnowledge` 需要支持：keyword 模糊匹配（LIKE）、level 过滤、domain 过滤、confidence 阈值、分页
- 导出 `export default new AcademicBrainStore()`

---

### Phase 1: 核心逻辑（概念提取 + 工具定义 + Handler）

---

#### Step 1.1: ConceptExtractor（AI 驱动的五级抽象提取）
**复杂度: XL** | **预估: 5h**

**新建文件**: `src/core/brain/ConceptExtractor.ts`

**参照模式**: `src/core/memory/ProfileManager.ts`（AI 驱动的提取 + 结构化输出）

核心方法：
```
async extractFromPaper(itemId: number): Promise<ExtractResult>
async extractFromAnnotation(itemId: number, annotationId: number): Promise<ExtractResult>
async extractFromNote(noteId: number): Promise<ExtractResult>
async extractFromCollection(collectionId: number, maxItems: number): Promise<BatchExtractResult>
async extractFromConversation(context: string, focus?: string): Promise<ExtractResult>
```

关键实现细节：
- 获取 AI provider：参照 `SkillManager.ts` 第 634-643 行，使用 `AIProviderRegistry` + `ConfigManager.getModelForFeature("brain")` 或 `"chat"`
- 构建 prompt：包含五级抽象标准、判断维度、排除规则
- 期望 JSON 输出：`{ concepts: [...], relations: [...] }`
- 每个概念包含：`{ concept, description, level, domain, confidence, keywords }`
- 质量过滤：丢弃 L1、confidence < threshold 的条目
- 知识融合：调用 AcademicBrainStore 检查已有概念，更新 occurrence_count 或合并

**新建 feature 映射**：需要在 `registry.ts` 的 `SKILL_FEATURE_MAP` 中添加 brain 工具的 feature 映射（建议映射到 `"chat"` 复用聊天模型）

---

#### Step 1.2: RelationBuilder（关系推理）
**复杂度: M** | **预估: 2h**

**新建文件**: `src/core/brain/RelationBuilder.ts`

核心方法：
```
async inferRelations(concepts: KnowledgeEntry[]): Promise<Relation[]>
async expandNetwork(seedConceptIds: number[], depth: number, maxNodes: number): Promise<NetworkGraph>
```

- 关系类型：`related_to`, `extends`, `contradicts`, `enables`, `uses`, `part_of`
- 可用 AI 推理或基于共现/关键词重叠的规则推理
- AI 推理路径：构建 prompt，传入概念对，返回关系类型和强度

---

#### Step 1.3: Skill 定义文件
**复杂度: L** | **预估: 2h**

**新建文件**: `src/core/skill/builtin/definitions/brain.ts`

**参照模式**: `src/core/skill/builtin/definitions/memory.ts`

定义 8 个工具，每个工具的 `handler` 字段对应 handlers 中的方法名：

| id | handler 方法名 |
|---|---|
| `brain-extract-concepts` | `brainExtractConcepts` |
| `brain-search-concepts` | `brainSearchConcepts` |
| `brain-get-network` | `brainGetNetwork` |
| `brain-extract-from-conversation` | `brainExtractFromConversation` |
| `brain-explain-concept` | `brainExplainConcept` |
| `brain-forget-concept` | `brainForgetConcept` |
| `brain-find-gaps` | `brainFindGaps` |
| `brain-generate-digest` | `brainGenerateDigest` |

每个定义的 parameters 参照设计文档第六节的参数定义，包含 `name`, `type`, `description`, `required`, `enum`(如适用)。

---

#### Step 1.4: Skill Handler 文件
**复杂度: XL** | **预估: 4h**

**新建文件**: `src/core/skill/builtin/handlers/brain.ts`

**参照模式**: `src/core/skill/builtin/handlers/memory.ts`（尤其是 `recordKnowledge` 和 `queryKnowledge`）

每个 handler 方法的实现：
- 动态 `await import(...)` AcademicBrainStore / ConceptExtractor / RelationBuilder
- 参数验证
- 检查 `brain.enabled` preference（通过 `getPrefDynamic("brain.enabled")`）
- 返回结构化结果

具体要点：
- `brainExtractConcepts`：从 Zotero item 获取文本内容（参照 `src/core/skill/builtin/handlers/items.ts` 中获取 item 的模式），调用 ConceptExtractor
- `brainSearchConcepts`：调用 AcademicBrainStore.searchKnowledge
- `brainGetNetwork`：调用 RelationBuilder.expandNetwork
- `brainExtractFromConversation`：**每次需审批**（隐私敏感），调用 ConceptExtractor.extractFromConversation
- `brainExplainConcept`：搜索相关概念 + 调用 AI 生成解释
- `brainForgetConcept`：**每次需审批**（破坏性操作），调用 AcademicBrainStore.deleteKnowledge
- `brainFindGaps`：分析领域覆盖度，返回缺口列表
- `brainGenerateDigest`：调用 AI 生成摘要/报告

---

#### Step 1.5: 注册到聚合文件
**复杂度: S** | **预估: 0.5h**

**修改文件 1**: `src/core/skill/builtin/definitions.ts`
- 添加 `import brainDefs from "./definitions/brain"`（参照第 23 行其他 import 模式）
- 在 `builtinToolDefinitions` 数组末尾添加 `...brainDefs`

**修改文件 2**: `src/core/skill/builtin/registry.ts`
- 添加 `import brainHandlers from "./handlers/brain"`（参照第 31 行其他 import 模式）
- 在 `executeSkill` 对象中添加 `...brainHandlers`（参照第 116 行模式）

**修改文件 3**: `src/core/skill/SkillManager.ts`
- 在 `WRITE_SKILL_IDS`（第 324 行）添加：
  ```
  "brain-extract-concepts", "brain-extract-from-conversation",
  "brain-forget-concept", "brain-generate-digest",
  ```
- 在 `TOOLBAR_SKILL_IDS`（第 382 行）添加：
  ```
  "brain-extract-concepts", "brain-search-concepts",
  "brain-explain-concept", "brain-find-gaps",
  "brain-generate-digest",
  ```

---

### Phase 2: 设置面板

---

#### Step 2.1: XUL Settings 面板
**复杂度: L** | **预估: 3h**

**修改文件**: `addon/content/preferences.xhtml`

在 "聊天与交互" category（第 538 行 `</html:div>` 之后）和 "搜索与集成" category（第 541 行）之间，插入新的 "学术脑" category。

**参照模式**: 第 841-896 行 "文本处理" category 的结构

```xml
<!-- ========== Category: 学术脑 ========== -->
<html:div class="pref-category">
  <html:div class="pref-category-header cat-brain"
       data-action="toggle-category" data-category="brain">
    <html:h2 class="pref-category-title" data-l10n-id="pref-category-brain">学术脑</html:h2>
    <html:span class="pref-category-subtitle" data-l10n-id="pref-category-brain-desc">从你的文献库中构建个人学术知识图谱</html:span>
    <html:span class="pref-category-chevron">&#9660;</html:span>
  </html:div>
  <html:div class="pref-category-content" data-category-content="brain">
    <!-- Token 成本警告 -->
    <!-- 启用/手动模式 -->
    <!-- 知识来源 checkboxes -->
    <!-- 提取策略 -->
    <!-- 排除规则 -->
    <!-- 数据管理 -->
  </html:div>
</html:div>
```

需要包含的元素（参照设计文档第四节）：
1. **Token 成本警告区** — `<html:div class="pref-warning-box">` 包含说明文字和确认按钮
2. **启用/手动模式** — 两个 `checkbox`，`preference="brain.enabled"` / `preference="brain.manualOnly"`
3. **知识来源** — 四个 checkbox（papers/annotations/notes/conversations）
4. **提取策略** — `menulist` (abstractionLevel) + 两个 `html:input type="number"` (batchLimit, confidenceThreshold)
5. **排除规则** — 两个 `html:input type="text"` (excludedCollections, excludedTags)
6. **数据管理** — 知识库统计（动态） + checkbox (autoCleanup) + number (cleanupInterval) + 三个操作按钮（导出/清空/重建）

---

#### Step 2.2: CSS 分类样式
**复杂度: S** | **预估: 0.5h**

**修改文件**: `addon/content/css/preferences.css`

添加 `.cat-brain` 样式，参照现有 `.cat-ai`, `.cat-chat`, `.cat-search` 等的样式模式。设计文档要求使用紫色系图标色。

---

#### Step 2.3: Preference 事件处理器
**复杂度: M** | **预估: 1.5h**

**修改文件**: `src/modules/prefs/prefEvents.ts`（或查找 preference 面板的事件处理入口）

需要添加：
- `brain.tokenWarning` — 处理 "我已了解" 按钮点击 → 设置 `brain.tokenWarningAccepted = true`
- `brain.exportKnowledge` — 调用 AcademicBrainStore.exportKnowledge
- `brain.clearKnowledge` — 确认后清空所有知识表
- `brain.rebuildIndex` — 重建向量索引
- `brain.getStats` — 获取统计数据更新面板显示

---

#### Step 2.4: Locale 字符串
**复杂度: M** | **预估: 1.5h**

**修改文件（每个都要改）**:
- `addon/locale/en-US/preferences.ftl`
- `addon/locale/zh-CN/preferences.ftl`
- `addon/locale/zh-TW/preferences.ftl`

需要添加的 key（参照现有 preference.ftl 中的格式）：
```
pref-category-brain = 学术脑
pref-category-brain-desc = 从你的文献库中构建个人学术知识图谱
pref-brain-section-title = 学术脑设置
pref-brain-token-warning-title = Token 成本警告
pref-brain-token-warning-desc = 学术脑功能需要大量 AI Token...
pref-brain-enabled = 启用学术脑功能
pref-brain-manual-only = 手动模式（不自动触发）
pref-brain-source-title = 知识来源
pref-brain-source-papers = 论文元数据与全文
pref-brain-source-annotations = 标注与高亮
pref-brain-source-notes = 笔记
pref-brain-source-conversations = 对话内容
pref-brain-strategy-title = 提取策略
pref-brain-abstraction-level = 抽象层级
pref-brain-batch-limit = 批量上限
pref-brain-confidence-threshold = 置信度阈值
pref-brain-exclusion-title = 排除规则
pref-brain-excluded-collections = 排除集合
pref-brain-excluded-tags = 排除标签
pref-brain-data-management-title = 数据管理
pref-brain-knowledge-stats = 知识库
pref-brain-auto-cleanup = 自动清理孤立知识
pref-brain-cleanup-interval = 清理间隔（天）
pref-brain-export = 导出知识库
pref-brain-clear = 清空知识库
pref-brain-rebuild = 重建索引
pref-brain-token-accept = 我已了解，启用学术脑
...（以及 8 个工具的名称和描述）
```

---

### Phase 3: Bridge API + 菜单注册

---

#### Step 3.1: LeaderoAPI 扩展
**复杂度: M** | **预估: 1.5h**

**修改文件**: `src/bridge/LeaderoAPI.ts`

**参照模式**: 第 288-294 行 `prefs` 对象的结构

在 `buildLeaderoAPI()` 返回的对象中添加 `brain` 命名空间：
```typescript
brain: {
  getStats: () => AcademicBrainStore.getStats(),
  searchKnowledge: (query, filters, page, pageSize) =>
    AcademicBrainStore.searchKnowledge(query, filters, page, pageSize),
  getConcept: (id) => AcademicBrainStore.getKnowledge(id),
  deleteKnowledge: (ids) => AcademicBrainStore.deleteKnowledge(ids),
  excludeConcept: (conceptId, excludeSimilar, threshold) => ...,
  getNetwork: (seedConcepts, depth, maxNodes) =>
    RelationBuilder.expandNetwork(seedConcepts, depth, maxNodes),
  exportKnowledge: (ids, format) => AcademicBrainStore.exportKnowledge(ids, format),
},
```

---

#### Step 3.2: ChatWindowBridge 路由
**复杂度: M** | **预估: 1h**

**修改文件**: `src/ui/chat/ChatWindowBridge.ts`

在 `handleRequest` 方法的 switch 语句中（约第 330 行之后），添加 `brain.*` case 分支：

**参照模式**: 第 440-458 行 `context.*` 和 `image.*` 的格式

```typescript
// brain.*
case 'brain.getStats':
  result = await api.brain.getStats();
  break;
case 'brain.searchKnowledge':
  result = await api.brain.searchKnowledge(payload?.query, payload?.filters, payload?.page, payload?.pageSize);
  break;
case 'brain.getConcept':
  result = await api.brain.getConcept(payload?.id);
  break;
case 'brain.deleteKnowledge':
  await api.brain.deleteKnowledge(payload?.ids);
  result = { success: true };
  break;
case 'brain.excludeConcept':
  result = await api.brain.excludeConcept(payload?.conceptId, payload?.excludeSimilar, payload?.threshold);
  break;
case 'brain.getNetwork':
  result = await api.brain.getNetwork(payload?.seedConcepts, payload?.depth, payload?.maxNodes);
  break;
case 'brain.exportKnowledge':
  result = await api.brain.exportKnowledge(payload?.ids, payload?.format);
  break;
```

---

#### Step 3.3: Locale keys 预加载（iframe）
**复杂度: S** | **预估: 0.5h**

**修改文件**: `src/ui/chat/ChatWindowBridge.ts`

在 `locale.getAll` case 的 `localeKeys` 数组中（第 488 行开始），添加 brain 相关的 locale key：

```
// === Brain Dashboard ===
'brain-dashboard-title', 'brain-overview-title', 'brain-concept-browser-title',
'brain-network-title', 'brain-management-title',
'brain-stats-knowledge', 'brain-stats-relations', 'brain-stats-papers', 'brain-stats-new-this-week',
'brain-search-placeholder', 'brain-no-results', 'brain-exclude-confirm',
'brain-export-image', 'brain-export-mermaid', 'brain-explore-in-chat',
'brain-filter-domain', 'brain-filter-level', 'brain-filter-source',
'brain-sort-by', 'brain-view-list', 'brain-view-cards',
'brain-select-all', 'brain-delete-selected', 'brain-exclude-similar',
'brain-prev-page', 'brain-next-page', 'brain-page-info',
...（以及工具 label key）
'tool-label-brain-extract', 'tool-label-brain-search', 'tool-label-brain-network',
'tool-label-brain-conversation', 'tool-label-brain-explain', 'tool-label-brain-forget',
'tool-label-brain-gaps', 'tool-label-brain-digest',
```

**关键**：MEMORY.md 明确指出"新增 locale key 必须在 ChatWindowBridge.ts 的 locale.getAll 数组中列出"，否则 iframe 中 getString() 返回原始 key。

---

#### Step 3.4: Tools 菜单注册
**复杂度: S** | **预估: 0.5h**

**修改文件**: `src/modules/menuManager.ts`

在 `registerToolsMenu` 函数的 `items` 数组中（第 143 行），添加学术脑菜单项：

**参照模式**: 第 146 行 `{ id: "user-profile", l10n: "tools-open-profile", action: "openProfile" }`

```typescript
{ id: "brain-dashboard", l10n: "tools-open-brain", action: "openBrain" },
```

同时在 `addon.ftl` 三个语言版本中添加对应的 locale key。

---

#### Step 3.5: Shortcut 注册
**复杂度: S** | **预估: 0.5h**

**修改文件**: `src/shortcuts/window.ts`

**参照模式**: 第 18-36 行 `openProfile` shortcut

添加 `openBrain` shortcut：
```typescript
openBrain: async (_ctx: ShortcutContext) => {
  const wm = Components.classes["@mozilla.org/appshell/window-mediator;1"]
    .getService(Components.interfaces.nsIWindowMediator);
  const mainWindow = wm.getMostRecentWindow("navigator:browser");
  if (mainWindow) {
    const brainWin = mainWindow.open(
      "chrome://leadero/content/brain/brainWindow.html",
      "leadero-brain-window",
      "chrome=yes,centerscreen,resizable,width=1100,height=750",
    );
    if (brainWin) {
      brainWin.addEventListener("load", async () => {
        const { BrainWindowManager } = await import("../ui/brain/BrainWindowManager");
        const bwm = new BrainWindowManager(brainWin);
        await bwm.initialize();
      }, { once: true });
    }
  }
},
```

需要确认 `hooks.ts` 中的 `onShortcuts` 路由是否已自动支持新 action（通过 dynamic import）。如果需要显式注册，则还需修改 `hooks.ts`。

---

### Phase 4: Brain Dashboard UI（独立窗口 + React 组件）

---

#### Step 4.1: HTML 入口文件
**复杂度: S** | **预估: 0.5h**

**新建文件**: `addon/content/brain/brainWindow.html`

**参照模式**: `addon/content/profile/profileWindow.html`

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>学术脑 - Leadero</title>
  <link rel="stylesheet" href="chrome://leadero/content/brain/brainWindow.css">
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
    #leadero-brain-container { width: 100%; height: 100%; }
    .loading-message { /* ... */ }
  </style>
</head>
<body>
  <div id="leadero-brain-container">
    <div class="loading-message">Loading...</div>
  </div>
</body>
</html>
```

---

#### Step 4.2: 窗口管理器
**复杂度: L** | **预估: 2h**

**新建文件**: `src/ui/brain/BrainWindowManager.ts`

**参照模式**: `src/ui/profile/ProfileWindow.ts`

这里有两个架构选择：

**方案 A — 纯 DOM（如 ProfileWindow）**：简单但无法复用 React 组件库
**方案 B — 嵌入 React iframe**：复杂但可复用 React + Jotai

**推荐方案 B**（嵌入 React iframe），理由：设计文档要求 "左侧导航 + 右侧内容区" 的复杂交互，React + Jotai 状态管理更合适。

实现：
1. `BrainWindowManager.initialize()` 创建 iframe
2. iframe src 指向 brainWindow.html 中嵌入的 React 入口
3. 通过 `postMessage` 通信（类似 `ChatWindowBridge` 的 iframe 模式）
4. 或者更简单：直接在 XUL 窗口中用 `html:iframe` 加载 React bundle

**关键架构决策**：需要决定是否复用 `PostMessageBridge` 通信层，还是创建独立的 `BrainPostMessageBridge`。建议创建独立的，因为 Brain 窗口通信需求不同于 Chat 窗口。

---

#### Step 4.3: React 入口 + CSS
**复杂度: M** | **预估: 1.5h**

**新建文件**:
- `src/react/brain/index.tsx` — React 入口
- `addon/content/chat/react/leadero-brain.css` — 样式

React 入口参照 `src/react/index.tsx` 的 iframe auto-mount 模式（第 121-161 行）。

---

#### Step 4.4: BrainDashboard 主面板
**复杂度: L** | **预估: 3h**

**新建文件**: `src/react/components/Brain/BrainDashboard.tsx`

组件结构：
- 左侧导航栏（概览/概念/关系/摘要/管理 五个 tab）
- 右侧内容区（根据 activeTab 切换子组件）
- 顶部搜索框 + 设置按钮 + 关闭按钮

**参照模式**: `src/react/components/Sidebar/Sidebar.tsx`（tab 切换 + 内容区域）

---

#### Step 4.5: 概览视图
**复杂度: M** | **预估: 2h**

**新建文件**: `src/react/components/Brain/BrainOverview.tsx`

- 四个统计卡片（知识条目/概念关系/覆盖论文/本周新增）
- 提取进度条
- 最近活动列表
- "继续提取" 按钮

---

#### Step 4.6: 概念浏览器
**复杂度: L** | **预估: 3h**

**新建文件**: `src/react/components/Brain/BrainConceptBrowser.tsx`

- 搜索框 + 筛选器（domain/level/source dropdown）
- 概念卡片列表（每张卡片显示 concept、description、level badge、来源、关系标签、置信度）
- 分页
- "不关注" 按钮（点击弹出 BrainExclusionDialog）

---

#### Step 4.7: 知识图谱视图
**复杂度: XL** | **预估: 5h**

**新建文件**: `src/react/components/Brain/BrainNetworkGraph.tsx`

这是整个 UI 中最复杂的组件。需要选择可视化库：
- **推荐 D3.js force layout**：轻量、灵活，项目已有 D3 依赖（Mermaid 通过 D3 渲染）
- 备选：vis.js、react-force-graph

实现：
- 力导向图布局
- 节点大小 = 连接数
- 节点颜色 = 层级（L2蓝/L3绿/L4金/L5红）
- 边样式 = 关系类型
- 种子概念选择 + 深度控制
- 导出为图片/Mermaid

---

#### Step 4.8: 内容管理视图
**复杂度: L** | **预估: 3h**

**新建文件**: `src/react/components/Brain/BrainContentManager.tsx`

- 筛选面板（domain/level/source/confidence slider）
- 复选框列表 + 批量操作（删除/排除/导出）
- 列表/卡片视图切换
- 分页

---

#### Step 4.9: 排除确认弹窗
**复杂度: S** | **预估: 1h**

**新建文件**: `src/react/components/Brain/BrainExclusionDialog.tsx`

参照设计文档第五节 "不关注确认弹窗" 设计。使用 Jotai atom 控制显示/隐藏。

---

### Phase 5: 触发器集成

---

#### Step 5.1: BrainTriggers 触发器
**复杂度: L** | **预估: 3h**

**新建文件**: `src/core/brain/BrainTriggers.ts`

注册 Zotero 事件监听器：

| 触发事件 | Zotero API | 监听方式 |
|---|---|---|
| 新增论文 | `itemsView` 的 `onSelect` / Notifier | `Zotero.Notifier.observe('item', 'add')` |
| 添加/编辑标注 | Notifier | `Zotero.Notifier.observe('annotation', 'add modify')` |
| 写/编辑笔记 | Notifier | `Zotero.Notifier.observe('item', 'modify')` + 检查 itemType |
| 打开集合 | `collectionsView.onSelect` | 参照 ChatWindowBridge 的 `startCollectionMonitor` |

**参照模式**: `src/ui/chat/ChatWindowBridge.ts` 第 181-250 行（selection/collection monitor）

关键逻辑：
1. 事件过滤器：去重、节流、检查 `brain.enabled` 和 `brain.manualOnly`
2. 排除规则：检查 `brain.excludedCollections` 和 `brain.excludedTags`
3. 调用 ConceptExtractor 处理
4. 节流：使用 `setTimeout` 防止短时间内大量触发（参照 ChatWindowBridge 的 progressThrottleTimer 模式）

---

#### Step 5.2: 触发器注册入口
**复杂度: S** | **预估: 0.5h**

**修改文件**: `src/hooks.ts`（或插件启动入口文件）

在插件启动时（`onStartup` 或 `onMainWindowLoad`），初始化 BrainTriggers：
```typescript
if (getPrefDynamic("brain.enabled") && !getPrefDynamic("brain.manualOnly")) {
  const { default: brainTriggers } = await import("./core/brain/BrainTriggers");
  await brainTriggers.initialize();
}
```

---

### Phase 6: 对话集成 + 消化生成器

---

#### Step 6.1: 对话中利用知识
**复杂度: M** | **预估: 2h**

**修改文件**: `src/core/agent/ContextBuilder.ts`

在构建 agent 上下文时，如果 `brain.enabled`，注入相关知识：
- 检测用户消息中的学术概念
- 调用 AcademicBrainStore.searchKnowledge 搜索相关条目
- 将搜索结果作为上下文注入系统提示

**参照模式**: MemoryPrefetcher 动态调整摘要的模式

---

#### Step 6.2: Digest 生成器
**复杂度: L** | **预估: 3h**

**新建文件**: `src/core/brain/DigestGenerator.ts`

四种 digest 类型的生成逻辑：
- `weekly` — 按时间范围汇总本周新增概念和关系
- `domain_overview` — 某领域知识覆盖度概览
- `concept_map` — 核心概念地图（Mermaid 格式）
- `reading_guide` — 基于知识空白推荐阅读

---

## 三、完整文件清单

### 新建文件（17 个）

| 文件路径 | 说明 | 复杂度 |
|---|---|---|
| `src/types/brain.ts` | 类型定义 | S |
| `src/core/brain/schema.ts` | DB schema 初始化 | L |
| `src/core/brain/AcademicBrainStore.ts` | 知识库 CRUD + 查询 | XL |
| `src/core/brain/ConceptExtractor.ts` | AI 驱动的五级抽象提取 | XL |
| `src/core/brain/RelationBuilder.ts` | 关系推理 | M |
| `src/core/brain/BrainTriggers.ts` | 触发器注册 | L |
| `src/core/brain/DigestGenerator.ts` | 摘要生成器 | L |
| `src/core/skill/builtin/definitions/brain.ts` | 8 个工具定义 | L |
| `src/core/skill/builtin/handlers/brain.ts` | 工具 handler 实现 | XL |
| `src/ui/brain/BrainWindowManager.ts` | XUL 窗口管理 | L |
| `src/react/brain/index.tsx` | React 入口 | M |
| `src/react/components/Brain/BrainDashboard.tsx` | 主面板 | L |
| `src/react/components/Brain/BrainOverview.tsx` | 概览统计 | M |
| `src/react/components/Brain/BrainConceptBrowser.tsx` | 概念浏览+搜索 | L |
| `src/react/components/Brain/BrainNetworkGraph.tsx` | 知识图谱可视化 | XL |
| `src/react/components/Brain/BrainContentManager.tsx` | 内容管理 | L |
| `src/react/components/Brain/BrainExclusionDialog.tsx` | 排除确认弹窗 | S |
| `addon/content/brain/brainWindow.html` | HTML 入口 | S |
| `addon/content/brain/brainWindow.css` | 窗口样式 | M |
| `addon/content/chat/react/leadero-brain.css` | React 组件样式 | M |

### 修改文件（15+ 个）

| 文件路径 | 修改内容 | 复杂度 |
|---|---|---|
| `typings/prefs.d.ts` | 添加 15 个 brain.* preference 键 | S |
| `src/core/skill/builtin/definitions.ts` | 添加 brainDefs import + spread | S |
| `src/core/skill/builtin/registry.ts` | 添加 brainHandlers import + spread | S |
| `src/core/skill/SkillManager.ts` | 更新 WRITE_SKILL_IDS + TOOLBAR_SKILL_IDS | S |
| `src/bridge/LeaderoAPI.ts` | 添加 brain 命名空间 | M |
| `src/ui/chat/ChatWindowBridge.ts` | 添加 brain.* 路由 + locale keys | M |
| `src/modules/menuManager.ts` | 添加 brain-dashboard 菜单项 | S |
| `src/shortcuts/window.ts` | 添加 openBrain shortcut | S |
| `src/modules/prefs/prefEvents.ts` | 添加 brain 偏好事件处理 | M |
| `addon/content/preferences.xhtml` | 添加学术脑 category | L |
| `addon/content/css/preferences.css` | 添加 cat-brain 样式 | S |
| `addon/locale/en-US/preferences.ftl` | 添加 brain 相关 locale | M |
| `addon/locale/zh-CN/preferences.ftl` | 添加 brain 相关 locale | M |
| `addon/locale/zh-TW/preferences.ftl` | 添加 brain 相关 locale | M |
| `addon/locale/en-US/addon.ftl` | 添加工具名称等 locale | M |
| `addon/locale/zh-CN/addon.ftl` | 添加工具名称等 locale | M |
| `addon/locale/zh-TW/addon.ftl` | 添加工具名称等 locale | M |
| `src/core/agent/ContextBuilder.ts` | 注入 brain 知识上下文 | M |
| `src/hooks.ts` | 启动时初始化 BrainTriggers | S |

---

## 四、风险与陷阱

### 4.1 高风险

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| **SQLite 999 变量限制** | 批量 DELETE/INSERT 失败静默返回空 | 所有批量操作分批执行（每批 500），参照 MEMORY.md |
| **Schema 迁移破坏老用户** | 升级后数据丢失 | `CREATE TABLE IF NOT EXISTS` + `PRAGMA table_info` + `ALTER TABLE ADD COLUMN` 模式 |
| **AI 提取成本失控** | 大量 Token 消耗 | 强制 Token 警告确认 + batchLimit 限制 + confidenceThreshold 过滤 |
| **循环依赖** | 模块加载失败 | handler 中使用 `await import(...)` 动态导入（参照现有 handlers/memory.ts 模式） |

### 4.2 中风险

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| **iframe locale 预加载遗漏** | 显示原始 key 而非翻译 | 每新增一个 locale key 都要加入 ChatWindowBridge.ts 的 localeKeys 数组 |
| **XUL 窗口嵌入 React iframe** | 可能遇到 XUL 安全策略限制 | 先用纯 DOM 方案做 POC 验证可行性 |
| **D3.js 知识图谱性能** | 大量节点时卡顿 | 限制 maxNodes（默认 30，最大 100），使用 canvas 渲染而非 SVG |
| **触发器风暴** | Zotero Notifier 短时间内大量触发 | 必须实现节流 + 去重，参照 ChatWindowBridge 的 progressThrottleTimer |

### 4.3 低风险

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| **preference 键冲突** | 设置不生效 | 所有键以 `brain.` 前缀，不会与现有键冲突 |
| **工具权限分类错误** | 工具无法执行或无需审批 | 仔细对照 WRITE_SKILL_IDS 和 TOOLBAR_SKILL_IDS 的定义 |
| **知识图谱可视化库选择** | 依赖冲突 | D3.js 项目可能已有（Mermaid 依赖），否则用 lightweight 库 |

---

## 五、建议实施顺序（按 Phase）

| 阶段 | 内容 | 涉及步骤 | 预估总工时 | 核心价值 |
|---|---|---|---|---|
| **P0** | Types + Schema + Store | 0.1-0.4 | ~7h | 基础设施可用 |
| **P1** | 工具定义 + Handler + 注册 | 1.1-1.5 | ~14h | AI 可调用工具 |
| **P2** | Settings 面板 + Locale | 2.1-2.4 | ~6.5h | 用户可配置 |
| **P3** | Bridge API + 菜单 | 3.1-3.5 | ~4h | UI 可访问 |
| **P4** | Brain Dashboard UI | 4.1-4.9 | ~22h | 完整可视化界面 |
| **P5** | 触发器 + 对话集成 | 5.1-6.2 | ~8.5h | 自动学习 + 智能利用 |

**总计: ~62 小时**

### 最小可行产品（MVP）路径

如需快速验证，可按以下顺序实施最小可运行版本：

1. Step 0.1 (Types) → 0.2 (Prefs) → 0.3 (Schema) → 0.4 (Store)
2. Step 1.3 + 1.4 + 1.5 (只需 brain-search-concepts 和 brain-extract-concepts 两个工具)
3. Step 2.1-2.4 (Settings 面板，最小版)
4. Step 3.1-3.2 (Bridge API)

这样用户就能：启用学术脑 -> AI 提取概念 -> 在对话中搜索概念。Dashboard UI 作为后续增量。

---

## 六、关键架构决策待确认

1. **Brain 窗口是否使用 React iframe？** — 推荐"是"，但需要验证 XUL 窗口嵌入 iframe 的稳定性
2. **是否复用现有 `leadero_embeddings` 表存储知识向量？** — 设计文档说"是"，用负数 ID 区分。需要确认 EmbeddingStore 是否支持负数 ID
3. **知识图谱可视化库选择？** — D3.js vs vis.js vs react-force-graph
4. **AI feature 映射：brain 工具使用哪个模型？** — 建议新增 `"brain"` feature 允许用户独立配置，或复用 `"chat"`
5. **触发器注册时机：** — 在 `onStartup` 还是 `onMainWindowLoad` 中初始化？
