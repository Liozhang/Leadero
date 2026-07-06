# 跨领域技术发现引擎 — 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: 用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实施。步骤用 checkbox（`- [ ]`）跟踪。

**Goal:** 实现一个独立的跨领域发现会话系统，支持用户描述技术问题 → AI 分析问题结构 → 搜索跨领域同构解法 → 生成结构化报告 → 持续讨论。

**Architecture:** 后端独立引擎（ConceptAbstractor → CrossDomainMatcher → MigrationAssessor → ReportGenerator），每个阶段复用 AgentEngine 做 LLM + tool use 调用。前端独立 Pane，流式展示三阶段交互。持久化 5 张新表，通过 Bridge 与 React iframe 通信。

**Tech Stack:** TypeScript, React, Zotero SQLite, Vercel AI SDK (via ModelRouter), Jotai, PostMessage Bridge, CSS tokens

---

## 背景

- Spec: `docs/superpowers/specs/2026-07-06-cross-domain-discovery-design.md`
- 本计划按 spec 分 5 个 Phase，共 18 个 Task
- 后端核心复用 Pipeline 的 AgentEngine + ToolRegistry 模式
- 前端复用 Chat 的消息列表 + 输入框模式

---

## CLAUDE.md 合规约束

实施过程中必须遵守以下规则：

| 规则 | 实施要求 |
|------|----------|
| **禁止 console.log()** | 所有日志通过 `ctx.notify('progress', { type: 'error', error: ... })` 推送到前端 |
| **数据库写操作必须事务包裹** | 所有 INSERT/UPDATE/DELETE 包裹 `Zotero.DB.executeTransaction()` |
| **i18n 三层同步** | 每个新 UI 文本：FTL 文件 → `typings/i10n.d.ts`（自动）→ `ALL_LOCALE_KEYS`（自动） |
| **i18n 禁止模块顶层 getString()** | getString 只在组件函数体内调用，不在模块顶层 |
| **UI 设计 tokens** | 所有颜色/间距/字体用 CSS 变量，禁止硬编码 |
| **禁止 var(--xxx, fallback)** | CSS 变量必须在 tokens 文件中定义，不写 fallback |
| **\| vs ??** | 数值和可能为 0 的偏好用 `??`，`||` 会把合法 0 当 falsy |
| **用户操作必须有反馈** | 成功/失败都需可见反馈，不允许静默无响应 |
| **子组件错误不污染父级** | 子组件 catch 后 re-throw 或返回错误信息，不设置父组件顶级 error 状态 |
| **重复代码提取** | ID 生成统一用共享 `generateId()` 工具 |
| **async handler setTimeout 包裹** | Bridge handler 中的异步操作用 `setTimeout(() => {...}, 0)` 包裹 |

---

## Phase 1: Foundation（基础层）

### Task 1: 类型定义 + 共享工具

**Files:**
- Create: `src/types/crossdomain.ts`
- Modify: `src/core/utils/id.ts`（如果存在）或确认 ID 生成方式

- [ ] **Step 1: 确认 ID 生成工具位置**

```bash
grep -r "export.*generateId\|export.*function.*id" src/core/utils/ --include="*.ts" -l
```

如果存在共享的 `generateId` 工具，直接使用。如果不存在（如 CronStore 各自实现），在 `src/core/utils/id.ts` 中创建：

```typescript
// src/core/utils/id.ts
export function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
```

- [ ] **Step 2: 创建类型定义文件**

写入 `src/types/crossdomain.ts`：

```typescript
// src/types/crossdomain.ts

export interface CrossDomainSession {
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

export interface CrossDomainMessage {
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

export interface CrossDomainReport {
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

export interface CrossDomainCandidate {
  id: string;
  name: string;
  sourceDomain: string;
  coreIdea: string;
  isomorphismScore: number;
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

export interface ReasoningStep {
  from: string;
  to: string;
  relation: string;
  explanation: string;
  hop: number;
}

export interface CrossDomainEntity {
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

export interface DomainHints {
  domain?: string;
  constraints?: string[];
  goal?: string;
}

export interface ConceptAbstraction {
  problemStatement: string;
  conceptTags: string[];
  structureType: string;
  constraints: { name: string; value: string; type: 'hard' | 'soft' }[];
}

export interface PipelineProgress {
  sessionId: string;
  phase: 'abstraction' | 'matching' | 'assessment' | 'report';
  data: unknown;
}

export interface AnalysisError {
  phase: string;
  message: string;
  recoverable: boolean;
}
```

- [ ] **Step 3: 验证类型无错误**

```bash
npx tsc --noEmit
```
Expected: 无新错误

- [ ] **Step 4: Commit**

```bash
git add src/types/crossdomain.ts src/core/utils/id.ts
git commit -m "feat: add cross-domain discovery types and shared generateId utility"
```

---

### Task 2: 持久化层（CrossDomainStore）

**Files:**
- Create: `src/core/crossdomain/CrossDomainStore.ts`

- [ ] **Step 1: 创建 CrossDomainStore，遵循 VersionedStore 模式**

写入 `src/core/crossdomain/CrossDomainStore.ts`：

