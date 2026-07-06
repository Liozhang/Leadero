# 跨领域技术发现引擎 — 设计文档

> **版本**: v1.0 | **日期**: 2026-07-06 | **状态**: 已确认

---

## 一、产品定位

一个**独立的跨领域发现会话系统**，用户描述自己的技术问题，AI 通过结构化分析找到其他领域中已存在的同构解法，并支持后续持续讨论。

不是一次性报告，而是**可持久化、可延续讨论的交互会话**。

---

## 二、交互模型

### 三阶段混合交互

```
阶段1: 问题输入
  → 用户自由描述问题 + 可选结构化字段（领域、约束、目标）
  → 点击"开始分析"

阶段2: 分析报告（流式生成）
  → 问题结构分析 → 跨领域候选方法 → 迁移评估 → 推理链
  → 每个阶段流式推送到前端，逐步渲染

阶段3: 讨论
  → 基于报告上下文的持续对话
  → 用户可追问候选方法的细节、实现步骤、替代方案
  → 引擎注入报告上下文到每次对话
```

三个阶段共享同一视图，通过流式事件逐步"填充"。

### 用户可选操作

- **候选方法持久化**：报告中的每个候选方法，用户可选择是否保存为 `CrossDomainEntity`（持久化到数据库）
- **不集成 Discovery**：跨领域实体不自动写入 Discovery 实体图谱

---

## 三、核心架构

```
┌─────────────────────────────────────────────────────┐
│                 React iframe (UI 层)                 │
│                                                     │
│  ┌─────────────────────────────────────────────┐   │
│  │           CrossDomainPane                    │   │
│  │  ├── SessionListPanel (会话列表)             │   │
│  │  ├── ProblemInputView (阶段1: 问题输入)      │   │
│  │  ├── AnalysisReportView (阶段2: 报告展示)    │   │
│  │  └── DiscussionView (阶段3: 讨论区)          │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
│  Bridge: PostMessage / CustomEvent                  │
└───────────────────────┬─────────────────────────────┘
                        │
┌───────────────────────┴─────────────────────────────┐
│              Zotero 主进程 (后端层)                  │
│                                                     │
│  ┌─────────────────────────────────────────────┐   │
│  │  CrossDomainEngine (核心引擎)                │   │
│  │  ├── ConceptAbstractor (概念抽象)            │   │
│  │  ├── CrossDomainMatcher (跨域匹配)           │   │
│  │  ├── MigrationAssessor (迁移评估)            │   │
│  │  ├── ReportGenerator (报告生成)              │   │
│  │  └── DiscussionEngine (讨论引擎)             │   │
│  └─────────────────────────────────────────────┘   │
│  ┌─────────────────────────────────────────────┐   │
│  │  CrossDomainStore (持久化)                   │   │
│  │  ├── sessions 表                             │   │
│  │  ├── messages 表                             │   │
│  │  ├── analysis_reports 表                     │   │
│  │  └── cross_domain_entities 表                │   │
│  └─────────────────────────────────────────────┘   │
│  ┌─────────────────────────────────────────────┐   │
│  │  ModelRouter → AIProviderRegistry (LLM)      │   │
│  └─────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────┘
```

### 核心引擎执行模型

每个阶段通过 AgentEngine 执行（LLM + tool use 模式），支持在分析过程中调用查询工具：

```
Phase 1: ConceptAbstractor
  → AgentEngine.execute(messages, tools: [zotero_search, web_search])
  → LLM 可在概念抽象过程中搜索用户文献库来理解问题上下文

Phase 2: CrossDomainMatcher
  → AgentEngine.execute(messages, tools: [concept_lookup, web_search, paper_lookup, citation_trace])
  → LLM 在搜索跨领域候选时可查询概念映射表、搜索论文、追溯引用

Phase 3: MigrationAssessor
  → AgentEngine.execute(messages, tools: [web_search, paper_lookup])
  → LLM 在评估迁移可行性时可搜索最新论文验证

Phase 4: ReportGenerator
  → 纯聚合，不需要工具调用
```

### 知识来源

LLM 预训练知识 + 内置跨领域概念映射表（system prompt），不使用外部知识图谱。

---

## 四、数据模型

### 4.1 会话模型

