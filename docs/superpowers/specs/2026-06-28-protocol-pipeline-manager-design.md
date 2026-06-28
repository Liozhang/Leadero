# Protocol/Pipeline Manager 设计

> **创建日期**：2026-06-28
> **状态**：设计阶段（待用户审核后转入 writing-plans）
> **关联文档**：
> - `docs/empirical-foundation.md`（实证基础）
> - `docs/competitive-landscape.md`（竞品格局）
> - `docs/industry-academic-bridge-analysis.md`（已被实证修正）
> - `docs/user-growth-path-novice-to-leader.md`（已被实证修正）

---

## 一、概述

### 1.1 目标

为研究者提供**技术参数库 + pipeline 搭建器**——管理实验流程参数、数据分析流程参数等技术环节，支持调研、统计、增删改查、pipeline 编排。

**不是**：研究流程管理（Lab Compact/IDP/DMSP 等管理类模板）、AI 调研流程编排（Deep Research/Gap Analysis 等）。

### 1.2 范围

- **Protocol**：一组结构化技术参数 + 操作步骤（实验类 PCR/WB/染色、计算类训练/预处理、分析类）
- **Pipeline**：多 Protocol 串联编排（如 PCR → 凝胶电泳 → 测序 → 数据分析）
- **Template**：预设模板库（PCR/WB/训练等可实例化为 Protocol 或 Pipeline）

### 1.3 命名冲突处理（重要决策）

现有 `PipelineEngine`（执行 Deep Research 等 AI 调研流程）与本 Manager 的"Pipeline"同名但不同物。**将现有 `PipelineEngine` 重命名为 `ResearchWorkflowEngine`**，"Pipeline"名字让给新 Manager。这是破坏性改名，需充分回归测试。

### 1.4 不做的事（避免过度工程）

- ❌ 团队协作 / 共享库（个人工具）
- ❌ 公开 Protocol 分享平台（独立垂直站点存活率低）
- ❌ Protocol 评分 / 排名（Goodhart 陷阱）
- ❌ 可视化节点编辑器（确认不做）
- ❌ 执行自动化（Manager 是参数库 + 搭建器，执行由人完成，只追踪状态）

---

## 二、核心决策（基于澄清）

| 决策 | 选择 | 理由 |
|---|---|---|
| 范围 | 技术参数库 + pipeline 搭建器 | 用户明确：聚焦实验/计算流程参数 |
| 数据结构 | 混合 schema（通用字段 + 灵活参数字典） | 兼顾查询性与灵活性 |
| 来源 | 多源混合（7 种） | paper / github / web / document / text / manual / fork |
| 追溯 | 要（快照模式） | 完整审计，参考 NoteVersionStore |
| Pipeline 搭建 | markdown 驱动 + 可编辑步骤 + 双向同步 | 文本驱动符合研究习惯 |
| 存储 | 混合方案 | 结构化数据新表 + 文档用 Zotero Note + 关联用 Relations |
| 整体架构 | 方案 C：独立 Manager 窗口 + 聊天集成 | 专注管理 + AI 辅助两全 |

---

## 三、整体架构

### 3.1 组件清单

**新建（7 类）**：

| 层 | 组件 | 位置 |
|---|---|---|
| 数据层 | `ProtocolStore` / `PipelineStore` / `ProtocolVersionStore` / `PipelineVersionStore` | `src/core/protocol/` |
| 业务层 | `MarkdownPipelineParser` / `ProtocolExtractor` | `src/core/protocol/` |
| UI 层 | `PipelineWindowManager` / `PipelineWindowBridge` / `PipelineDashboard.tsx` | `src/ui/pipeline/` + `src/react/components/Pipeline/` |
| Bridge | `protocol-*` / `pipeline-*` / `template-*` handlers | `src/bridge/handlers/` |
| AI 工具 | `definitions/protocols.ts` / `definitions/pipelines.ts` | `src/core/tool/builtin/definitions/` |
| Schema | `ProtocolSchema` | `src/core/protocol/ProtocolSchema.ts` |

**复用（6 项）**：