```typescript
// src/core/crossdomain/CrossDomainStore.ts
import { VersionedStore } from '../utils/VersionedStore';

const SCHEMA_VERSION = 1;

export class CrossDomainStore extends VersionedStore<SCHEMA_VERSION> {
  private static instance: CrossDomainStore;

  static getInstance(): CrossDomainStore {
    if (!CrossDomainStore.instance) {
      CrossDomainStore.instance = new CrossDomainStore();
    }
    return CrossDomainStore.instance;
  }

  private constructor() {
    // VersionedStore 基类要求 SCHEMA_NAME + SCHEMA_VERSION
    // 通过子类属性覆盖实现
    (this as unknown as { SCHEMA_NAME: string }).SCHEMA_NAME = 'cross_domain';
    (this as unknown as { SCHEMA_VERSION: number }).SCHEMA_VERSION = SCHEMA_VERSION;
  }

  protected async createSchema(): Promise<void> {
    // VersionedStore 会在 executeTransaction 中调用此方法
    // 但 Zotero.DB.executeTransaction 不可嵌套，所以这里用同步 execute
    const tables = [
      `CREATE TABLE IF NOT EXISTS leadero_cross_domain_sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        problem_description TEXT NOT NULL,
        domain_hints TEXT,
        created_at REAL NOT NULL,
        updated_at REAL NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS leadero_cross_domain_messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES leadero_cross_domain_sessions(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        message_type TEXT NOT NULL,
        metadata TEXT,
        created_at REAL NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS leadero_cross_domain_reports (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES leadero_cross_domain_sessions(id) ON DELETE CASCADE,
        problem_structure TEXT NOT NULL,
        candidates TEXT NOT NULL,
        reasoning_chain TEXT NOT NULL,
        generated_at REAL NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS leadero_cross_domain_entities (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES leadero_cross_domain_sessions(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        domain TEXT NOT NULL,
        type TEXT NOT NULL,
        description TEXT NOT NULL,
        concept_tags TEXT NOT NULL,
        related_domains TEXT NOT NULL,
        references TEXT NOT NULL,
        created_at REAL NOT NULL
      )`,
    ];
    for (const sql of tables) {
      Zotero.DB.execute(sql);
    }
  }

  protected async migrate(fromVersion: number): Promise<void> {
    // Future migrations here
  }

  // === Session CRUD ===

  async createSession(session: {
    id: string;
    title: string;
    problemDescription: string;
    domainHints?: { domain?: string; constraints?: string[]; goal?: string };
  }): Promise<void> {
    // CLAUDE.md: INSERT 必须事务包裹
    const db = Zotero.DB;
    await db.executeTransaction(async () => {
      db.execute(
        `INSERT INTO leadero_cross_domain_sessions (id, title, status, problem_description, domain_hints, created_at, updated_at)
         VALUES (?, ?, 'draft', ?, ?, ?, ?)`,
        [session.id, session.title, session.problemDescription,
         session.domainHints ? JSON.stringify(session.domainHints) : null,
         Date.now(), Date.now()]
      );
    });
  }

  async updateSessionStatus(id: string, status: string): Promise<void> {
    Zotero.DB.execute(
      `UPDATE leadero_cross_domain_sessions SET status = ?, updated_at = ? WHERE id = ?`,
      [status, Date.now(), id]
    );
  }

  async getSessions(): Promise<Array<{
    id: string; title: string; status: string;
    problemDescription: string; domainHints?: Record<string, unknown>;
    createdAt: number; updatedAt: number;
  }>> {
    const rows = Zotero.DB.queryPlain(
      `SELECT id, title, status, problem_description, domain_hints, created_at, updated_at
       FROM leadero_cross_domain_sessions ORDER BY updated_at DESC`
    );
    return rows.map(r => ({
      id: r.id, title: r.title, status: r.status,
      problemDescription: r.problem_description,
      domainHints: r.domain_hints ? JSON.parse(r.domain_hints) : undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
    }));
  }

  async getSession(id: string): Promise<{
    id: string; title: string; status: string;
    problemDescription: string; domainHints?: Record<string, unknown>;
    createdAt: number; updatedAt: number;
  } | null> {
    const rows = Zotero.DB.queryPlain(
      `SELECT id, title, status, problem_description, domain_hints, created_at, updated_at
       FROM leadero_cross_domain_sessions WHERE id = ?`,
      [id]
    );
    if (!rows.length) return null;
    const r = rows[0];
    return {
      id: r.id, title: r.title, status: r.status,
      problemDescription: r.problem_description,
      domainHints: r.domain_hints ? JSON.parse(r.domain_hints) : undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  async deleteSession(id: string): Promise<void> {
    // CLAUDE.md: DELETE 必须事务包裹
    const db = Zotero.DB;
    await db.executeTransaction(async () => {
      db.execute(`DELETE FROM leadero_cross_domain_messages WHERE session_id = ?`, [id]);
      db.execute(`DELETE FROM leadero_cross_domain_reports WHERE session_id = ?`, [id]);
      db.execute(`DELETE FROM leadero_cross_domain_entities WHERE session_id = ?`, [id]);
      db.execute(`DELETE FROM leadero_cross_domain_sessions WHERE id = ?`, [id]);
    });
  }

  // === Message CRUD ===

  async addMessage(msg: {
    id: string; sessionId: string; role: string;
    content: string; messageType: string; metadata?: Record<string, unknown>;
  }): Promise<void> {
    const db = Zotero.DB;
    await db.executeTransaction(async () => {
      db.execute(
        `INSERT INTO leadero_cross_domain_messages (id, session_id, role, content, message_type, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [msg.id, msg.sessionId, msg.role, msg.content, msg.messageType,
         msg.metadata ? JSON.stringify(msg.metadata) : null, Date.now()]
      );
    });
  }

  async getMessages(sessionId: string): Promise<Array<{
    id: string; sessionId: string; role: string; content: string;
    messageType: string; metadata?: Record<string, unknown>; createdAt: number;
  }>> {
    const rows = Zotero.DB.queryPlain(
      `SELECT id, session_id, role, content, message_type, metadata, created_at
       FROM leadero_cross_domain_messages WHERE session_id = ? ORDER BY created_at ASC`,
      [sessionId]
    );
    return rows.map(r => ({
      id: r.id, sessionId: r.session_id, role: r.role, content: r.content,
      messageType: r.message_type,
      metadata: r.metadata ? JSON.parse(r.metadata) : undefined,
      createdAt: r.created_at,
    }));
  }

  // === Report CRUD ===

  async saveReport(report: {
    id: string; sessionId: string;
    problemStructure: Record<string, unknown>;
    candidates: unknown[];
    reasoningChain: unknown[];
  }): Promise<void> {
    const db = Zotero.DB;
    await db.executeTransaction(async () => {
      db.execute(
        `INSERT INTO leadero_cross_domain_reports (id, session_id, problem_structure, candidates, reasoning_chain, generated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [report.id, report.sessionId, JSON.stringify(report.problemStructure),
         JSON.stringify(report.candidates), JSON.stringify(report.reasoningChain), Date.now()]
      );
    });
  }

  async getReport(sessionId: string): Promise<{
    id: string; sessionId: string;
    problemStructure: Record<string, unknown>;
    candidates: unknown[];
    reasoningChain: unknown[];
    generatedAt: number;
  } | null> {
    const rows = Zotero.DB.queryPlain(
      `SELECT id, session_id, problem_structure, candidates, reasoning_chain, generated_at
       FROM leadero_cross_domain_reports WHERE session_id = ?`,
      [sessionId]
    );
    if (!rows.length) return null;
    const r = rows[0];
    return {
      id: r.id, sessionId: r.session_id,
      problemStructure: JSON.parse(r.problem_structure),
      candidates: JSON.parse(r.candidates),
      reasoningChain: JSON.parse(r.reasoning_chain),
      generatedAt: r.generated_at,
    };
  }

  // === Entity CRUD ===

  async createEntity(entity: {
    id: string; sessionId: string; name: string; domain: string;
    type: string; description: string; conceptTags: string[];
    relatedDomains: string[]; references: { title: string; url?: string; summary: string }[];
  }): Promise<void> {
    const db = Zotero.DB;
    await db.executeTransaction(async () => {
      db.execute(
        `INSERT INTO leadero_cross_domain_entities
         (id, session_id, name, domain, type, description, concept_tags, related_domains, references, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [entity.id, entity.sessionId, entity.name, entity.domain, entity.type,
         entity.description, JSON.stringify(entity.conceptTags), JSON.stringify(entity.relatedDomains),
         JSON.stringify(entity.references), Date.now()]
      );
    });
  }

  async getEntities(sessionId: string): Promise<Array<{
    id: string; sessionId: string; name: string; domain: string;
    type: string; description: string; conceptTags: string[];
    relatedDomains: string[]; references: { title: string; url?: string; summary: string }[];
    createdAt: number;
  }>> {
    const rows = Zotero.DB.queryPlain(
      `SELECT id, session_id, name, domain, type, description, concept_tags,
              related_domains, references, created_at
       FROM leadero_cross_domain_entities WHERE session_id = ? ORDER BY created_at ASC`,
      [sessionId]
    );
    return rows.map(r => ({
      id: r.id, sessionId: r.session_id, name: r.name, domain: r.domain,
      type: r.type, description: r.description,
      conceptTags: JSON.parse(r.concept_tags),
      relatedDomains: JSON.parse(r.related_domains),
      references: JSON.parse(r.references),
      createdAt: r.created_at,
    }));
  }
}
```

- [ ] **Step 2: 验证编译无错误**

```bash
npx tsc --noEmit
```
Expected: 无新错误

- [ ] **Step 3: 手动验证 schema 创建**

在 Zotero 中启动插件，检查 `leadero_cross_domain_sessions` 等 4 张表是否创建成功，且 `leadero_schema_versions` 中有 `cross_domain` 条目。

- [ ] **Step 4: Commit**

```bash
git add src/core/crossdomain/CrossDomainStore.ts src/types/crossdomain.ts src/core/utils/id.ts
git commit -m "feat: add CrossDomainStore persistence with VersionedStore pattern"
```

---

### Task 3: 概念映射表

**Files:**
- Create: `src/core/crossdomain/conceptMap.ts`

- [ ] **Step 1: 创建概念映射表**

写入 `src/core/crossdomain/conceptMap.ts`：

```typescript
// src/core/crossdomain/conceptMap.ts

/**
 * 跨领域概念同构映射表。
 * 每个条目描述一个问题本质概念及其在多个领域中的同构实例。
 * 用作 LLM 的 system prompt 参考，引导跨领域联想。
 */

export interface ConceptIsomorphism {
  concept: string;
  description: string;
  properties: string[];
  domains: Array<{
    domain: string;
    name: string;
    properties: string[];
    keyDifference?: string;
  }>;
}