```typescript
interface CrossDomainSession {
  id: string;
  title: string;
  status: 'draft' | 'analyzing' | 'completed' | 'archived';
  problemDescription: string;
  domainHints?: {
    domain?: string;
    constraints?: string[];
    goal?: string;
  };
  createdAt: number;
  updatedAt: number;
}
```

### 4.2 消息模型

```typescript
interface CrossDomainMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  messageType:
    | 'problem_description'
    | 'analysis_progress'
    | 'concept_abstraction'
    | 'cross_domain_candidates'
    | 'migration_assessment'
    | 'analysis_report'
    | 'discussion'
    | 'system';
  metadata?: Record<string, unknown>;
  createdAt: number;
}
```

### 4.3 分析报告模型

```typescript
interface CrossDomainReport {
  id: string;
  sessionId: string;
  problemStructure: {
    abstractDescription: string;
    conceptTags: string[];
    structureType: string;
    constraints: { name: string; value: string; type: 'hard' | 'soft' }[];
  };
  candidates: CrossDomainCandidate[];
  reasoningChain: ReasoningStep[];
  generatedAt: number;
}

interface CrossDomainCandidate {
  id: string;
  name: string;
  sourceDomain: string;
  coreIdea: string;
  isomorphismScore: number;        // 0-1
  isomorphismReasoning: string;
  migrationFeasibility: {
    score: 1 | 2 | 3 | 4 | 5;
    implementationPath: string;
    constraints: { name: string; compatible: boolean; note: string }[];
    risks: string[];
  };
  references: { title: string; url?: string; summary: string }[];
  savedAsEntity: boolean;
}

interface ReasoningStep {
  from: string;
  to: string;
  relation: string;
  explanation: string;
  hop: number;
}
```

### 4.4 跨领域实体模型

```typescript
interface CrossDomainEntity {
  id: string;
  sessionId: string;
  name: string;
  domain: string;
  type: 'method' | 'concept' | 'framework' | 'theory' | 'tool';
  description: string;
  conceptTags: string[];
  relatedDomains: string[];
  references: { title: string; url?: string; summary: string }[];
  createdAt: number;
}
```

---

## 五、持久化设计

### 5 张新表

```
leadero_cross_domain_sessions      — 会话元数据
leadero_cross_domain_messages      — 消息
leadero_cross_domain_reports       — 分析报告
leadero_cross_domain_entities      — 持久化实体
leadero_cross_domain_schema_versions — schema 版本追踪
```

### 迁移模式

复用现有 `VersionedStore` 基类 + `SCHEMA_VERSION` + `migrate()` + `createSchema()` 模式，版本追踪写入统一 `leadero_schema_versions` 表。

### 写操作约束

所有写操作必须包裹 `Zotero.DB.executeTransaction()`，查询使用 `queryPlain()` 绕过 Zotero Proxy 限制。

---

## 六、Bridge API 扩展

### 6.1 LeaderoAPI 新增方法

```typescript
crossDomain: {
  createSession(problem: string, hints?: DomainHints): Promise<CrossDomainSession>;
  startAnalysis(sessionId: string): void;
  sendMessage(sessionId: string, content: string): Promise<CrossDomainMessage>;
  getSessionHistory(sessionId: string): Promise<CrossDomainMessage[]>;
  getSessions(): Promise<CrossDomainSession[]>;
  deleteSession(sessionId: string): void;
  saveEntity(sessionId: string, candidateId: string): Promise<CrossDomainEntity>;
}
```

### 6.2 新增事件

```typescript
'cross-domain:progress': (event: {
  sessionId: string;
  phase: 'abstraction' | 'matching' | 'assessment' | 'report';
  data: unknown;
}) => void;

'cross-domain:report-ready': (report: CrossDomainReport) => void;
'cross-domain:error': (error: string) => void;
```

---

## 七、i18n 需求

新增约 30 个 FTL key，覆盖：
- 组件文本（按钮、标题、状态标签）
- 进度状态（"正在分析问题结构..."、"搜索跨领域候选..."）
- 错误消息

同步更新 `typings/i10n.d.ts` + `src/locale-keys.generated.ts` + `src/bridge/localeBatch.ts`。

---

## 八、与现有系统的集成点