- `BaseWindowBridge`（窗口抽象基类）
- `CronStore` / `SoulManager`（Store + 软删除模式）
- `NoteVersionStore`（版本追溯模式）
- `parse-paper-structure`（论文 Method 提取）
- `Zotero Relations`（Protocol↔论文关联）
- `organization-master` / `design-advisor` / `synthesis-agent` / `lab-senior` Soul（AI 辅助）

### 3.2 数据流

```
[Manager UI]                          [聊天侧边栏]
  markdown 编辑                         /protocol from-paper
     ↓                                    ↓
  MarkdownPipelineParser               ProtocolExtractor
     ↓                                    ↓
  PipelineBridge.handleRequest        (setTimeout 0 包装)
     ↓                                    ↓
  ProtocolStore / PipelineStore ──────────┘
     ↓
  Zotero.DB ──┬─ leadero_protocols (元数据 + 参数字典)
              ├─ leadero_pipelines (markdown 原文)
              ├─ leadero_pipeline_steps (解析后步骤)
              ├─ leadero_protocol_versions (追溯快照)
              ├─ Zotero Note (详细文档/执行记录)
              └─ Zotero Relations (Protocol↔论文)
```

### 3.3 设计原则

1. **markdown 是 source of truth**——结构化 steps 是 markdown 的镜像，避免数据不一致
2. **AI 入口在聊天**——Manager 不内置对话框，AI 操作通过聊天 slash 命令或自然语言
3. **不动 PipelineEngine 内部逻辑**——重命名为 ResearchWorkflowEngine 后两者并存
4. **AI 输出永远是草稿**——不直接落库，用户确认才保存

---

## 四、数据模型

### 4.1 表结构

**`leadero_protocols`**（Protocol 元数据 + 参数字典 + 软删除）

```sql
CREATE TABLE leadero_protocols (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,                  -- experiment/computational/analysis/sop/custom
  subcategory TEXT,                        -- pcr/western-blot/training/preprocessing...
  purpose TEXT,
  parameters TEXT NOT NULL,                -- JSON: 灵活参数字典
  steps TEXT,                              -- JSON: 步骤数组
  source_type TEXT NOT NULL,               -- paper/github/web/document/manual/import/fork/text
  source_item_id INTEGER,                  -- Zotero 条目（论文）
  source_url TEXT,                         -- GitHub/web URL
  source_ref TEXT,                         -- 具体引用（README.md/configs/train.yaml）
  source_file_path TEXT,                   -- document 类型：本地文件路径
  source_file_name TEXT,                   -- 文档名（推断解析器）
  source_attachment_item_id INTEGER,       -- 存为 Zotero 附件时记录
  source_fetched_at INTEGER,               -- GitHub/网页抓取时间戳
  parent_protocol_id TEXT,                 -- fork 来源
  version INTEGER NOT NULL DEFAULT 1,
  is_preset INTEGER NOT NULL DEFAULT 0,
  tags TEXT,                               -- JSON array
  execution_count INTEGER NOT NULL DEFAULT 0,
  last_executed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_protocols_category ON leadero_protocols(category);
CREATE INDEX idx_protocols_source ON leadero_protocols(source_type, source_item_id);
```

**`leadero_pipelines`**（Pipeline 元数据 + markdown 原文）

```sql
CREATE TABLE leadero_pipelines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,                           -- experiment/computational/mixed
  markdown_source TEXT NOT NULL,           -- 原始 markdown（双向同步的源）
  source_type TEXT,
  source_item_id INTEGER,
  parent_pipeline_id TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_preset INTEGER NOT NULL DEFAULT 0,
  tags TEXT,
  execution_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_pipelines_category ON leadero_pipelines(category);
```

**`leadero_pipeline_steps`**（解析后的步骤序列）

```sql
CREATE TABLE leadero_pipeline_steps (
  id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL,
  step_order INTEGER NOT NULL,
  protocol_id TEXT,                        -- 关联 Protocol（可选）
  raw_text TEXT NOT NULL,                  -- markdown 解析出的原文
  parameters_override TEXT,                -- JSON: 该步骤参数覆盖
  branch_label TEXT,                       -- "并行"/"条件"等
  created_at INTEGER NOT NULL,
  FOREIGN KEY (pipeline_id) REFERENCES leadero_pipelines(id)
);
CREATE INDEX idx_pipeline_steps_pipeline ON leadero_pipeline_steps(pipeline_id, step_order);
```