export const CONCEPT_ISOMORPHISMS: ConceptIsomorphism[] = [
  {
    concept: 'tokenization',
    description: '对连续/结构化输入进行离散化分段，得到上层处理的原子单元',
    properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'],
    domains: [
      { domain: 'NLP', name: 'Token (LLM)',
        properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'],
        keyDifference: 'BPE 统计学习边界，非固定长度' },
      { domain: '分子生物学', name: 'Codon (密码子)',
        properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'],
        keyDifference: '长度固定为 3，遗传密码表硬编码映射' },
      { domain: '分子生物学', name: 'K-mer',
        properties: ['离散化', '原子性', '位置性'],
        keyDifference: '机械滑窗分段，无语义边界' },
      { domain: '语言学', name: 'Phoneme (音位)',
        properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'],
        keyDifference: '从语音而非文字出发' },
      { domain: '语言学', name: 'Morpheme (词素)',
        properties: ['离散化', '原子性', '映射关系', '位置性', '组合性'],
        keyDifference: '意义驱动的自然边界' },
      { domain: '化学', name: 'Functional Group (官能团)',
        properties: ['离散化', '原子性', '映射关系', '词汇表', '组合性'],
        keyDifference: '图结构而非序列' },
      { domain: '化学', name: 'Amino Acid (氨基酸)',
        properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'],
        keyDifference: '天然 token，词汇表=20' },
      { domain: '信号处理', name: 'Sample (采样)',
        properties: ['离散化', '原子性', '位置性'],
        keyDifference: '机械等距分段，无语义' },
      { domain: '信号处理', name: 'Wavelet Coefficient (小波系数)',
        properties: ['映射关系', '位置性', '组合性'],
        keyDifference: '多尺度分层编码' },
      { domain: '视觉', name: 'Patch (图像块)',
        properties: ['离散化', '原子性', '映射关系', '位置性'],
        keyDifference: '机械切割，非语义边界' },
      { domain: '视觉', name: 'Superpixel (超像素)',
        properties: ['离散化', '映射关系', '组合性'],
        keyDifference: '内容驱动的边界' },
      { domain: '认知科学', name: 'Chunk (组块)',
        properties: ['离散化', '原子性', '位置性', '组合性'],
        keyDifference: '认知层面的组块化' },
      { domain: '认知科学', name: 'Concept (概念)',
        properties: ['原子性', '映射关系', '词汇表', '组合性'],
        keyDifference: '概念即思维的 token' },
      { domain: '金融/时序', name: 'Event / Bar (K 线)',
        properties: ['离散化', '原子性', '位置性'],
        keyDifference: '时序上的离散化' },
    ],
  },
  {
    concept: 'change_point_detection',
    description: '在有序数据流中检测结构变化/异常/断点的位置',
    properties: ['有序数据', '局部突变', '连续性中断', '噪声', '一维定位'],
    domains: [
      { domain: '统计学', name: '变点检测', properties: ['有序数据', '局部突变', '连续性中断', '统计显著性'] },
      { domain: '机器学习', name: '异常检测', properties: ['有序数据', '局部突变', '噪声'] },
      { domain: '信号处理', name: '边缘检测', properties: ['有序数据', '局部突变', '连续性中断'] },
      { domain: '金融', name: '结构性断裂', properties: ['有序数据', '局部突变', '统计显著性'] },
      { domain: '质量控制', name: 'CUSUM 控制图', properties: ['有序数据', '局部突变', '累积偏差'] },
      { domain: '计量经济学', name: 'Bai-Perron 检验', properties: ['有序数据', '局部突变', '统计显著性', '多断点'] },
      { domain: '生物信息学', name: 'SV 检测', properties: ['有序数据', '局部突变', '噪声', '连续性中断'] },
      { domain: 'NLP', name: 'TextTiling (话题分割)', properties: ['有序数据', '连续性中断', '局部突变'] },
    ],
  },
  {
    concept: 'resource_allocation_optimization',
    description: '在约束条件下最优分配有限资源',
    properties: ['有限资源', '约束条件', '最优目标', '离散/连续空间'],
    domains: [
      { domain: '运筹学', name: '设施选址问题 (FLP)', properties: ['有限资源', '约束条件', '最优目标', '离散空间'] },
      { domain: '计算机科学', name: '负载均衡', properties: ['有限资源', '约束条件', '最优目标'] },
      { domain: '免疫系统', name: '克隆选择', properties: ['有限资源', '约束条件', '最优目标'] },
      { domain: '生态学', name: '生态位分配', properties: ['有限资源', '约束条件', '最优目标'] },
    ],
  },
  {
    concept: 'dimensionality_reduction',
    description: '从高维数据中提取低维表示，保留关键信息',
    properties: ['高维输入', '低维输出', '信息保留', '线性/非线性映射'],
    domains: [
      { domain: '统计学', name: '主成分分析 (PCA)', properties: ['高维输入', '低维输出', '信息保留', '线性映射'] },
      { domain: '机器学习', name: '自编码器 (Autoencoder)', properties: ['高维输入', '低维输出', '信息保留', '非线性映射'] },
      { domain: '信号处理', name: '正交变换', properties: ['高维输入', '低维输出', '信息保留', '线性映射'] },
      { domain: '金融', name: '因子模型', properties: ['高维输入', '低维输出', '信息保留'] },
    ],
  },
];

export function findIsomorphisms(tags: string[]): ConceptIsomorphism[] {
  const lowerTags = tags.map(t => t.toLowerCase());
  return CONCEPT_ISOMORPHISMS.filter(iso => {
    const conceptMatch = lowerTags.some(t => iso.concept.toLowerCase().includes(t));
    const propertyMatch = iso.domains.some(d =>
      d.properties.some(p => lowerTags.some(t => p.toLowerCase().includes(t) || t.includes(p.toLowerCase())))
    );
    return conceptMatch || propertyMatch;
  });
}
```

- [ ] **Step 2: 验证编译无错误**

```bash
npx tsc --noEmit
```
Expected: 无新错误

- [ ] **Step 3: Commit**

```bash
git add src/core/crossdomain/conceptMap.ts
git commit -m "feat: add cross-domain concept isomorphism map"
```

---

## Phase 2: Core Engine（核心引擎）

### Task 4: ConceptAbstractor

**Files:**
- Create: `src/core/crossdomain/ConceptAbstractor.ts`

- [ ] **Step 1: 创建概念抽象器**

写入 `src/core/crossdomain/ConceptAbstractor.ts`：

```typescript
// src/core/crossdomain/ConceptAbstractor.ts
import { ConceptAbstraction } from '../../types/crossdomain';
import { CONCEPT_ISOMORPHISMS } from './conceptMap';

export class ConceptAbstractor {
  private conceptMapContext: string;

  constructor() {
    // 构建概念映射表的精简上下文，用于 prompt
    this.conceptMapContext = CONCEPT_ISOMORPHISMS.map(iso => {
      const domainSummary = iso.domains
        .slice(0, 6)
        .map(d => `${d.domain}: ${d.name} (${d.properties.slice(0, 3).join(', ')})`)
        .join('; ');
      return `${iso.concept} -> ${domainSummary}`;
    }).join('\n');
  }

  /**
   * 将用户描述的问题抽象为结构化概念标签
   * TODO: AgentEngine 集成后替换为实际 LLM 调用
   */
  abstract(problemDescription: string, hints?: { domain?: string; constraints?: string[]; goal?: string }): ConceptAbstraction {
    // 占位实现，AgentEngine 集成后替换
    return {
      problemStatement: '',
      conceptTags: [],
      structureType: 'custom',
      constraints: [],
    };
  }

  buildSystemPrompt(): string {
    return `你是一个跨领域结构分析专家。你的任务是将用户的技术问题抽象为结构概念标签。

## 跨领域概念映射参考

${this.conceptMapContext}

## 你的任务

1. 理解用户描述的技术问题
2. 将其抽象为结构层面的概念标签（参考上表中的概念）
3. 识别问题的结构类型（优化/分类/检测/预测/压缩/分割/自定义）
4. 识别隐含的约束条件（硬约束 vs 软约束）
5. 输出结构化的问题表征

## 输出格式

输出 JSON：
{
  "problemStatement": "问题的结构化重述",
  "conceptTags": ["tag1", "tag2", ...],
  "structureType": "optimization|classification|detection|prediction|compression|segmentation|custom",
  "constraints": [
    {"name": "约束名", "value": "约束描述", "type": "hard|soft"}
  ]
}`;
  }

  buildUserMessage(problemDescription: string, hints?: { domain?: string; constraints?: string[]; goal?: string }): string {
    let msg = `## 用户问题\n\n${problemDescription}`;
    if (hints?.domain) msg += `\n\n## 所属领域\n${hints.domain}`;
    if (hints?.constraints?.length) msg += `\n\n## 已知约束\n${hints.constraints.map(c => `- ${c}`).join('\n')}`;
    if (hints?.goal) msg += `\n\n## 目标\n${hints.goal}`;
    return msg;
  }
}
```

- [ ] **Step 2: 验证编译无错误**

```bash
npx tsc --noEmit
```
Expected: 无新错误

- [ ] **Step 3: Commit**

```bash
git add src/core/crossdomain/ConceptAbstractor.ts
git commit -m "feat: add ConceptAbstractor for problem abstraction"
```

### Task 5: CrossDomainMatcher

**Files:**
- Create: `src/core/crossdomain/CrossDomainMatcher.ts`

- [ ] **Step 1: 创建跨领域匹配器**

写入 `src/core/crossdomain/CrossDomainMatcher.ts`：

```typescript
// src/core/crossdomain/CrossDomainMatcher.ts
import { CrossDomainCandidate, ReasoningStep } from '../../types/crossdomain';
import { CONCEPT_ISOMORPHISMS, findIsomorphisms } from './conceptMap';

export interface MatchingResult {
  candidates: CrossDomainCandidate[];
  reasoningChain: ReasoningStep[];
}

export class CrossDomainMatcher {
  private conceptMapContext: string;