| 集成点 | 方式 | 说明 |
|--------|------|------|
| ModelRouter | 新增 taskKey `'cross-domain-analysis'` → `TASK_FEATURE_MAP` | LLM 路由自动生效 |
| AgentEngine | 复用 Pipeline 的 AgentEngine | 各阶段通过 AgentEngine.execute() 执行 |
| ToolRegistry | 复用 Pipeline 的 ToolRegistry | 为每个阶段配置允许使用的工具列表 |
| Bridge | LeaderoAPI 扩展 + handler 注册 | 复用现有通信层 |
| Jotai Store | 新增 `crossDomainAtoms` | 复用跨窗口共享 store 模式 |
| Prefs | 新增 `crossDomain.*` 配置项 | 复用 PluginPrefsMap |
| CSS Tokens | 在 `.leadero-root` 下新增 `--cd-*` 变量 | 复用 design tokens 体系 |
| Progress | 复用 `PipelineProgressEvent` 协议 | 进度事件格式统一 |

---

## 九、文件清单

### 后端（`src/core/crossdomain/`）

| 文件 | 职责 | 估算 LOC |
|------|------|----------|
| `types.ts` | 所有接口类型定义 | ~150 |
| `CrossDomainEngine.ts` | 四阶段分析流程编排 | ~200 |
| `ConceptAbstractor.ts` | 概念抽象 prompt + AgentEngine 调用 | ~100 |
| `CrossDomainMatcher.ts` | 跨领域匹配 prompt + AgentEngine 调用 | ~150 |
| `MigrationAssessor.ts` | 迁移评估 prompt + AgentEngine 调用 | ~120 |
| `ReportGenerator.ts` | 聚合阶段结果 → 结构化报告 | ~80 |
| `DiscussionEngine.ts` | 基于报告上下文的持续对话 | ~100 |
| `CrossDomainStore.ts` | 5 张表的 CRUD + VersionedStore | ~300 |
| `conceptMap.ts` | 跨领域概念同构映射数据 | ~200 |
| `BridgeHandlers.ts` | Bridge handler 注册 | ~80 |

### 后端集成修改

| 文件 | 修改内容 |
|------|---------|
| `src/types/ai.ts` | 新增 `cross-domain-analysis` taskKey 相关类型 |
| `src/core/ai/ModelRouter.ts` | `TASK_FEATURE_MAP` 添加新映射 |
| `src/core/ai/ToolRegistry.ts` | 为 cross-domain 阶段配置工具列表 |
| `src/bridge/handlers/index.ts` | 注册 crossDomain handler |
| `src/bridge/types.ts` | LeaderoAPI 接口扩展 |
| `src/bridge/LeaderoAPI.ts` | 实现 crossDomain 方法 |

### 前端（`src/react/`）

| 文件 | 职责 | 估算 LOC |
|------|------|----------|
| `components/CrossDomain/CrossDomainPane.tsx` | 顶层容器 | ~50 |
| `components/CrossDomain/SessionListPanel.tsx` | 会话列表面板 | ~80 |
| `components/CrossDomain/ProblemInputView.tsx` | 阶段1：问题输入 | ~100 |
| `components/CrossDomain/AnalysisReportView.tsx` | 阶段2：流式报告展示 | ~200 |
| `components/CrossDomain/CandidateCard.tsx` | 单个候选方法卡片 | ~150 |
| `components/CrossDomain/ReasoningChain.tsx` | 推理链可视化 | ~100 |
| `components/CrossDomain/DiscussionView.tsx` | 阶段3：讨论区 | ~150 |
| `hooks/useCrossDomain.ts` | 业务逻辑 hook | ~200 |

### i18n

| 文件 | 修改 |
|------|------|
| `locales/en-US.ftl` | 新增 ~30 个 key |
| `locales/zh-CN.ftl` | 新增 ~30 个 key |
| `typings/i10n.d.ts` | 自动同步 |
| `src/locale-keys.generated.ts` | 自动同步 |

### 估算总量

- 后端新代码：~1200 LOC
- 后端修改：~150 LOC
- 前端新代码：~1030 LOC
- i18n：~60 个 key
- **总计：约 2400 LOC + 60 个 FTL key**