**`leadero_protocol_versions`** + **`leadero_pipeline_versions`**（追溯，参考 NoteVersionStore）

```sql
CREATE TABLE leadero_protocol_versions (
  id TEXT PRIMARY KEY,
  protocol_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  snapshot TEXT NOT NULL,                  -- JSON: 完整 Protocol 快照
  change_summary TEXT,
  changed_by TEXT,                         -- user/ai-extract/import/fork
  created_at INTEGER NOT NULL,
  FOREIGN KEY (protocol_id) REFERENCES leadero_protocols(id)
);

CREATE TABLE leadero_pipeline_versions (
  id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  snapshot TEXT NOT NULL,                  -- JSON: 完整 Pipeline 快照
  change_summary TEXT,
  changed_by TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (pipeline_id) REFERENCES leadero_pipelines(id)
);
```

### 4.2 TypeScript 数据结构

```typescript
interface Protocol {
  id: string;
  name: string;
  category: 'experiment' | 'computational' | 'analysis' | 'sop' | 'custom';
  subcategory?: string;
  purpose?: string;
  parameters: Record<string, any>;         // 灵活参数字典（混合 schema 的"灵活"部分）
  steps?: ProtocolStep[];
  source: ProtocolSource;
  version: number;
  isPreset: boolean;
  tags: string[];
  executionCount: number;
  lastExecutedAt?: number;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

interface ProtocolStep {
  order: number;
  text: string;
  expectedOutcome?: string;
  duration?: string;
  critical?: boolean;
}

interface ProtocolSource {
  type: 'paper' | 'github' | 'web' | 'document' | 'manual' | 'import' | 'fork' | 'text';
  itemId?: number;                         // Zotero 条目（paper）
  url?: string;                            // github/web URL
  ref?: string;                            // 具体引用
  filePath?: string;                       // document 本地路径
  fileName?: string;                       // 文档名
  attachmentItemId?: number;               // Zotero 附件 ID
  fetchedAt?: number;                      // 抓取时间戳
  parentProtocolId?: string;               // fork 来源
}

interface Pipeline {
  id: string;
  name: string;
  description?: string;
  category: 'experiment' | 'computational' | 'mixed';
  markdownSource: string;                  // source of truth
  steps: PipelineStep[];                   // 解析镜像
  source: { type: string; itemId?: number; parentPipelineId?: string };
  version: number;
  isPreset: boolean;
  tags: string[];
  executionCount: number;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

interface PipelineStep {
  id: string;
  order: number;
  protocolId?: string;
  rawText: string;
  parametersOverride?: Record<string, any>;
  branchLabel?: string;
}

interface ProtocolVersion {
  id: string;
  protocolId: string;
  version: number;
  snapshot: Protocol;
  changeSummary?: string;
  changedBy: 'user' | 'ai-extract' | 'import' | 'fork';
  createdAt: number;
}
```

### 4.3 Markdown 解析规则

Pipeline 用 markdown 输入，解析为结构化步骤：

```markdown
# 实验流程：PCR 到测序

## 步骤
1. PCR 扩增 @protocol[pcr-001] {cycles: 30, temp: 98°C}
2. 凝胶电泳 @protocol[gel-001]
3. 测序 @protocol[seq-001] {platform: illumina}
4. 数据分析 @protocol[analysis-001]
   - 子步骤：质量控制 → 比对 → 变异 calling

## 备注
- 第 1 步可并行做 3 个样本
```

**解析规则**：

- `# 标题` → Pipeline 名称
- `## 步骤` → 开始步骤列表
- `1.`, `2.` → 步骤顺序（step_order）
- `@protocol[id]` → 关联 Protocol（必须存在，否则警告）
- `{key: value}` → 参数覆盖（parameters_override）
- 缩进 `-` → 步骤内说明（附加到 raw_text）
- `## 备注` → Pipeline 元数据