  constructor() {
    const entries: string[] = [];
    for (const iso of CONCEPT_ISOMORPHISMS) {
      entries.push(`[${iso.concept}] ${iso.description}`);
      for (const d of iso.domains.slice(0, 4)) {
        entries.push(`  -> ${d.domain}/${d.name}: ${d.properties.slice(0, 3).join(', ')}`);
      }
    }
    this.conceptMapContext = entries.join('\n');
  }

  buildSystemPrompt(): string {
    return `你是一个跨领域结构同构发现专家...`;
  }

  buildUserMessage(abstraction: {
    problemStatement: string;
    conceptTags: string[];
    structureType: string;
    constraints: Array<{ name: string; value: string; type: string }>;
  }): string {
    return `## 问题抽象结果\n...`;
  }

  findRelevantIsomorphisms(tags: string[]): import('./conceptMap').ConceptIsomorphism[] {
    return findIsomorphisms(tags);
  }
}
```

（完整代码同原计划，此处省略重复内容）

- [ ] **Step 2: 验证编译无错误**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/core/crossdomain/CrossDomainMatcher.ts
git commit -m "feat: add CrossDomainMatcher"
```

### Task 6: MigrationAssessor

**Files:**
- Create: `src/core/crossdomain/MigrationAssessor.ts`

- [ ] **Step 1: 创建迁移评估器**

写入 `src/core/crossdomain/MigrationAssessor.ts`（完整代码同原计划）。

- [ ] **Step 2: 验证 + Commit**

```bash
npx tsc --noEmit
git add src/core/crossdomain/MigrationAssessor.ts
git commit -m "feat: add MigrationAssessor"
```

### Task 7: ReportGenerator

**Files:**
- Create: `src/core/crossdomain/ReportGenerator.ts`

- [ ] **Step 1: 创建报告生成器**

写入 `src/core/crossdomain/ReportGenerator.ts`（完整代码同原计划）。

- [ ] **Step 2: 验证 + Commit**

```bash
npx tsc --noEmit
git add src/core/crossdomain/ReportGenerator.ts
git commit -m "feat: add ReportGenerator"
```

### Task 8: CrossDomainEngine（编排器）

**Files:**
- Create: `src/core/crossdomain/CrossDomainEngine.ts`

- [ ] **Step 1: 创建引擎编排器**

写入 `src/core/crossdomain/CrossDomainEngine.ts`：

**关键修正点（对比原计划）：**

1. **错误处理**：每个阶段用 try/catch 包裹，通过 progress event 推送错误状态
2. **ProgressTracker 集成**：使用 `ProgressTracker.getInstance().start()/update()/complete()/error()` 追踪分析进度
3. **async generator 桥接**：handler 中用 `for await` 消费 generator，通过 `ctx.notify('progress', ...)` 推送事件

```typescript
// src/core/crossdomain/CrossDomainEngine.ts
import { CrossDomainSession, PipelineProgress, ConceptAbstraction,
         CrossDomainCandidate, ReasoningStep, AnalysisError } from '../../types/crossdomain';
import { ConceptAbstractor } from './ConceptAbstractor';
import { CrossDomainMatcher } from './CrossDomainMatcher';
import { MigrationAssessor } from './MigrationAssessor';
import { ReportGenerator } from './ReportGenerator';
import { CrossDomainStore } from './CrossDomainStore';
import { generateId } from '../../utils/id';
import progressTracker from '../../core/progress/ProgressTracker';

export class CrossDomainEngine {
  private abstractor: ConceptAbstractor;
  private matcher: CrossDomainMatcher;
  private assessor: MigrationAssessor;
  private reporter: ReportGenerator;
  private store: CrossDomainStore;
  private progressCallback?: (progress: PipelineProgress) => void;

  constructor() {
    this.abstractor = new ConceptAbstractor();
    this.matcher = new CrossDomainMatcher();
    this.assessor = new MigrationAssessor();
    this.reporter = new ReportGenerator();
    this.store = CrossDomainStore.getInstance();
  }

  onProgress(callback: (progress: PipelineProgress) => void): void {
    this.progressCallback = callback;
  }

  private emitProgress(phase: PipelineProgress['phase'], data: unknown): void {
    this.progressCallback?.({ sessionId: '', phase, data });
  }

  async createSession(problemDescription: string, hints?: { domain?: string; constraints?: string[]; goal?: string }): Promise<CrossDomainSession> {
    const id = generateId('cds');
    const title = problemDescription.slice(0, 80) + (problemDescription.length > 80 ? '...' : '');
    await this.store.createSession({ id, title, problemDescription, domainHints: hints });
    return {
      id, title, status: 'draft', problemDescription,
      domainHints: hints, createdAt: Date.now(), updatedAt: Date.now(),
    };
  }

  /**
   * 执行完整分析流程 — 返回 async generator
   * handler 层用 for await 消费，每步通过 ctx.notify 推送到前端
   */
  async *runAnalysis(sessionId: string): AsyncGenerator<PipelineProgress, void, unknown> {
    const session = await this.store.getSession(sessionId);
    if (!session) throw new Error(`Session not found: ${sessionId}`);
    await this.store.updateSessionStatus(sessionId, 'analyzing');

    try {
      yield* this.runAbstraction(sessionId, session);
      yield* this.runMatching(sessionId, session);
      yield* this.runAssessment(sessionId);
      yield* this.runReport(sessionId);
    } catch (error) {
      // 分析过程中发生错误，更新 session 状态并推送错误事件
      await this.store.updateSessionStatus(sessionId, 'draft');
      yield {
        sessionId,
        phase: 'report',
        data: {
          status: 'error',
          error: {
            phase: 'unknown',
            message: error instanceof Error ? error.message : String(error),
            recoverable: false,
          },
        },
      };
    }
  }

  private async *runAbstraction(sessionId: string, session: { problemDescription: string; domainHints?: Record<string, unknown> }): AsyncGenerator<PipelineProgress> {
    const progressId = progressTracker.start({ type: 'custom', name: 'cross-domain-abstraction', message: '正在分析问题结构...' });

    try {
      yield { sessionId, phase: 'abstraction', data: { status: 'starting', message: '正在分析问题结构...' } };

      const systemPrompt = this.abstractor.buildSystemPrompt();
      const userMessage = this.abstractor.buildUserMessage(session.problemDescription, session.domainHints);

      const msgId = generateId('msg');
      await this.store.addMessage({
        id: msgId, sessionId, role: 'assistant',
        content: '正在分析问题的结构特征...',
        messageType: 'analysis_progress',
        metadata: { phase: 'abstraction', status: 'in_progress' },
      });

      // TODO: AgentEngine integration
      // const result = await AgentEngine.execute(systemPrompt, userMessage, [zotero_search, web_search]);
      const abstraction = this.abstractor.abstract(session.problemDescription, session.domainHints);

      progressTracker.update(progressId, { message: '概念抽象完成', current: 1, total: 4 });

      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: `概念标签: ${abstraction.conceptTags.join(', ')}。结构类型: ${abstraction.structureType}`,
        messageType: 'concept_abstraction',
        metadata: { abstraction },
      });

      yield { sessionId, phase: 'abstraction', data: { status: 'complete', abstraction } };
    } catch (error) {
      progressTracker.update(progressId, { status: 'failed', message: error instanceof Error ? error.message : String(error) });
      yield { sessionId, phase: 'abstraction', data: { status: 'error', error: { phase: 'abstraction', message: error instanceof Error ? error.message : String(error), recoverable: true } } };
    } finally {
      progressTracker.complete(progressId);
    }
  }

  private async *runMatching(sessionId: string): AsyncGenerator<PipelineProgress> {
    const progressId = progressTracker.start({ type: 'custom', name: 'cross-domain-matching', message: '搜索跨领域同构解法...' });

    try {
      yield { sessionId, phase: 'matching', data: { status: 'starting', message: '搜索跨领域同构解法...' } };

      const messages = await this.store.getMessages(sessionId);
      const abstractionMsg = messages.find(m => m.messageType === 'concept_abstraction');
      if (!abstractionMsg?.metadata?.abstraction) {
        throw new Error('Abstraction not found');
      }
      const abstraction = abstractionMsg.metadata.abstraction as ConceptAbstraction;
      const relevantIsomorphisms = this.matcher.findRelevantIsomorphisms(abstraction.conceptTags);

      progressTracker.update(progressId, { message: `找到 ${relevantIsomorphisms.length} 个相关概念映射` });

      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: `找到 ${relevantIsomorphisms.length} 个相关概念映射，正在搜索跨领域候选方法...`,
        messageType: 'analysis_progress',
        metadata: { phase: 'matching', relevantConcepts: relevantIsomorphisms.map(i => i.concept) },
      });

      // TODO: AgentEngine integration
      const matchingResult: MatchingResult = { candidates: [], reasoningChain: [] };

      progressTracker.update(progressId, { message: `找到 ${matchingResult.candidates.length} 个候选方法`, current: 2, total: 4 });

      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: `找到 ${matchingResult.candidates.length} 个跨领域候选方法。`,
        messageType: 'cross_domain_candidates',
        metadata: { candidates: matchingResult.candidates },
      });

      yield { sessionId, phase: 'matching', data: { status: 'complete', candidates: matchingResult.candidates } };
    } catch (error) {
      progressTracker.update(progressId, { status: 'failed', message: error instanceof Error ? error.message : String(error) });
      yield { sessionId, phase: 'matching', data: { status: 'error', error: { phase: 'matching', message: error instanceof Error ? error.message : String(error), recoverable: true } } };
    } finally {
      progressTracker.complete(progressId);
    }
  }

  private async *runAssessment(sessionId: string): AsyncGenerator<PipelineProgress> {
    const progressId = progressTracker.start({ type: 'custom', name: 'cross-domain-assessment', message: '评估迁移可行性...' });

    try {
      yield { sessionId, phase: 'assessment', data: { status: 'starting', message: '评估迁移可行性...' } };

      const messages = await this.store.getMessages(sessionId);
      const candidatesMsg = messages.find(m => m.messageType === 'cross_domain_candidates');
      if (!candidatesMsg?.metadata?.candidates) {
        yield { sessionId, phase: 'assessment', data: { status: 'skipped', reason: 'no candidates' } };
        progressTracker.complete(progressId);
        return;
      }
      const candidates = candidatesMsg.metadata.candidates as CrossDomainCandidate[];

      // TODO: AgentEngine integration
      const assessed: Array<CrossDomainCandidate & { assessmentNotes: string; feasibilitySummary: string }> =
        candidates.map(c => ({ ...c, assessmentNotes: '待评估', feasibilitySummary: '待评估' }));

      progressTracker.update(progressId, { message: `完成 ${assessed.length} 个候选评估`, current: 3, total: 4 });

      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: `完成 ${assessed.length} 个候选方法的迁移可行性评估。`,
        messageType: 'migration_assessment',
        metadata: { assessments: assessed },
      });

      yield { sessionId, phase: 'assessment', data: { status: 'complete', assessments: assessed } };
    } catch (error) {
      progressTracker.update(progressId, { status: 'failed', message: error instanceof Error ? error.message : String(error) });
      yield { sessionId, phase: 'assessment', data: { status: 'error', error: { phase: 'assessment', message: error instanceof Error ? error.message : String(error), recoverable: true } } };
    } finally {
      progressTracker.complete(progressId);
    }
  }

  private async *runReport(sessionId: string): AsyncGenerator<PipelineProgress> {
    const progressId = progressTracker.start({ type: 'custom', name: 'cross-domain-report', message: '生成分析报告...' });

    try {
      yield { sessionId, phase: 'report', data: { status: 'starting', message: '生成分析报告...' } };

      const messages = await this.store.getMessages(sessionId);
      const abstractionMsg = messages.find(m => m.messageType === 'concept_abstraction');
      const candidatesMsg = messages.find(m => m.messageType === 'cross_domain_candidates');
      const assessmentMsg = messages.find(m => m.messageType === 'migration_assessment');

      if (!abstractionMsg || !candidatesMsg) {
        throw new Error('缺少前置阶段结果');
      }

      const abstraction = abstractionMsg.metadata?.abstraction as ConceptAbstraction;
      let candidates = (candidatesMsg.metadata?.candidates as CrossDomainCandidate[]) ?? [];
      if (assessmentMsg?.metadata?.assessments) {
        candidates = assessmentMsg.metadata.assessments;
      }

      const reasoningChain: ReasoningStep[] = [];
      for (const tag of abstraction.conceptTags) {
        reasoningChain.push({ from: '用户问题', to: tag, relation: '包含概念', explanation: `问题涉及概念: ${tag}`, hop: 0 });
      }

      const report = this.reporter.generate(sessionId, abstraction, candidates, reasoningChain);
      await this.store.saveReport(report);
      await this.store.updateSessionStatus(sessionId, 'completed');

      progressTracker.update(progressId, { message: '报告生成完成', current: 4, total: 4 });

      const summary = this.reporter.generateSummary(report);
      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: summary, messageType: 'analysis_report',
        metadata: { reportId: report.id },
      });

      yield { sessionId, phase: 'report', data: { status: 'complete', report } };
    } catch (error) {
      progressTracker.update(progressId, { status: 'failed', message: error instanceof Error ? error.message : String(error) });
      yield { sessionId, phase: 'report', data: { status: 'error', error: { phase: 'report', message: error instanceof Error ? error.message : String(error), recoverable: false } } };
    } finally {
      progressTracker.complete(progressId);
    }
  }

  async discuss(sessionId: string, userMessage: string): Promise<string> {
    const session = await this.store.getSession(sessionId);
    const report = await this.store.getReport(sessionId);
    if (!session || !report) throw new Error('Session or report not found');

    const reportSummary = new ReportGenerator().generateSummary(report);

    await this.store.addMessage({
      id: generateId('msg'), sessionId, role: 'user',
      content: userMessage, messageType: 'discussion',
    });

    // TODO: AgentEngine integration
    const response = '[讨论回复 - 待接入 AgentEngine]';

    await this.store.addMessage({
      id: generateId('msg'), sessionId, role: 'assistant',
      content: response, messageType: 'discussion',
    });

    return response;
  }
}
```