**双向同步**：用户编辑 markdown → 实时解析为 steps；用户在结构化视图增删步骤 → 自动更新 markdown。

### 4.4 Schema 初始化（参考 BrainSchema 模式）

```typescript
class ProtocolSchema {
  private readonly SCHEMA_VERSION = 1;

  async initialize(): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      // 检查 leadero_schema_versions 当前版本
      // CREATE TABLE IF NOT EXISTS（5 张表）
      // CREATE INDEX
      // 写入版本号
    });
  }
}
```

---

## 五、Manager UI

### 5.1 三栏窗口布局

```
┌─ Pipeline Manager ─────────────────────────────────────────────┐
│ [⚙] [?] [⎘ 从论文生成] [⤓ 导出]                                │
├──────────┬─────────────────────────────────┬─────────────────┤
│ 导航      │ 编辑区（随选中切换）             │ 详情/参数面板    │
│          │                                 │                 │
│ ▼ Protocol│ ─ Pipeline 模式 ─               │ ┌─ 选中步骤 ─┐  │
│   实验    │ # 实验流程                      │ │ Step 1:    │  │
│    PCR   │ ## 步骤                         │ │ PCR 扩增   │  │
│    WB    │ 1. PCR @protocol[pcr-001]...    │ │ → pcr-001  │  │
│   计算    │ 2. 凝胶电泳 @protocol[...]      │ │ 覆盖参数   │  │
│ ▼ Pipeline│ [+ 添加步骤] [✓ 验证] [⏯ 执行] │ └────────────┘  │
│ ▼ Template│                                 │                 │
│          │ ─ Protocol 模式（PCR 选中）─     │ ┌─ 参数字典 ─┐  │
│ [+] 新建  │ 名称 / 类别 / 来源 / 版本历史   │ │ cycles  30 │  │
│ [🔍 搜索] │ 步骤列表                        │ │ temp   98°C│  │
│          │                                 │ └────────────┘  │
└──────────┴─────────────────────────────────┴─────────────────┘
```

### 5.2 三种编辑模式（中间区）

| 选中类型 | 编辑区形态 |
|---|---|
| **Pipeline** | markdown 编辑器 + 实时预览解析步骤 + [+ 添加步骤] 按钮插入模板行 |
| **Protocol** | 结构化表单（名称/类别下拉/参数字典表格/步骤列表）+ 版本历史时间轴 |
| **Template** | 模板卡片列表 + [实例化] 按钮（模板自带 `instantiateAs` 字段：'protocol' / 'pipeline'，决定实例化方向） |

### 5.3 关键交互

1. **markdown 编辑器**（Pipeline 模式）
   - 实时解析（输入时 debounce 300ms 重新解析为 steps）
   - `@protocol[id]` 自动补全（输入 `@p` 弹出 Protocol 列表）
   - 无效引用红色波浪线（id 不存在）
   - `{key: value}` 参数块语法高亮

2. **参数字典编辑器**（Protocol 模式）
   - key-value 表格（增删行）
   - 类型推断（数值/字符串/列表/嵌套）
   - 支持从论文一键填充（AI 提取）

3. **结构化视图同步**（双向）
   - 用户在 markdown 删除步骤 → 同步删除 steps 数组
   - 用户在右侧"选中步骤"面板点 [删除] → 同步更新 markdown

4. **版本追溯 UI**
   - Protocol：时间轴（v1 → v2 → v3 当前），点击历史版本可对比/恢复
   - Pipeline：每次保存 markdown 创建版本快照

5. **执行追踪**（点 [⏯ 执行]）
   - 进入 checklist 模式：每个步骤一个 checkbox
   - 允许填写"实际参数"（与默认不同）
   - **步骤状态机**：`pending` → `in_progress` → `completed` / `failed` / `skipped`
   - **整体执行状态**：`running` / `paused` / `completed` / `abandoned`
   - 执行记录归档到 Zotero Note（作为 Protocol/Pipeline 的子笔记）

### 5.4 设计原则

1. **markdown 编辑器不重新发明**——textarea + 解析器 + 语法高亮，不引入 CodeMirror/Monaco
2. **复用 EmptyState / Button / Toast**——UI 组件复用现有
3. **窗口尺寸** 1100×750（参考 brain/research）
4. **i18n 三层同步**（CLAUDE.md 要求）：ftl + i10n.d.ts + LOCALE_KEYS

### 5.5 窗口实现（参考 BrainWindowManager 模式）

- `addon/content/pipeline/pipelineWindow.xhtml`（XUL 窗口）
- `addon/content/pipeline/pipelineWindow.js`（初始化脚本）
- `addon/content/pipeline/pipeline.html`（iframe 入口）
- `src/ui/pipeline/PipelineWindowManager.ts`（窗口管理）
- `src/ui/pipeline/PipelineWindowBridge.ts`（继承 BaseWindowBridge）
- `src/react/components/Pipeline/PipelineDashboard.tsx`（React UI）

**关键约束**：onUnload 中销毁 bridge（不在 Manager 中），参考 BrainWindowManager。

---

## 六、Bridge / API

### 6.1 Handler 清单（26 个）

**`protocol.*`**（12 个）

| Handler | 功能 |
|---|---|
| `protocol.list` | 过滤列表（category/subcategory/tag/source） |
| `protocol.get` | 取单个 |
| `protocol.create` | 手动创建 |
| `protocol.update` | 更新（自动创建版本快照） |
| `protocol.delete` | 软删除（deleted=1） |
| `protocol.extract-from-source` | ★ AI 从 paper/github/web/document/text 提取 |
| `protocol.audit` | AI 审查参数完整性/异常 |
| `protocol.compare` | 对比两个版本 |
| `protocol.restore` | 恢复历史版本 |
| `protocol.search-params` | 按参数值搜索 |
| `protocol.relate-to-paper` | 创建 Zotero Relation |
| `protocol.refetch` | 重新抓取（github/web/document，更新 fetchedAt）—— 手动触发（UI [重新抓取] 按钮）或 UI 提示过期（>30 天标黄，>90 天标红）；不自动后台 refetch |

**`pipeline.*`**（12 个）

| Handler | 功能 |
|---|---|
| `pipeline.list` / `get` / `create` / `update` / `delete` | CRUD |
| `pipeline.parse-markdown` | markdown → steps（验证 @protocol 引用） |
| `pipeline.serialize-to-markdown` | steps → markdown（双向同步） |
| `pipeline.validate` | 检查引用/参数完整性 |
| `pipeline.start-execution` | 启动 checklist 执行追踪 |
| `pipeline.update-step` | 更新执行中的步骤状态 |
| `pipeline.compare` | 对比两个版本 |
| `pipeline.restore` | 恢复历史版本 |

**`template.*`**（2 个）

| Handler | 功能 |
|---|---|
| `template.list` | 列出预设模板 |
| `template.instantiate` | 实例化为 Protocol 或 Pipeline |

### 6.2 Handler 实现模式

```typescript
// src/bridge/handlers/protocols.ts
export async function handleProtocolCreate(ctx: BridgeContext, payload: any): Promise<void> {
  const { name, category, parameters, steps, sourceType } = payload;

  if (!name?.trim() || !category) {
    ctx.notify('progress', { type: 'error', error: '名称和类别必填' });
    return;
  }

  try {
    const protocol = await ProtocolStore.create({
      name, category,
      parameters: parameters || {},
      steps: steps || [],
      source: { type: sourceType || 'manual' },
    });
    ctx.notify('progress', { type: 'protocol_created', data: protocol });
  } catch (err: any) {
    ctx.notify('progress', { type: 'error', error: err.message });
  }
}
```

### 6.3 关键约束（CLAUDE.md 强制）

1. **`setTimeout(() => {...}, 0)` 包装不可省略**——解耦 Promise 拒绝与 Gecko 事件处理器：

```typescript
export function subscribeProtocolRegistryToBridge(ctx: BridgeContext): () => void {
  const unsub = protocolRegistry.subscribe((event: ProtocolEvent) => {
    setTimeout(() => {  // 不可删除
      ctx.notify('progress', { type: 'protocol_update', event });
    }, 0);
  });
  return unsub;
}
```