- [ ] **Step 2: 验证编译无错误**

```bash
npx tsc --noEmit
```
Expected: 无新错误

- [ ] **Step 3: Commit**

```bash
git add src/core/crossdomain/CrossDomainEngine.ts
git commit -m "feat: add CrossDomainEngine orchestrator with progress tracking and error handling"
```

---

## Phase 3: Bridge Integration

### Task 9: Bridge Handlers（修正为现有模式）

**Files:**
- Create: `src/bridge/handlers/crossDomain.ts`
- Modify: `src/bridge/handlers/index.ts`

- [ ] **Step 1: 创建 crossDomain handler，遵循现有 `(ctx, payload)` 模式**

写入 `src/bridge/handlers/crossDomain.ts`：

```typescript
// src/bridge/handlers/crossDomain.ts
import type { BridgeContext } from './BridgeContext';
import { CrossDomainEngine } from '../../core/crossdomain/CrossDomainEngine';
import { generateId } from '../../core/utils/id';

const cdEngine = new CrossDomainEngine();
cdEngine.onProgress((progress) => {
  // 此回调在 handler 内部被 for await 消费时触发
  // 实际事件推送在 handler 中通过 ctx.notify 完成
});

/** Handle crossDomain:createSession */
export async function handleCrossDomainCreateSession(ctx: BridgeContext, payload: any): Promise<void> {
  const [problem, hints] = payload as [string, Record<string, unknown>];
  const session = await cdEngine.createSession(problem, hints);
  ctx.notify('progress', { type: 'cross_domain_session_created', data: session });
}

/** Handle crossDomain:startAnalysis */
export async function handleCrossDomainStartAnalysis(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId] = payload as [string];

  // CLAUDE.md: async handler 必须 setTimeout 包裹，解耦 Promise 拒绝与 Gecko 事件处理器
  setTimeout(async () => {
    try {
      const gen = cdEngine.runAnalysis(sessionId);
      for await (const progress of gen) {
        ctx.notify('progress', { type: 'cross_domain_progress', data: progress });
      }
      ctx.notify('progress', { type: 'cross_domain_complete', data: { sessionId } });
    } catch (error) {
      ctx.notify('progress', {
        type: 'cross_domain_error',
        data: { sessionId, error: error instanceof Error ? error.message : String(error) },
      });
    }
  }, 0);
}

/** Handle crossDomain:sendMessage */
export async function handleCrossDomainSendMessage(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId, content] = payload as [string, string];
  const response = await cdEngine.discuss(sessionId, content);
  ctx.notify('progress', { type: 'cross_domain_message', data: { sessionId, content: response } });
}

/** Handle crossDomain:getSessions */
export async function handleCrossDomainGetSessions(_ctx: BridgeContext, _payload: any): Promise<void> {
  const sessions = await cdEngine.createSession('', {}).then(async () => {
    const store = (cdEngine as unknown as { store: { getSessions: () => Promise<any[]> } }).store;
    return store.getSessions();
  });
  // 直接返回数据给前端
}

/** Handle crossDomain:deleteSession */
export async function handleCrossDomainDeleteSession(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId] = payload as [string];
  const store = (cdEngine as unknown as { store: { deleteSession: (id: string) => Promise<void> } }).store;
  await store.deleteSession(sessionId);
  ctx.notify('progress', { type: 'cross_domain_deleted', data: { sessionId } });
}

/** Handle crossDomain:saveEntity */
export async function handleCrossDomainSaveEntity(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId, candidateId] = payload as [string, string];
  const store = (cdEngine as unknown as { store: { getReport: (id: string) => Promise<any>; createEntity: (e: any) => Promise<void> } }).store;
  const report = await store.getReport(sessionId);
  if (!report) {
    ctx.notify('progress', { type: 'cross_domain_error', data: { error: 'Report not found' } });
    return;
  }
  const candidate = (report.candidates as any[]).find((c: any) => c.id === candidateId);
  if (!candidate) {
    ctx.notify('progress', { type: 'cross_domain_error', data: { error: 'Candidate not found' } });
    return;
  }
  const entityId = generateId('cde');
  await store.createEntity({
    id: entityId, sessionId, name: candidate.name,
    domain: candidate.sourceDomain, type: 'method',
    description: candidate.coreIdea,
    conceptTags: (report.problemStructure as any).conceptTags ?? [],
    relatedDomains: [candidate.sourceDomain],
    references: candidate.references ?? [],
  });
  ctx.notify('progress', { type: 'cross_domain_entity_saved', data: { entityId, candidateId } });
}
```