2. **CRUD 在 `executeTransaction` 内**——SQLite ACID
3. **删除走软删除**（`deleted=1`）
4. **IN 子句 ≤ 999**——批量操作分批

### 6.4 窗口 Bridge

```typescript
// src/ui/pipeline/PipelineWindowBridge.ts
export class PipelineWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'pipelineBridge');
  }

  protected async handleRequest(method, payload, id, source): Promise<void> {
    let result: any = null, error: string | null = null;
    try {
      switch (method) {
        case 'protocol.list':
          result = await ProtocolStore.list(payload); break;
        case 'pipeline.parse-markdown':
          result = await MarkdownPipelineParser.parse(payload.markdown); break;
        // ... 其他 case
        default: error = `Unknown pipeline method: ${method}`;
      }
    } catch (e: any) { error = e.message; }
    this.sendResponse(id, result, error, source);
  }
}
```

### 6.5 LeaderoAPI 扩展

```typescript
// src/bridge/LeaderoAPI.ts 新增
protocol: {
  list: (filter?) => bridgeCall('protocol.list', filter),
  create: (data) => bridgeCall('protocol.create', data),
  extractFromSource: (payload) => bridgeCall('protocol.extract-from-source', payload),
  // ...
},
pipeline: {
  parseMarkdown: (md) => bridgeCall('pipeline.parse-markdown', { markdown: md }),
  // ...
},
```

### 6.6 文件清单

| 文件 | 动作 |
|---|---|
| `src/bridge/handlers/protocols.ts` | 新建 |
| `src/bridge/handlers/pipelines.ts` | 新建 |
| `src/bridge/handlers/templates.ts` | 新建 |
| `src/bridge/handlers/index.ts` | 修改：注册新 handler |
| `src/bridge/types.ts` | 修改：添加事件类型 |
| `src/bridge/LeaderoAPI.ts` | 修改：添加 protocol/pipeline 命名空间 |
| `src/ui/pipeline/PipelineWindowBridge.ts` | 新建 |
| `src/modules/menuManager.ts` | 修改：注册 `tools-open-pipeline-manager` |
| `src/shortcuts/window.ts` | 修改：添加快捷键 |
| `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` | 修改：i18n |
| `typings/i10n.d.ts` | 修改：locale key 类型 |

---

## 七、聊天集成 + AI 辅助

### 7.1 Slash 命令

```
/protocol from-paper [itemId]         Zotero 库内论文
/protocol from-github [url] [ref?]    GitHub
/protocol from-web [url]              任意 web
/protocol from-document [file]        本地文档（PDF/DOCX/MD/TXT）
/protocol from-text [paste]           手动粘贴（兜底）
/protocol audit [id]                  审查
/protocol search [query]              搜索
/protocol compare [id1] [id2]         对比

/pipeline new [markdown]              从 markdown 创建
/pipeline from-paper [itemId]         从论文提取方法链
/pipeline validate [id]               验证
/pipeline execute [id]                启动执行追踪

/template list [category]             列出模板
/template instantiate [id]            实例化
```

### 7.2 AI 工具（注册到 definitions/）

**`definitions/protocols.ts`**（6 个工具）

| 工具 | 触发场景 |
|---|---|
| `protocol-create` | "创建一个 PCR Protocol，cycles 30, 温度 98°C" |
| `protocol-extract-from-source` | ★ "从这篇论文/GitHub/网页/文档提取参数" |
| `protocol-audit` | "检查这个 Protocol 是否完整" |
| `protocol-search` | "找所有 cycles=30 的 PCR" |
| `protocol-compare` | "对比这两个 Protocol 的差异" |
| `protocol-suggest-params` | "这个实验参数怎么调？" |

**`definitions/pipelines.ts`**（5 个工具）

| 工具 | 触发场景 |
|---|---|
| `pipeline-create-from-markdown` | "搭一个 pipeline: PCR → 测序 → 分析" |
| `pipeline-from-paper` | ★ "从这篇论文提取方法链" |
| `pipeline-validate` | "检查这个 pipeline 的引用" |
| `pipeline-suggest` | "我想做单细胞测序，推荐 Protocol 组合" |
| `pipeline-execute-step` | 执行追踪中更新步骤状态 |

### 7.3 Soul 协作矩阵

| AI 任务 | 主导 Soul | 协作 |
|---|---|---|
| 从论文提取 Protocol | organization-master | reader-copilot |
| 实验设计审查 | design-advisor | devils-advocate |
| 计算参数审查 | synthesis-agent | devils-advocate |
| Pipeline 推荐 | organization-master | lab-senior |
| 参数调优建议 | lab-senior | design-advisor |
| 执行异常分析 | synthesis-agent | devils-advocate |

**Soul 路由遵循 feature-specific 查找，不 fallback**（CLAUDE.md 要求）。

### 7.4 多源提取链路

`protocol-extract-from-source` 按 sourceType 分发：

| sourceType | 抓取链路 | 主要场景 |
|---|---|---|
| `paper` | `parse-paper-structure` → `qa-paper-fulltext` | Zotero 库内论文 |
| `github` | `Zotero.HTTP` + GitHub API（README / configs / 脚本） | ML 训练参数、Pipeline 配置 |
| `web` | `WebFetch` + AI 解析（protocols.io 优先 API） | 实验协议、教程、博客 |
| `document` | 本地文档解析（PDF→MinerU / DOCX→mammoth / MD/TXT→直读） | 用户上传文档 |
| `text` | 直接 AI 解析 | 手动粘贴兜底 |

**从 GitHub 提取链路**：

```
用户："从 github.com/google-research/bert 提取训练参数"
   ↓ AI 调用 protocol-extract-from-source(url, sourceType='github')
   ↓
   1. 抓取关键文件：
      - README.md（命令行示例）
      - configs/*.yaml / *.json（超参数）
      - 训练脚本 *.py（argparse 定义）
   2. AI 解析：
      lr=2e-5, batch_size=32, num_train_epochs=3.0,
      warmup_proportion=0.1, max_seq_length=128, optimizer=AdamW
   3. 结构化为 parameters + steps
   4. 创建 Protocol：
      source.url='github.com/google-research/bert'
      source.ref='README.md + configs/bert_config.json'
      source.fetchedAt=<now>
```

**从 document 提取链路**：

```
用户拖拽/选择文件
   ↓ AI 调用 protocol-extract-from-source(sourceType='document', filePath='...')
   ↓
   1. 按扩展名分发：
      - .pdf  → MinerU（复用 parse-paper-structure 同款，不假设论文章节）
      - .docx → mammoth.js（Leadero export 已用）
      - .md / .txt → 直接读取
   2. AI 提取参数 + 步骤
   3. 文件归档（推荐）：存为 Zotero 附件 → source.attachmentItemId
   4. 结构化为 Protocol（source.filePath, source.fileName, source.attachmentItemId）
```

### 7.5 关键 AI 设计原则

1. **AI 输出永远是草稿**——不直接落库，用户确认才保存（避免幻觉污染）
2. **来源透明**——AI 提取的 Protocol 必须带完整 source 信息（itemId/url/filePath + fetchedAt）
3. **错误重试不静默**——AI 提取失败要重试，不缓存失败结果
4. **工具白名单分 Soul**——`protocol-audit` 限定 design-advisor/synthesis-agent；`protocol-extract-from-source` 限定 organization-master
5. **token 成本控制**——大文档 chunked QA，不喂全文
6. **fetchedAt 过期提醒**——GitHub/网页 Protocol 在 UI 显示"X 天前抓取，来源可能已更新 → [重新抓取]"

---

## 八、实施分阶段

### Phase 1：MVP（核心 CRUD + markdown Pipeline）~ 2 周

**目标**：用户能创建、编辑、管理 Protocol 和 Pipeline