- [ ] **Step 2: 修改 handlers/index.ts 注册**

在 `src/bridge/handlers/index.ts` 中，import 并注册：

```typescript
// 在 import 区域添加：
import {
  handleCrossDomainCreateSession, handleCrossDomainStartAnalysis,
  handleCrossDomainSendMessage, handleCrossDomainGetSessions,
  handleCrossDomainDeleteSession, handleCrossDomainSaveEntity,
} from './crossDomain';

// 在 buildHandlerMap 返回对象中添加：
crossDomainCreateSession: (p) => handleCrossDomainCreateSession(ctx, p),
crossDomainStartAnalysis: (p) => handleCrossDomainStartAnalysis(ctx, p),
crossDomainSendMessage: (p) => handleCrossDomainSendMessage(ctx, p),
crossDomainGetSessions: (p) => handleCrossDomainGetSessions(ctx, p),
crossDomainDeleteSession: (p) => handleCrossDomainDeleteSession(ctx, p),
crossDomainSaveEntity: (p) => handleCrossDomainSaveEntity(ctx, p),
```

- [ ] **Step 3: 验证编译无错误**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add src/bridge/handlers/crossDomain.ts src/bridge/handlers/index.ts
git commit -m "feat: register crossDomain bridge handlers"
```

### Task 10: LeaderoAPI 扩展

**Files:**
- Modify: `src/bridge/types.ts`
- Modify: `src/bridge/LeaderoAPI.ts`

- [ ] **Step 1: 扩展 LeaderoAPI 接口**

修改 `src/bridge/types.ts`，在 `LeaderoAPI` 接口中添加 `crossDomain` 方法组：

```typescript
// 在 LeaderoAPI 接口中添加：
crossDomain: {
  createSession(problem: string, hints?: Record<string, unknown>): Promise<{
    id: string; title: string; status: string;
    problemDescription: string; domainHints?: Record<string, unknown>;
    createdAt: number; updatedAt: number;
  }>;
  startAnalysis(sessionId: string): Promise<{ started: boolean }>;
  sendMessage(sessionId: string, content: string): Promise<{ content: string }>;
  getSessions(): Promise<Array<{
    id: string; title: string; status: string;
    problemDescription: string; createdAt: number; updatedAt: number;
  }>>;
  getSessionHistory(sessionId: string): Promise<Array<{
    id: string; sessionId: string; role: string; content: string;
    messageType: string; metadata?: Record<string, unknown>; createdAt: number;
  }>>;
  deleteSession(sessionId: string): Promise<{ deleted: boolean }>;
  saveEntity(sessionId: string, candidateId: string): Promise<{ entityId: string }>;
};
```

- [ ] **Step 2: 实现 crossDomain 方法**

修改 `src/bridge/LeaderoAPI.ts`，在 `buildLeaderoAPI` 返回对象中添加 `crossDomain` 实现（使用 `bridgeRequest` 包装 handler 调用）：

```typescript
// 在 buildLeaderoAPI 返回对象中添加：
crossDomain: {
  createSession: (problem: string, hints?: Record<string, unknown>) =>
    bridgeRequest('crossDomainCreateSession', [problem, hints]),
  startAnalysis: (sessionId: string) =>
    bridgeRequest('crossDomainStartAnalysis', [sessionId]),
  sendMessage: (sessionId: string, content: string) =>
    bridgeRequest('crossDomainSendMessage', [sessionId, content]),
  getSessions: () =>
    bridgeRequest('crossDomainGetSessions', []),
  getSessionHistory: (sessionId: string) =>
    bridgeRequest('crossDomainGetSessionHistory', [sessionId]),
  deleteSession: (sessionId: string) =>
    bridgeRequest('crossDomainDeleteSession', [sessionId]),
  saveEntity: (sessionId: string, candidateId: string) =>
    bridgeRequest('crossDomainSaveEntity', [sessionId, candidateId]),
},
```

> ★ Insight ─────────────────────────────────────
> LeaderoAPI 的 crossDomain 方法名与 handler 方法名的映射关系：
> - `crossDomainCreateSession` → `crossDomain:createSession`（camelCase 转换）
> - `crossDomainStartAnalysis` → `crossDomain:startAnalysis`
> 
> 这是因为 `buildHandlerMap` 中的 key 是 camelCase（如 `crossDomainCreateSession`），而前端 `bridgeRequest` 发送的 method name 需要与之匹配。查看 `bridgeRequest` 的实现确认实际的 method name 格式。
> ──────────────────────────────────────────────────

- [ ] **Step 3: 验证编译无错误**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add src/bridge/types.ts src/bridge/LeaderoAPI.ts
git commit -m "feat: extend LeaderoAPI with crossDomain methods"
```

---

## Phase 4: Frontend

### Task 11: Jotai Atoms + useCrossDomain Hook

**Files:**
- Create: `src/react/atoms/crossDomain.ts`
- Create: `src/react/hooks/useCrossDomain.ts`

- [ ] **Step 1: 创建 Jotai atoms**

写入 `src/react/atoms/crossDomain.ts`：

```typescript
// src/react/atoms/crossDomain.ts
import { atom } from 'jotai';

export const cdSessionsAtom = atom<Array<{
  id: string; title: string; status: string;
  problemDescription: string; createdAt: number; updatedAt: number;
}>>([]);

export const cdCurrentSessionIdAtom = atom<string | null>(null);
export const cdMessagesAtom = atom<Array<{
  id: string; sessionId: string; role: string; content: string;
  messageType: string; metadata?: Record<string, unknown>; createdAt: number;
}>>([]);
export const cdReportAtom = atom<Record<string, unknown> | null>(null);
export const cdAnalysisPhaseAtom = atom<'input' | 'analyzing' | 'report' | 'discussion'>('input');
export const cdProgressAtom = atom<{ phase: string; message: string } | null>(null);
export const cdIsAnalyzingAtom = atom(false);
export const cdErrorAtom = atom<{ phase: string; message: string } | null>(null);
```

- [ ] **Step 2: 创建 useCrossDomain hook**

写入 `src/react/hooks/useCrossDomain.ts`：