| 工作项 | 文件 |
|---|---|
| 5 张表 + Schema 初始化 | `src/core/protocol/ProtocolSchema.ts` |
| ProtocolStore / PipelineStore / ProtocolVersionStore | `src/core/protocol/` |
| MarkdownPipelineParser（核心） | `src/core/protocol/MarkdownPipelineParser.ts` |
| PipelineWindowManager + Bridge + Dashboard | `src/ui/pipeline/` + `src/react/components/Pipeline/` |
| Bridge handlers（CRUD 约 15 个） | `src/bridge/handlers/protocols.ts` / `pipelines.ts` |
| 菜单注册 + i18n 三层 | `menuManager.ts` + ftl + i10n.d.ts + LOCALE_KEYS |
| **重命名**：PipelineEngine → ResearchWorkflowEngine | `src/core/pipeline/` |

**验收**：手动创建/编辑/删除 Protocol 和 Pipeline，markdown 双向同步正确

### Phase 2：AI 辅助（多源提取 + 审查）~ 2 周

**目标**：AI 从 5 种来源提取 Protocol

| 工作项 |
|---|
| `protocol-extract-from-source`（5 种 sourceType 分发） |
| `protocol-audit` / `compare` / `search-params` |
| `pipeline-from-paper` / `validate` / `suggest` |
| Soul 路由矩阵 |
| AI 工具注册到 `definitions/` |
| Slash 命令 |
| GitHub API + protocols.io API 集成 |
| 文件拖拽（聊天 + Manager） |

**验收**：每种来源至少 1 个测试用例成功提取

### Phase 3：版本追溯 + 执行追踪 + 模板库 ~ 2-3 周

**目标**：完整功能

| 工作项 |
|---|
| 版本追溯 UI（时间轴 / 对比 / 恢复） |
| 执行追踪 checklist 模式（实际参数记录 + 归档到 Zotero Note） |
| Template Library（PCR / WB / 训练 / DMSP / Lab Compact 等预设） |
| 网页抓取的优雅降级 |
| 来源"重新抓取"按钮 |

**验收**：版本对比/恢复正确，执行 checklist 完整，5+ 个预设模板

### Phase 4：迭代优化（按需）

- 跨 Protocol 统计仪表盘
- AI 调优建议
- 执行异常分析

### 风险点

| 风险 | 应对 |
|---|---|
| PipelineEngine 重命名破坏性 | 充分回归测试；保留旧 API 别名一段时间 |
| markdown 双向同步 bug | 完善测试用例（roundtrip 一致） |
| GitHub / web 抓取不稳定 | 私有仓库 / 404 / 反爬 → `from-text` 兜底 |
| AI 提取幻觉 | 严格"草稿建议"模式；来源透明 |
| i18n 三层漏同步 | CI 检查（CLAUDE.md 强制） |
| AI 工具调用 token 成本 | 大文档 chunked QA |

---

## 九、与实证/竞品基础的对齐

### 9.1 实证基础对齐

参考 `docs/empirical-foundation.md`：

| 实证空白 | 本设计覆盖 |
|---|---|
| 开放科学（证据网络/DMSP） | DMSP 模板（Phase 3）+ Protocol 来源透明（fetchedAt） |
| 跨学科（概念演化） | Pipeline 跨学科编排（如 wet + dry lab 混合） |
| 可复现性追溯 | Protocol 版本快照 + 执行追踪记录 |

### 9.2 竞品基础对齐

参考 `docs/competitive-landscape.md`：

| 竞品 | 差异化 |
|---|---|
| protocols.io | Leadero 不是仓库，是 AI 助手 + Zotero 库原生 |
| Galaxy / n8n | 不做可视化节点编辑器，markdown 驱动更轻量 |
| myIDP / Lab Compact 模板 | Template Library 提供入口，但聚焦技术参数而非管理 |
| NotebookLM | 多源提取（含 GitHub/document）+ 与 Zotero 库关联 |

### 9.3 守住红线

- ❌ 不评估人（无 Talent Scout 类功能）
- ❌ 不判定用户 level（无成长里程碑）
- ❌ 不做团队协作（个人工具）
- ❌ 不假装培养 taste（Manager 是参数库，不是导师）

---

## 十、后续工作

本设计审核通过后，转入 **writing-plans skill** 创建详细实施计划（Phase 1 优先）。

实施时每个改动需回答 8 个问题：
- `empirical-foundation.md` 第十章的 **5 个实证问题**
- `competitive-landscape.md` 第九章的 **3 个市场问题**