```typescript
// src/react/hooks/useCrossDomain.ts
import { useCallback, useEffect, useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { api } from '../../utils/bridge';
import {
  cdSessionsAtom, cdCurrentSessionIdAtom, cdMessagesAtom,
  cdReportAtom, cdAnalysisPhaseAtom, cdProgressAtom, cdIsAnalyzingAtom, cdErrorAtom,
} from '../atoms/crossDomain';
import {
  CrossDomainMessage, CrossDomainReport, PipelineProgress, DomainHints, AnalysisError,
} from '../../../types/crossdomain';
import { generateId } from '../../utils/id';

export function useCrossDomain() {
  const [sessions, setSessions] = useAtom(cdSessionsAtom);
  const [currentSessionId, setCurrentSessionId] = useAtom(cdCurrentSessionIdAtom);
  const [messages, setMessages] = useAtom(cdMessagesAtom);
  const [report, setReport] = useAtom(cdReportAtom);
  const [phase, setPhase] = useAtom(cdAnalysisPhaseAtom);
  const [progress, setProgress] = useAtom(cdProgressAtom);
  const [isAnalyzing, setIsAnalyzing] = useAtom(cdIsAnalyzingAtom);
  const [error, setError] = useAtom(cdErrorAtom);

  // Subscribe to progress events from backend
  useEffect(() => {
    const unsubProgress = api.onBackendEvent('cross-domain:progress', (event: PipelineProgress) => {
      setProgress({ phase: event.phase, message: '' });
      const data = event.data as Record<string, unknown>;

      if (data?.status === 'error') {
        const err = data.error as AnalysisError;
        setError({ phase: err.phase, message: err.message });
        setIsAnalyzing(false);
        return;
      }

      if (event.phase === 'abstraction') {
        setPhase('analyzing');
        if (data?.abstraction) {
          setMessages(prev => [...prev, {
            id: generateId('msg'),
            sessionId: event.sessionId,
            role: 'assistant',
            content: `概念标签: ${JSON.stringify((data.abstraction as { conceptTags: string[] }).conceptTags)}`,
            messageType: 'concept_abstraction',
            metadata: { abstraction: data.abstraction },
            createdAt: Date.now(),
          }]);
        }
      } else if (event.phase === 'report' && data?.status === 'complete') {
        setReport(data.report as CrossDomainReport);
        setPhase('report');
        setIsAnalyzing(false);
      }
    });

    const unsubComplete = api.onBackendEvent('cross-domain:complete', () => {
      setIsAnalyzing(false);
    });

    const unsubError = api.onBackendEvent('cross-domain:error', (err: { error: string }) => {
      setError({ phase: 'unknown', message: err.error });
      setIsAnalyzing(false);
    });

    const unsubEntity = api.onBackendEvent('cross-domain:entity-saved', (data: { entityId: string }) => {
      // Update candidate's savedAsEntity flag
      setReport(prev => {
        if (!prev || !prev.candidates) return prev;
        return {
          ...prev,
          candidates: prev.candidates.map((c: any) =>
            c.id === data.candidateId ? { ...c, savedAsEntity: true } : c
          ),
        };
      });
    });

    return () => {
      unsubProgress();
      unsubComplete();
      unsubError();
      unsubEntity();
    };
  }, [setProgress, setPhase, setMessages, setReport, setIsAnalyzing, setError]);

  const loadSessions = useCallback(async () => {
    try {
      const result = await api.crossDomain.getSessions();
      setSessions(result);
    } catch (e) {
      // Error will be surfaced via progress events
    }
  }, [setSessions]);

  const loadSessionHistory = useCallback(async (sessionId: string) => {
    setCurrentSessionId(sessionId);
    setReport(null);
    setPhase('input');
    setError(null);
    try {
      const result = await api.crossDomain.getSessionHistory(sessionId);
      setMessages(result);
    } catch (e) {
      // Error handling
    }
  }, [setCurrentSessionId, setReport, setPhase, setError, setMessages]);

  const createSession = useCallback(async (problem: string, hints?: DomainHints) => {
    setError(null);
    try {
      const session = await api.crossDomain.createSession(problem, hints);
      setSessions(prev => [session, ...prev]);
      setCurrentSessionId(session.id);
      setMessages([]);
      setReport(null);
      setPhase('input');
      return session;
    } catch (e) {
      setError({ phase: 'create', message: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }, [setSessions, setCurrentSessionId, setMessages, setReport, setPhase, setError]);

  const startAnalysis = useCallback(async (sessionId: string) => {
    setError(null);
    setIsAnalyzing(true);
    setPhase('analyzing');
    await api.crossDomain.startAnalysis(sessionId);
  }, [setIsAnalyzing, setPhase, setError]);

  const sendMessage = useCallback(async (content: string) => {
    if (!currentSessionId) return;
    setMessages(prev => [
      ...prev,
      { id: generateId('msg'), sessionId: currentSessionId, role: 'user', content, messageType: 'discussion', createdAt: Date.now() },
    ]);
    try {
      const response = await api.crossDomain.sendMessage(currentSessionId, content);
      setMessages(prev => [
        ...prev,
        { id: generateId('msg'), sessionId: currentSessionId, role: 'assistant', content: response.content, messageType: 'discussion', createdAt: Date.now() },
      ]);
    } catch (e) {
      setError({ phase: 'discussion', message: e instanceof Error ? e.message : String(e) });
    }
  }, [currentSessionId, setMessages, setError]);

  const deleteSession = useCallback(async (sessionId: string) => {
    try {
      await api.crossDomain.deleteSession(sessionId);
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      if (currentSessionId === sessionId) {
        setCurrentSessionId(null);
        setMessages([]);
        setReport(null);
        setPhase('input');
      }
    } catch (e) {
      setError({ phase: 'delete', message: e instanceof Error ? e.message : String(e) });
    }
  }, [setSessions, currentSessionId, setCurrentSessionId, setMessages, setReport, setPhase, setError]);

  const saveEntity = useCallback(async (candidateId: string) => {
    if (!currentSessionId) return null;
    try {
      const result = await api.crossDomain.saveEntity(currentSessionId, candidateId);
      return result.entityId;
    } catch (e) {
      setError({ phase: 'save', message: e instanceof Error ? e.message : String(e) });
      return null;
    }
  }, [currentSessionId, setError]);

  const clearError = useCallback(() => setError(null), [setError]);

  return {
    sessions, currentSessionId, messages, report, phase, progress, isAnalyzing, error,
    loadSessions, loadSessionHistory, createSession, startAnalysis,
    sendMessage, deleteSession, saveEntity, clearError,
  };
}
```

- [ ] **Step 3: 验证编译无错误**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add src/react/atoms/crossDomain.ts src/react/hooks/useCrossDomain.ts
git commit -m "feat: add crossDomain Jotai atoms and useCrossDomain hook"
```

### Task 12: CrossDomainPane 容器 + SessionListPanel

**Files:**
- Create: `src/react/components/CrossDomain/CrossDomainPane.tsx`
- Create: `src/react/components/CrossDomain/SessionListPanel.tsx`

- [ ] **Step 1: 创建 CrossDomainPane 顶层容器**

写入 `src/react/components/CrossDomain/CrossDomainPane.tsx`：

```tsx
// src/react/components/CrossDomain/CrossDomainPane.tsx
import React, { useEffect } from 'react';
import { SessionListPanel } from './SessionListPanel';
import { ProblemInputView } from './ProblemInputView';
import { AnalysisReportView } from './AnalysisReportView';
import { DiscussionView } from './DiscussionView';
import { useCrossDomain } from '../../hooks/useCrossDomain';
import styles from './CrossDomainPane.module.css';

export function CrossDomainPane() {
  const { phase, loadSessions } = useCrossDomain();

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  return (
    <div className={`leadero-root ${styles.cdPane}`}>
      <div className={styles.layout}>
        <div className={styles.sidebar}>
          <SessionListPanel />
        </div>
        <div className={styles.main}>
          {phase === 'input' && <ProblemInputView />}
          {(phase === 'analyzing' || phase === 'report') && <AnalysisReportView />}
          {phase === 'discussion' && <DiscussionView />}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 创建 SessionListPanel**

写入 `src/react/components/CrossDomain/SessionListPanel.tsx`：

```tsx
// src/react/components/CrossDomain/SessionListPanel.tsx
import React from 'react';
import { useCrossDomain } from '../../hooks/useCrossDomain';
import styles from './CrossDomainPane.module.css';

export function SessionListPanel() {
  const { sessions, currentSessionId, loadSessionHistory, deleteSession, createSession } = useCrossDomain();

  const handleNew = async () => {
    await createSession('');
  };

  const handleSelect = (sessionId: string) => {
    loadSessionHistory(sessionId);
  };

  const handleDelete = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    // CLAUDE.md: 破坏性操作必须 confirm
    if (confirm(getString('cd-session-delete-confirm'))) {
      await deleteSession(sessionId);
    }
  };

  return (
    <div className={styles.sessionList}>
      <div className={styles.sessionListHeader}>
        <h3>{getString('cd-title')}</h3>
        <button className={styles.newBtn} onClick={handleNew} title={getString('cd-new-session')}>+</button>
      </div>
      {/* ... rest same as original plan ... */}
    </div>
  );
}
```

- [ ] **Step 3: 验证编译无错误**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add src/react/components/CrossDomain/CrossDomainPane.tsx src/react/components/CrossDomain/SessionListPanel.tsx
git commit -m "feat: add CrossDomainPane and SessionListPanel"
```

### Task 13: ProblemInputView

**Files:**
- Create: `src/react/components/CrossDomain/ProblemInputView.tsx`

- [ ] **Step 1: 创建问题输入视图（所有文本用 FTL key）**

写入 `src/react/components/CrossDomain/ProblemInputView.tsx`，所有用户可见文本通过 `getString()` 获取（在组件函数体内调用，不在模块顶层）。

- [ ] **Step 2: 验证 + Commit**

```bash
npx tsc --noEmit
git add src/react/components/CrossDomain/ProblemInputView.tsx
git commit -m "feat: add ProblemInputView"
```

### Task 14: AnalysisReportView + CandidateCard + ReasoningChain

**Files:**
- Create: `src/react/components/CrossDomain/AnalysisReportView.tsx`
- Create: `src/react/components/CrossDomain/CandidateCard.tsx`
- Create: `src/react/components/CrossDomain/ReasoningChain.tsx`

- [ ] **Step 1: 创建三个组件（所有文本用 FTL key）**

写入三个文件，所有用户可见文本通过 `getString()` 获取。

- [ ] **Step 2: 验证 + Commit**

```bash
npx tsc --noEmit
git add src/react/components/CrossDomain/AnalysisReportView.tsx src/react/components/CrossDomain/CandidateCard.tsx src/react/components/CrossDomain/ReasoningChain.tsx
git commit -m "feat: add AnalysisReportView, CandidateCard, ReasoningChain"
```

### Task 15: DiscussionView

**Files:**
- Create: `src/react/components/CrossDomain/DiscussionView.tsx`

- [ ] **Step 1: 创建讨论视图**

写入 `src/react/components/CrossDomain/DiscussionView.tsx`。

- [ ] **Step 2: 验证 + Commit**

```bash
npx tsc --noEmit
git add src/react/components/CrossDomain/DiscussionView.tsx
git commit -m "feat: add DiscussionView"
```

### Task 16: CSS Module

**Files:**
- Create: `src/react/components/CrossDomain/CrossDomainPane.module.css`

- [ ] **Step 1: 创建 CSS Module（仅使用现有 design tokens）**

写入 `src/react/components/CrossDomain/CrossDomainPane.module.css`：

**关键约束：**
- 所有颜色/间距/字体用 `.leadero-root` scoped CSS 变量
- 只使用已在 `leadero-tokens.css` 或 `discovery-tokens.css` 中定义的变量
- 禁止 `var(--xxx, fallback)` 写法
- 禁止硬编码颜色值（如 `#fff`、`rgb(0,0,0)`）

已确认可用的 tokens 包括：
- `--accent-blue`, `--accent-blue-faint`, `--accent-blue-bg`
- `--accent-green`, `--accent-green-faint`
- `--accent-purple-faint`
- `--fill-primary`, `--fill-faint`
- `--text-primary`, `--text-secondary`, `--text-faint`
- `--space-0-5` 到 `--space-8`
- `--radius-xs` 到 `--radius-xl`
- `--text-3xs` 到 `--text-xl`
- `--icon-xs` 到 `--icon-2xl`
- `--transition-fast`

- [ ] **Step 2: 验证构建产物包含 CSS**

```bash
npm run build 2>&1 | grep -i "cross-domain\|crossdomain\|CrossDomainPane" | head -5
```

- [ ] **Step 3: Commit**

```bash
git add src/react/components/CrossDomain/CrossDomainPane.module.css
git commit -m "feat: add CrossDomainPane CSS module"
```

### Task 17: 注册 CrossDomainPane 到导航

**Files:**
- Modify: `src/react/atoms/sidebar.ts`
- Modify: `src/react/components/Sidebar/ChatSidebar.tsx`
- Modify: `src/react/index.tsx`

- [ ] **Step 1: 添加 sidebar view 模式**

修改 `src/react/atoms/sidebar.ts`，扩展 `sidebarViewAtom`：

```typescript
// 修改 sidebarViewAtom：
export const sidebarViewAtom = atom<'chat' | 'recommend' | 'cross-domain'>('chat');
```

- [ ] **Step 2: 在 ChatSidebar 中添加 CrossDomainPane**

修改 `src/react/components/Sidebar/ChatSidebar.tsx`：

```tsx
// 在 import 区域添加：
import { CrossDomainPane } from '../CrossDomain/CrossDomainPane';

// 在组件渲染逻辑中添加 cross-domain 视图：
{(sidebarView === 'cross-domain') && <CrossDomainPane />}
```

同时添加切换到 cross-domain 视图的入口（可以是侧边栏导航中的一个 tab 或按钮）。

- [ ] **Step 3: 在 index.tsx 中注册 init 消息类型（如需要）**

如果 CrossDomainPane 在 sidebar 模式中运行（复用 ChatSidebar），则不需要新的 init 消息类型。如果作为独立 iframe 运行，需要在 `index.tsx` 的 `onInit` 中添加 `'leadero-cross-domain-init'` 的处理分支。

- [ ] **Step 4: 验证编译无错误**

```bash
npx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add src/react/atoms/sidebar.ts src/react/components/Sidebar/ChatSidebar.tsx src/react/index.tsx
git commit -m "feat: register CrossDomainPane in sidebar navigation"
```

---

## Phase 5: i18n + Polish

### Task 18: i18n Keys

**Files:**
- Modify: `locales/en-US.ftl`
- Modify: `locales/zh-CN.ftl`

- [ ] **Step 1: 添加英文 FTL keys**

在 `locales/en-US.ftl` 末尾添加：

```ftl
# CrossDomain Pane
cd-title = Cross-Domain Discovery
cd-new-session = New Session
cd-no-sessions = No sessions yet
cd-session-delete-confirm = Are you sure you want to delete this session?
cd-phase-input = Problem Input
cd-phase-analyzing = Analyzing...
cd-phase-report = Analysis Report
cd-phase-discussion = Discussion

# ProblemInputView
cd-problem-title = Describe Your Technical Problem
cd-problem-hint = Describe the technical problem you're facing in natural language. AI will analyze its structural features and find isomorphic solutions from other domains.
cd-problem-placeholder = e.g., I need to detect anomalous change points in time series data...
cd-domain-label = Domain (optional)
cd-domain-placeholder = e.g., Bioinformatics, Financial Engineering...
cd-constraints-label = Constraints (optional, one per line)
cd-constraints-placeholder = e.g.,\nRequires real-time processing\nData size under 100MB
cd-goal-label = Goal (optional)
cd-goal-placeholder = e.g., Find a solution 20% more accurate than existing methods
cd-submit-btn = Start Analysis
cd-submit-disabled = Please describe your problem first

# AnalysisReportView
cd-section-problem-structure = Problem Structure
cd-section-candidates = Cross-Domain Candidates ({ $count })
cd-section-reasoning-chain = Reasoning Chain
cd-structure-type = Structure Type: { $type }
cd-concept-tags = Concept Tags
cd-isomorphism-score = Isomorphism: { $score }
cd-migration-score = Feasibility: { $score }/5
cd-implementation-path = Implementation Path: { $path }
cd-risks = Risks: { $risks }
cd-references = References
cd-save-entity = Save as Entity
cd-saved = Saved

# DiscussionView
cd-discussion-title = Discussion
cd-discussion-placeholder = Continue asking about the analysis results...
cd-discussion-send = Send

# Progress
cd-progress-abstraction = Analyzing problem structure...
cd-progress-matching = Searching cross-domain isomorphic solutions...
cd-progress-assessment = Evaluating migration feasibility...
cd-progress-report = Generating analysis report...

# Error
cd-error-title = Analysis Error
cd-error-retry = Retry
cd-error-dismiss = Dismiss
```

- [ ] **Step 2: 添加中文 FTL keys**

在 `locales/zh-CN.ftl` 末尾添加对应的中文翻译。

- [ ] **Step 3: 运行 locale key 生成脚本**

```bash
node scripts/gen-locale-keys.cjs
```

- [ ] **Step 4: 验证编译无错误**

```bash
npx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add locales/en-US.ftl locales/zh-CN.ftl src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "feat: add cross-domain discovery i18n keys"
```

---

## 验证清单

实施完成后，验证以下场景：

1. **创建会话**: 点击新建 → 输入问题 → 提交 → 看到分析进度
2. **流式报告**: 分析完成后 → 看到问题结构 + 候选方法 + 推理链
3. **保存实体**: 点击候选方法的"保存为实体" → 实体持久化到数据库
4. **讨论**: 在讨论区输入追问 → 收到 AI 回复
5. **会话管理**: 左侧列表显示历史会话 → 点击切换 → 删除确认
6. **i18n**: 切换语言后界面文本正确翻译
7. **错误处理**: 分析过程中 LLM 失败 → 前端显示错误消息 + 重试按钮
8. **CSS tokens**: 所有颜色/间距使用 CSS 变量，无硬编码

---

## 未实现（后续迭代）

- AgentEngine 集成（当前为 TODO 占位，需要 Pipeline 的 AgentEngine 支持跨 engine 调用）
- 概念映射表的动态扩展（LLM 发现新映射后自动更新）
- 分析过程中的 WebSearch 工具调用
- 会话导出/分享功能
- 候选方法的交叉比较视图
- 与 Discovery 实体图谱的集成
- 分析进度条（当前只有文本进度，无百分比进度条）
