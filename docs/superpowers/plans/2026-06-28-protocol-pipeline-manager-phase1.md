# Protocol/Pipeline Manager Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Phase 1 MVP — 数据层（5 张表）+ Store + MarkdownPipelineParser + 独立窗口 + CRUD UI，让用户能创建/编辑/管理 Protocol 和 Pipeline。

**Architecture:** 5 张新表（参考 BrainSchema 版本化模式）+ Store（参考 CronStore CRUD）+ markdown source of truth + 独立窗口（参考 Brain）+ React 三栏 UI。现有 PipelineEngine 重命名为 ResearchWorkflowEngine 以避免命名冲突。

**Tech Stack:** TypeScript + React + Zotero XUL + SQLite

**关联 spec:** `docs/superpowers/specs/2026-06-28-protocol-pipeline-manager-design.md`

---

## Scope

本计划仅覆盖 spec 的 **Phase 1 MVP**。Phase 2（AI 辅助）、Phase 3（版本追溯 UI + 执行追踪 + 模板库）、Phase 4（迭代优化）单独写计划。

## File Structure

**新建（数据层）**：
- `src/core/protocol/types.ts` — 类型定义
- `src/core/protocol/ProtocolSchema.ts` — 5 张表 Schema 初始化
- `src/core/protocol/ProtocolStore.ts` — Protocol CRUD
- `src/core/protocol/PipelineStore.ts` — Pipeline CRUD
- `src/core/protocol/ProtocolVersionStore.ts` — Protocol 版本快照
- `src/core/protocol/PipelineVersionStore.ts` — Pipeline 版本快照
- `src/core/protocol/MarkdownPipelineParser.ts` — markdown ↔ steps 双向解析

**新建（UI 层）**：
- `src/ui/pipeline/PipelineWindowManager.ts` — 窗口管理
- `src/ui/pipeline/PipelineWindowBridge.ts` — 继承 BaseWindowBridge
- `src/react/components/Pipeline/PipelineDashboard.tsx` — 主容器
- `src/react/components/Pipeline/Sidebar.tsx` — 左侧导航
- `src/react/components/Pipeline/ProtocolEditor.tsx` — Protocol 结构化表单
- `src/react/components/Pipeline/PipelineEditor.tsx` — markdown 编辑器
- `src/react/components/Pipeline/DetailPanel.tsx` — 右侧详情

**新建（Bridge）**：
- `src/bridge/handlers/protocols.ts` — protocol-* handlers
- `src/bridge/handlers/pipelines.ts` — pipeline-* handlers

**新建（窗口资源）**：
- `addon/content/pipeline/pipelineWindow.xhtml`
- `addon/content/pipeline/pipelineWindow.js`
- `addon/content/pipeline/pipeline.html`

**新建（测试）**：
- `test/protocol-pipeline-crud.spec.js` — 数据层 + Bridge 集成测试

**修改**：
- `src/core/pipeline/PipelineEngine.ts` → 重命名为 `ResearchWorkflowEngine.ts`
- `src/core/pipeline/presets/index.ts` — 更新 import
- `src/modules/menuManager.ts` — 注册 `tools-open-pipeline-manager`
- `src/shortcuts/window.ts` — 添加 `openPipelineManager`
- `src/bridge/handlers/index.ts` — 注册新 handler
- `src/bridge/LeaderoAPI.ts` — 添加 protocol/pipeline 命名空间
- `src/react/index.tsx` — 添加 init 监听
- `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` — i18n
- `typings/i10n.d.ts` — locale key 类型

---

## Task 1: 类型定义

**Files:**
- Create: `src/core/protocol/types.ts`

- [ ] **Step 1: 创建类型文件**

```typescript
// src/core/protocol/types.ts

export type ProtocolCategory = 'experiment' | 'computational' | 'analysis' | 'sop' | 'custom';
export type PipelineCategory = 'experiment' | 'computational' | 'mixed';

export type ProtocolSourceType =
  | 'paper' | 'github' | 'web' | 'document'
  | 'manual' | 'import' | 'fork' | 'text';

export interface ProtocolSource {
  type: ProtocolSourceType;
  itemId?: number;
  url?: string;
  ref?: string;
  filePath?: string;
  fileName?: string;
  attachmentItemId?: number;
  fetchedAt?: number;
  parentProtocolId?: string;
}

export interface ProtocolStep {
  order: number;
  text: string;
  expectedOutcome?: string;
  duration?: string;
  critical?: boolean;
}

export interface Protocol {
  id: string;
  name: string;
  category: ProtocolCategory;
  subcategory?: string;
  purpose?: string;
  parameters: Record<string, any>;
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

export interface PipelineStep {
  id: string;
  order: number;
  protocolId?: string;
  rawText: string;
  parametersOverride?: Record<string, any>;
  branchLabel?: string;
}

export interface Pipeline {
  id: string;
  name: string;
  description?: string;
  category: PipelineCategory;
  markdownSource: string;
  steps: PipelineStep[];
  source: { type: string; itemId?: number; parentPipelineId?: string };
  version: number;
  isPreset: boolean;
  tags: string[];
  executionCount: number;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

export interface ProtocolVersion {
  id: string;
  protocolId: string;
  version: number;
  snapshot: Protocol;
  changeSummary?: string;
  changedBy: 'user' | 'ai-extract' | 'import' | 'fork';
  createdAt: number;
}

export interface PipelineVersion {
  id: string;
  pipelineId: string;
  version: number;
  snapshot: Pipeline;
  changeSummary?: string;
  changedBy: 'user' | 'ai-extract' | 'import' | 'fork';
  createdAt: number;
}

export type ProtocolFilter = {
  category?: ProtocolCategory;
  subcategory?: string;
  tag?: string;
  sourceType?: ProtocolSourceType;
  includeDeleted?: boolean;
};

export type PipelineFilter = {
  category?: PipelineCategory;
  tag?: string;
  includeDeleted?: boolean;
};
```

- [ ] **Step 2: 验证类型编译通过**

Run: `npx tsc --noEmit`
Expected: 无错误（新文件无引用，应该通过）

- [ ] **Step 3: Commit**

```bash
git add src/core/protocol/types.ts
git commit -m " feat(protocol): add Protocol/Pipeline type definitions

定义 Protocol、Pipeline、ProtocolStep、PipelineStep、ProtocolSource、
ProtocolVersion、PipelineVersion 等核心类型，作为 Phase 1 数据层基础。"
```

---

## Task 2: Schema 初始化（5 张表）

**Files:**
- Create: `src/core/protocol/ProtocolSchema.ts`

参考：`src/core/brain/schema.ts` 的版本化模式

- [ ] **Step 1: 创建 Schema 文件**

```typescript
// src/core/protocol/ProtocolSchema.ts

const SCHEMA_VERSION = 1;
const SCHEMA_NAME = 'protocol';

class ProtocolSchema {
  async initialize(): Promise<void> {
    let currentVersion = 0;
    try {
      const versionRows = await Zotero.DB.queryAsync(
        "SELECT version FROM leadero_schema_versions WHERE name = ?",
        [SCHEMA_NAME]
      );
      currentVersion = (versionRows as any[])?.[0]?.version ?? 0;
    } catch {
      currentVersion = 0;
    }

    if (currentVersion >= SCHEMA_VERSION) return;

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_protocols (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          subcategory TEXT,
          purpose TEXT,
          parameters TEXT NOT NULL,
          steps TEXT,
          source_type TEXT NOT NULL,
          source_item_id INTEGER,
          source_url TEXT,
          source_ref TEXT,
          source_file_path TEXT,
          source_file_name TEXT,
          source_attachment_item_id INTEGER,
          source_fetched_at INTEGER,
          parent_protocol_id TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          is_preset INTEGER NOT NULL DEFAULT 0,
          tags TEXT,
          execution_count INTEGER NOT NULL DEFAULT 0,
          last_executed_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          deleted INTEGER NOT NULL DEFAULT 0
        )
      `);
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_protocols_category ON leadero_protocols(category)`
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_protocols_source ON leadero_protocols(source_type, source_item_id)`
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_pipelines (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT,
          category TEXT,
          markdown_source TEXT NOT NULL,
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
        )
      `);
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_pipelines_category ON leadero_pipelines(category)`
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_pipeline_steps (
          id TEXT PRIMARY KEY,
          pipeline_id TEXT NOT NULL,
          step_order INTEGER NOT NULL,
          protocol_id TEXT,
          raw_text TEXT NOT NULL,
          parameters_override TEXT,
          branch_label TEXT,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (pipeline_id) REFERENCES leadero_pipelines(id)
        )
      `);
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_pipeline_steps_pipeline ON leadero_pipeline_steps(pipeline_id, step_order)`
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_protocol_versions (
          id TEXT PRIMARY KEY,
          protocol_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          snapshot TEXT NOT NULL,
          change_summary TEXT,
          changed_by TEXT,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (protocol_id) REFERENCES leadero_protocols(id)
        )
      `);

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_pipeline_versions (
          id TEXT PRIMARY KEY,
          pipeline_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          snapshot TEXT NOT NULL,
          change_summary TEXT,
          changed_by TEXT,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (pipeline_id) REFERENCES leadero_pipelines(id)
        )
      `);

      await Zotero.DB.queryAsync(
        "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
        [SCHEMA_NAME, SCHEMA_VERSION]
      );
    });
  }
}

export default new ProtocolSchema();
```

- [ ] **Step 2: 在主入口注册 Schema 初始化**

Modify: `src/index.ts`（找现有 Schema 初始化位置，参考 brain schema 的注册）

在主入口的初始化序列中添加：
```typescript
import protocolSchema from "./core/protocol/ProtocolSchema";
// ...
await protocolSchema.initialize();
```

（具体位置：参考 `brain schema` 的 `initialize()` 调用点，通常在 `startup()` 或 `initialize()` 函数里）

- [ ] **Step 3: 手动验证**

构建 + 加载插件 + 打开 Zotero 控制台 + 运行：
```javascript
await Zotero.DB.queryAsync("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'leadero_protocol%'")
```
Expected: 返回 5 行（leadero_protocols / leadero_pipelines / leadero_pipeline_steps / leadero_protocol_versions / leadero_pipeline_versions）

- [ ] **Step 4: Commit**

```bash
git add src/core/protocol/ProtocolSchema.ts src/index.ts
git commit -m "feat(protocol): add 5-table schema with versioned initialization

参考 BrainSchema 模式。表：protocols/pipelines/pipeline_steps/protocol_versions/
pipeline_versions。版本化通过 leadero_schema_versions 管理。"
```

---

## Task 3: ProtocolStore + PipelineStore

**Files:**
- Create: `src/core/protocol/ProtocolStore.ts`
- Create: `src/core/protocol/PipelineStore.ts`

参考：`src/core/cron/CronStore.ts` 的 CRUD 模式

- [ ] **Step 1: 创建 ProtocolStore**

```typescript
// src/core/protocol/ProtocolStore.ts

import type { Protocol, ProtocolFilter, ProtocolSource, ProtocolStep } from './types';

function generateId(): string {
  return `protocol_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

interface ProtocolRow {
  id: string;
  name: string;
  category: string;
  subcategory: string | null;
  purpose: string | null;
  parameters: string;
  steps: string | null;
  source_type: string;
  source_item_id: number | null;
  source_url: string | null;
  source_ref: string | null;
  source_file_path: string | null;
  source_file_name: string | null;
  source_attachment_item_id: number | null;
  source_fetched_at: number | null;
  parent_protocol_id: string | null;
  version: number;
  is_preset: number;
  tags: string | null;
  execution_count: number;
  last_executed_at: number | null;
  created_at: number;
  updated_at: number;
  deleted: number;
}

function rowToProtocol(row: ProtocolRow): Protocol {
  return {
    id: row.id,
    name: row.name,
    category: row.category as Protocol['category'],
    subcategory: row.subcategory || undefined,
    purpose: row.purpose || undefined,
    parameters: JSON.parse(row.parameters || '{}'),
    steps: row.steps ? JSON.parse(row.steps) : undefined,
    source: {
      type: row.source_type as ProtocolSource['type'],
      itemId: row.source_item_id || undefined,
      url: row.source_url || undefined,
      ref: row.source_ref || undefined,
      filePath: row.source_file_path || undefined,
      fileName: row.source_file_name || undefined,
      attachmentItemId: row.source_attachment_item_id || undefined,
      fetchedAt: row.source_fetched_at || undefined,
      parentProtocolId: row.parent_protocol_id || undefined,
    },
    version: row.version,
    isPreset: row.is_preset === 1,
    tags: row.tags ? JSON.parse(row.tags) : [],
    executionCount: row.execution_count,
    lastExecutedAt: row.last_executed_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deleted: row.deleted === 1,
  };
}

class ProtocolStoreClass {
  async create(data: {
    name: string;
    category: Protocol['category'];
    subcategory?: string;
    purpose?: string;
    parameters?: Record<string, any>;
    steps?: ProtocolStep[];
    source?: Partial<ProtocolSource>;
    tags?: string[];
    isPreset?: boolean;
  }): Promise<Protocol> {
    const id = generateId();
    const now = Date.now();
    const source: ProtocolSource = {
      type: (data.source?.type as ProtocolSource['type']) || 'manual',
      ...data.source,
    };

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_protocols
          (id, name, category, subcategory, purpose, parameters, steps,
           source_type, source_item_id, source_url, source_ref,
           source_file_path, source_file_name, source_attachment_item_id,
           source_fetched_at, parent_protocol_id,
           version, is_preset, tags, execution_count,
           created_at, updated_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          id, data.name, data.category, data.subcategory || null, data.purpose || null,
          JSON.stringify(data.parameters || {}),
          data.steps ? JSON.stringify(data.steps) : null,
          source.type,
          source.itemId || null,
          source.url || null,
          source.ref || null,
          source.filePath || null,
          source.fileName || null,
          source.attachmentItemId || null,
          source.fetchedAt || null,
          source.parentProtocolId || null,
          1, // version
          data.isPreset ? 1 : 0,
          JSON.stringify(data.tags || []),
          0, // execution_count
          now, now,
        ]
      );
    });

    return (await this.get(id))!;
  }

  async get(id: string): Promise<Protocol | null> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_protocols WHERE id = ?`,
      [id]
    )) as ProtocolRow[];
    return rows.length > 0 ? rowToProtocol(rows[0]) : null;
  }

  async list(filter?: ProtocolFilter): Promise<Protocol[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (!filter?.includeDeleted) {
      conditions.push('deleted = 0');
    }
    if (filter?.category) {
      conditions.push('category = ?');
      params.push(filter.category);
    }
    if (filter?.subcategory) {
      conditions.push('subcategory = ?');
      params.push(filter.subcategory);
    }
    if (filter?.sourceType) {
      conditions.push('source_type = ?');
      params.push(filter.sourceType);
    }
    if (filter?.tag) {
      conditions.push('tags LIKE ?');
      params.push(`%"${filter.tag}"%`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_protocols ${where} ORDER BY updated_at DESC`,
      params
    )) as ProtocolRow[];
    return rows.map(rowToProtocol);
  }

  async update(id: string, changes: Partial<Protocol>, changeSummary?: string): Promise<Protocol | null> {
    const current = await this.get(id);
    if (!current) return null;

    const now = Date.now();
    const newVersion = current.version + 1;
    const updated: Protocol = {
      ...current,
      ...changes,
      id: current.id, // 不变
      version: newVersion,
      updatedAt: now,
    };

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_protocol_versions (id, protocol_id, version, snapshot, change_summary, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `pv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          current.id, current.version,
          JSON.stringify(current), changeSummary || null, 'user', now,
        ]
      );

      await Zotero.DB.queryAsync(
        `UPDATE leadero_protocols SET
          name = ?, category = ?, subcategory = ?, purpose = ?,
          parameters = ?, steps = ?,
          source_type = ?, source_item_id = ?, source_url = ?, source_ref = ?,
          source_file_path = ?, source_file_name = ?, source_attachment_item_id = ?,
          source_fetched_at = ?, parent_protocol_id = ?,
          version = ?, tags = ?, updated_at = ?
         WHERE id = ?`,
        [
          updated.name, updated.category, updated.subcategory || null, updated.purpose || null,
          JSON.stringify(updated.parameters),
          updated.steps ? JSON.stringify(updated.steps) : null,
          updated.source.type,
          updated.source.itemId || null,
          updated.source.url || null,
          updated.source.ref || null,
          updated.source.filePath || null,
          updated.source.fileName || null,
          updated.source.attachmentItemId || null,
          updated.source.fetchedAt || null,
          updated.source.parentProtocolId || null,
          newVersion,
          JSON.stringify(updated.tags),
          now, id,
        ]
      );
    });

    return this.get(id);
  }

  async softDelete(id: string): Promise<boolean> {
    const result = await Zotero.DB.queryAsync(
      `UPDATE leadero_protocols SET deleted = 1, updated_at = ? WHERE id = ? AND deleted = 0`,
      [Date.now(), id]
    );
    return (result as any)?.changes > 0;
  }

  async searchByParameters(query: string): Promise<Protocol[]> {
    // 简单的参数值搜索：扫描 parameters JSON
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_protocols WHERE deleted = 0 AND parameters LIKE ? ORDER BY updated_at DESC`,
      [`%${query}%`]
    )) as ProtocolRow[];
    return rows.map(rowToProtocol);
  }

  async incrementExecution(id: string): Promise<void> {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_protocols SET execution_count = execution_count + 1, last_executed_at = ? WHERE id = ?`,
      [Date.now(), id]
    );
  }
}

export default new ProtocolStoreClass();
```

- [ ] **Step 2: 创建 PipelineStore**

```typescript
// src/core/protocol/PipelineStore.ts

import type { Pipeline, PipelineFilter, PipelineStep } from './types';
import { parseMarkdownToSteps, serializeStepsToMarkdown } from './MarkdownPipelineParser';

function generateId(): string {
  return `pipeline_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

interface PipelineRow {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  markdown_source: string;
  source_type: string | null;
  source_item_id: number | null;
  parent_pipeline_id: string | null;
  version: number;
  is_preset: number;
  tags: string | null;
  execution_count: number;
  created_at: number;
  updated_at: number;
  deleted: number;
}

function rowToPipeline(row: PipelineRow, steps: PipelineStep[]): Pipeline {
  return {
    id: row.id,
    name: row.name,
    description: row.description || undefined,
    category: (row.category as Pipeline['category']) || 'mixed',
    markdownSource: row.markdown_source,
    steps,
    source: {
      type: row.source_type || 'manual',
      itemId: row.source_item_id || undefined,
      parentPipelineId: row.parent_pipeline_id || undefined,
    },
    version: row.version,
    isPreset: row.is_preset === 1,
    tags: row.tags ? JSON.parse(row.tags) : [],
    executionCount: row.execution_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deleted: row.deleted === 1,
  };
}

class PipelineStoreClass {
  async create(data: {
    name: string;
    description?: string;
    category?: Pipeline['category'];
    markdownSource: string;
    tags?: string[];
  }): Promise<Pipeline> {
    const id = generateId();
    const now = Date.now();
    const steps = parseMarkdownToSteps(data.markdownSource, id);

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_pipelines
          (id, name, description, category, markdown_source,
           version, is_preset, tags, execution_count, created_at, updated_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          id, data.name, data.description || null, data.category || 'mixed',
          data.markdownSource,
          1, 0, JSON.stringify(data.tags || []), 0, now, now,
        ]
      );
      await this._insertSteps(id, steps);
    });

    return (await this.get(id))!;
  }

  async get(id: string): Promise<Pipeline | null> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipelines WHERE id = ?`,
      [id]
    )) as PipelineRow[];
    if (rows.length === 0) return null;

    const stepRows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipeline_steps WHERE pipeline_id = ? ORDER BY step_order`,
      [id]
    )) as any[];
    const steps: PipelineStep[] = stepRows.map(r => ({
      id: r.id, order: r.step_order, protocolId: r.protocol_id || undefined,
      rawText: r.raw_text,
      parametersOverride: r.parameters_override ? JSON.parse(r.parameters_override) : undefined,
      branchLabel: r.branch_label || undefined,
    }));

    return rowToPipeline(rows[0], steps);
  }

  async list(filter?: PipelineFilter): Promise<Pipeline[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (!filter?.includeDeleted) conditions.push('deleted = 0');
    if (filter?.category) { conditions.push('category = ?'); params.push(filter.category); }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipelines ${where} ORDER BY updated_at DESC`,
      params
    )) as PipelineRow[];

    const result: Pipeline[] = [];
    for (const row of rows) {
      const stepRows = (await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_pipeline_steps WHERE pipeline_id = ? ORDER BY step_order`,
        [row.id]
      )) as any[];
      const steps: PipelineStep[] = stepRows.map(r => ({
        id: r.id, order: r.step_order, protocolId: r.protocol_id || undefined,
        rawText: r.raw_text,
        parametersOverride: r.parameters_override ? JSON.parse(r.parameters_override) : undefined,
        branchLabel: r.branch_label || undefined,
      }));
      result.push(rowToPipeline(row, steps));
    }
    return result;
  }

  async updateMarkdown(id: string, markdown: string, changeSummary?: string): Promise<Pipeline | null> {
    const current = await this.get(id);
    if (!current) return null;

    const now = Date.now();
    const newVersion = current.version + 1;
    const newSteps = parseMarkdownToSteps(markdown, id);

    await Zotero.DB.executeTransaction(async () => {
      // 版本快照
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_pipeline_versions (id, pipeline_id, version, snapshot, change_summary, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `plv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          current.id, current.version,
          JSON.stringify(current), changeSummary || null, 'user', now,
        ]
      );
      // 更新 markdown
      await Zotero.DB.queryAsync(
        `UPDATE leadero_pipelines SET markdown_source = ?, version = ?, updated_at = ? WHERE id = ?`,
        [markdown, newVersion, now, id]
      );
      // 重建 steps
      await Zotero.DB.queryAsync(`DELETE FROM leadero_pipeline_steps WHERE pipeline_id = ?`, [id]);
      await this._insertSteps(id, newSteps);
    });

    return this.get(id);
  }

  async softDelete(id: string): Promise<boolean> {
    const result = await Zotero.DB.queryAsync(
      `UPDATE leadero_pipelines SET deleted = 1, updated_at = ? WHERE id = ? AND deleted = 0`,
      [Date.now(), id]
    );
    return (result as any)?.changes > 0;
  }

  private async _insertSteps(pipelineId: string, steps: PipelineStep[]): Promise<void> {
    const now = Date.now();
    for (const step of steps) {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_pipeline_steps
          (id, pipeline_id, step_order, protocol_id, raw_text, parameters_override, branch_label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `step_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${step.order}`,
          pipelineId, step.order, step.protocolId || null,
          step.rawText,
          step.parametersOverride ? JSON.stringify(step.parametersOverride) : null,
          step.branchLabel || null,
          now,
        ]
      );
    }
  }
}

export default new PipelineStoreClass();
```

- [ ] **Step 3: 验证编译**

Run: `npx tsc --noEmit`
Expected: 无错误（注意：PipelineStore 引用了 MarkdownPipelineParser，下个 Task 才创建。可暂时注释掉 import 验证）

- [ ] **Step 4: Commit**

```bash
git add src/core/protocol/ProtocolStore.ts src/core/protocol/PipelineStore.ts
git commit -m "feat(protocol): add ProtocolStore and PipelineStore with CRUD

参考 CronStore 模式。Protocol：参数字典 + 步骤 + 软删除 + 版本快照。
Pipeline：markdown 为 source of truth + 步骤重建。"
```

---

## Task 4: MarkdownPipelineParser

**Files:**
- Create: `src/core/protocol/MarkdownPipelineParser.ts`

- [ ] **Step 1: 创建解析器**

```typescript
// src/core/protocol/MarkdownPipelineParser.ts

import type { PipelineStep } from './types';

const STEP_LINE_REGEX = /^\s*(\d+)\.\s+(.+)$/;
const PROTOCOL_REF_REGEX = /@protocol\[([a-zA-Z0-9_-]+)\]/;
const PARAMS_BLOCK_REGEX = /\{([^}]+)\}/;
const SUB_STEP_REGEX = /^\s+-\s+(.+)$/;

export interface ParsedPipeline {
  name: string;
  steps: Omit<PipelineStep, 'id'>[];
  notes: string[];
}

export function parseMarkdownToSteps(markdown: string, _pipelineId: string): PipelineStep[] {
  const parsed = parseMarkdown(markdown);
  return parsed.steps.map((s, idx) => ({
    id: `step_parsed_${idx}_${Math.random().toString(36).slice(2, 8)}`,
    ...s,
  }));
}

export function parseMarkdown(markdown: string): ParsedPipeline {
  const lines = markdown.split('\n');
  let name = '';
  let currentSection: 'unknown' | 'steps' | 'notes' = 'unknown';
  const steps: Array<Omit<PipelineStep, 'id'>> = [];
  const notes: string[] = [];
  let currentStep: (Omit<PipelineStep, 'id'>) | null = null;

  for (const line of lines) {
    // H1 标题 → 名称
    const h1Match = /^#\s+(.+)$/.exec(line);
    if (h1Match) {
      name = h1Match[1].trim();
      continue;
    }

    // H2 标题 → 章节
    const h2Match = /^##\s+(.+)$/.exec(line);
    if (h2Match) {
      const sectionTitle = h2Match[1].trim().toLowerCase();
      if (sectionTitle.includes('步骤') || sectionTitle.includes('step')) {
        currentSection = 'steps';
      } else if (sectionTitle.includes('备注') || sectionTitle.includes('note')) {
        currentSection = 'notes';
        if (currentStep) { steps.push(currentStep); currentStep = null; }
      } else {
        currentSection = 'unknown';
        if (currentStep) { steps.push(currentStep); currentStep = null; }
      }
      continue;
    }

    if (currentSection === 'steps') {
      // 编号步骤
      const stepMatch = STEP_LINE_REGEX.exec(line);
      if (stepMatch) {
        if (currentStep) steps.push(currentStep);
        const order = parseInt(stepMatch[1], 10);
        const rest = stepMatch[2];
        currentStep = parseStepLine(order, rest);
        continue;
      }
      // 子步骤（缩进 -）
      const subMatch = SUB_STEP_REGEX.exec(line);
      if (subMatch && currentStep) {
        currentStep.rawText += `\n  - ${subMatch[1]}`;
        continue;
      }
    }

    if (currentSection === 'notes' && line.trim()) {
      notes.push(line.trim().replace(/^-\s+/, ''));
    }
  }

  if (currentStep) steps.push(currentStep);

  return { name, steps, notes };
}

function parseStepLine(order: number, text: string): Omit<PipelineStep, 'id'> {
  const protocolMatch = PROTOCOL_REF_REGEX.exec(text);
  const paramsMatch = PARAMS_BLOCK_REGEX.exec(text);
  const protocolId = protocolMatch ? protocolMatch[1] : undefined;

  // 清理 rawText：移除 @protocol[id] 和 {params}，保留描述
  let rawText = text;
  if (protocolMatch) {
    rawText = rawText.replace(PROTOCOL_REF_REGEX, `[${protocolId}]`).trim();
  }
  if (paramsMatch) {
    rawText = rawText.replace(PARAMS_BLOCK_REGEX, '').trim();
  }

  let parametersOverride: Record<string, any> | undefined;
  if (paramsMatch) {
    parametersOverride = parseParamsBlock(paramsMatch[1]);
  }

  return {
    order,
    protocolId,
    rawText,
    parametersOverride,
  };
}

function parseParamsBlock(block: string): Record<string, any> {
  // 解析 "key: value, key2: value2" 格式
  const result: Record<string, any> = {};
  const pairs = block.split(',').map(s => s.trim()).filter(Boolean);
  for (const pair of pairs) {
    const colonIdx = pair.indexOf(':');
    if (colonIdx === -1) continue;
    const key = pair.slice(0, colonIdx).trim();
    let value: any = pair.slice(colonIdx + 1).trim();
    // 类型推断
    if (/^-?\d+$/.test(value)) value = parseInt(value, 10);
    else if (/^-?\d+\.\d+$/.test(value)) value = parseFloat(value);
    result[key] = value;
  }
  return result;
}

export function serializeStepsToMarkdown(name: string, steps: PipelineStep[], notes?: string[]): string {
  const lines: string[] = [];
  lines.push(`# ${name}`);
  lines.push('');
  lines.push('## 步骤');
  for (const step of steps) {
    let line = `${step.order}. ${step.rawText}`;
    if (step.protocolId) {
      line = `${step.order}. ${step.rawText.replace(`[${step.protocolId}]`, '')} @protocol[${step.protocolId}]`.replace(/\s+/g, ' ').trim();
    }
    if (step.parametersOverride && Object.keys(step.parametersOverride).length > 0) {
      const paramsStr = Object.entries(step.parametersOverride)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ');
      line += ` {${paramsStr}}`;
    }
    lines.push(line);
  }
  if (notes && notes.length > 0) {
    lines.push('');
    lines.push('## 备注');
    for (const note of notes) {
      lines.push(`- ${note}`);
    }
  }
  return lines.join('\n');
}

export function validateMarkdown(markdown: string): { valid: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const parsed = parseMarkdown(markdown);

  if (!parsed.name) {
    warnings.push('缺少 # 标题（Pipeline 名称）');
  }
  if (parsed.steps.length === 0) {
    warnings.push('没有解析到任何步骤（需要 ## 步骤 + 编号列表）');
  }

  // 检查步骤顺序
  for (let i = 0; i < parsed.steps.length; i++) {
    if (parsed.steps[i].order !== i + 1) {
      warnings.push(`步骤 ${parsed.steps[i].order} 编号不连续（应为 ${i + 1}）`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}
```

- [ ] **Step 2: 验证编译**

Run: `npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 3: Commit**

```bash
git add src/core/protocol/MarkdownPipelineParser.ts
git commit -m "feat(protocol): add MarkdownPipelineParser for markdown↔steps parsing

支持 # 标题/## 步骤/@protocol[id]/{key:value}/子步骤/## 备注。
双向解析（parseMarkdown + serializeStepsToMarkdown）+ 验证。"
```

---

## Task 5: Version Stores

**Files:**
- Create: `src/core/protocol/ProtocolVersionStore.ts`
- Create: `src/core/protocol/PipelineVersionStore.ts`

注意：Task 3 的 `ProtocolStore.update` 已经在 update 时写入版本快照。VersionStore 提供查询/恢复 API。

- [ ] **Step 1: 创建 ProtocolVersionStore**

```typescript
// src/core/protocol/ProtocolVersionStore.ts

import type { ProtocolVersion } from './types';
import ProtocolStore from './ProtocolStore';

class ProtocolVersionStoreClass {
  async list(protocolId: string): Promise<ProtocolVersion[]> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_protocol_versions WHERE protocol_id = ? ORDER BY version DESC`,
      [protocolId]
    )) as any[];
    return rows.map(r => ({
      id: r.id,
      protocolId: r.protocol_id,
      version: r.version,
      snapshot: JSON.parse(r.snapshot),
      changeSummary: r.change_summary || undefined,
      changedBy: r.changed_by,
      createdAt: r.created_at,
    }));
  }

  async restore(protocolId: string, version: number): Promise<boolean> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT snapshot FROM leadero_protocol_versions WHERE protocol_id = ? AND version = ?`,
      [protocolId, version]
    )) as any[];
    if (rows.length === 0) return false;

    const snapshot = JSON.parse(rows[0].snapshot);
    await ProtocolStore.update(protocolId, {
      name: snapshot.name,
      category: snapshot.category,
      subcategory: snapshot.subcategory,
      purpose: snapshot.purpose,
      parameters: snapshot.parameters,
      steps: snapshot.steps,
      source: snapshot.source,
      tags: snapshot.tags,
    }, `恢复到 v${version}`);
    return true;
  }

  async compare(protocolId: string, versionA: number, versionB: number): Promise<{ a: ProtocolVersion | null; b: ProtocolVersion | null }> {
    const list = await this.list(protocolId);
    return {
      a: list.find(v => v.version === versionA) || null,
      b: list.find(v => v.version === versionB) || null,
    };
  }
}

export default new ProtocolVersionStoreClass();
```

- [ ] **Step 2: 创建 PipelineVersionStore**

```typescript
// src/core/protocol/PipelineVersionStore.ts

import type { PipelineVersion } from './types';
import PipelineStore from './PipelineStore';

class PipelineVersionStoreClass {
  async list(pipelineId: string): Promise<PipelineVersion[]> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipeline_versions WHERE pipeline_id = ? ORDER BY version DESC`,
      [pipelineId]
    )) as any[];
    return rows.map(r => ({
      id: r.id,
      pipelineId: r.pipeline_id,
      version: r.version,
      snapshot: JSON.parse(r.snapshot),
      changeSummary: r.change_summary || undefined,
      changedBy: r.changed_by,
      createdAt: r.created_at,
    }));
  }

  async restore(pipelineId: string, version: number): Promise<boolean> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT snapshot FROM leadero_pipeline_versions WHERE pipeline_id = ? AND version = ?`,
      [pipelineId, version]
    )) as any[];
    if (rows.length === 0) return false;

    const snapshot = JSON.parse(rows[0].snapshot);
    await PipelineStore.updateMarkdown(pipelineId, snapshot.markdownSource, `恢复到 v${version}`);
    return true;
  }
}

export default new PipelineVersionStoreClass();
```

- [ ] **Step 3: 验证编译 + Commit**

```bash
git add src/core/protocol/ProtocolVersionStore.ts src/core/protocol/PipelineVersionStore.ts
git commit -m "feat(protocol): add ProtocolVersionStore and PipelineVersionStore

list/restore/compare API。版本快照存 JSON snapshot 列。"
```

---

## Task 6: 重命名 PipelineEngine → ResearchWorkflowEngine

**⚠️ 破坏性改动，需充分回归测试。**

**Files:**
- Modify: `src/core/pipeline/PipelineEngine.ts` → 重命名文件 + 类名
- Modify: `src/core/pipeline/presets/index.ts` 及所有引用 PipelineEngine 的文件

- [ ] **Step 1: 查找所有引用**

Run: `grep -rn "PipelineEngine" src/`
Expected: 列出所有引用 PipelineEngine 的文件（用于逐一更新）

- [ ] **Step 2: 重命名文件**

```bash
git mv src/core/pipeline/PipelineEngine.ts src/core/pipeline/ResearchWorkflowEngine.ts
```

- [ ] **Step 3: 重命名类 + 更新所有 import**

在 `src/core/pipeline/ResearchWorkflowEngine.ts` 中：
- 类 `PipelineEngine` → `ResearchWorkflowEngine`
- 单例方法 `getInstance` 保持

更新所有引用文件（Step 1 找到的）的 import：
- `import { PipelineEngine } from './PipelineEngine'` → `import { ResearchWorkflowEngine } from './ResearchWorkflowEngine'`
- `PipelineEngine.getInstance()` → `ResearchWorkflowEngine.getInstance()`

- [ ] **Step 4: 验证编译**

Run: `npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 5: 回归测试（关键）**

构建插件 + 加载到 Zotero + 测试以下功能正常：
- Deep Research（`/research` 启动）
- Gap Analysis Pipeline
- Citation Trace Pipeline
- Literature Scan Pipeline
- Research Project Pipeline
- Incremental Project Pipeline

每个 Pipeline 至少启动一次，确认能正常运行（不报错、能产出结果）。

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor(pipeline): rename PipelineEngine to ResearchWorkflowEngine

为 Protocol/Pipeline Manager 让出 'Pipeline' 命名。
现有 AI 调研 Pipeline 系统改名为 ResearchWorkflow，避免长期混淆。
保留单例 getInstance API，外部 API 兼容。"
```

---

## Task 7: Protocol Bridge Handlers

**Files:**
- Create: `src/bridge/handlers/protocols.ts`

- [ ] **Step 1: 创建 handler 文件**

```typescript
// src/bridge/handlers/protocols.ts

import type { BridgeContext } from '../types';
import ProtocolStore from '../../core/protocol/ProtocolStore';
import ProtocolVersionStore from '../../core/protocol/ProtocolVersionStore';
import type { ProtocolFilter } from '../../core/protocol/types';

export async function handleProtocolList(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const filter: ProtocolFilter = payload || {};
    const protocols = await ProtocolStore.list(filter);
    ctx.notify('progress', { type: 'protocol_list_result', data: protocols });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.list failed: ${e.message}` });
  }
}

export async function handleProtocolGet(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const protocol = await ProtocolStore.get(payload?.id);
    ctx.notify('progress', { type: 'protocol_get_result', data: protocol });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.get failed: ${e.message}` });
  }
}

export async function handleProtocolCreate(ctx: BridgeContext, payload: any): Promise<void> {
  const { name, category, subcategory, purpose, parameters, steps, source, tags } = payload || {};
  if (!name?.trim() || !category) {
    ctx.notify('progress', { type: 'error', error: 'protocol.create: name 和 category 必填' });
    return;
  }
  try {
    const protocol = await ProtocolStore.create({
      name, category, subcategory, purpose,
      parameters: parameters || {},
      steps: steps || [],
      source: source || { type: 'manual' },
      tags: tags || [],
    });
    ctx.notify('progress', { type: 'protocol_created', data: protocol });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.create failed: ${e.message}` });
  }
}

export async function handleProtocolUpdate(ctx: BridgeContext, payload: any): Promise<void> {
  const { id, changes, changeSummary } = payload || {};
  if (!id) {
    ctx.notify('progress', { type: 'error', error: 'protocol.update: id 必填' });
    return;
  }
  try {
    const updated = await ProtocolStore.update(id, changes || {}, changeSummary);
    ctx.notify('progress', { type: 'protocol_updated', data: updated });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.update failed: ${e.message}` });
  }
}

export async function handleProtocolDelete(ctx: BridgeContext, payload: any): Promise<void> {
  const { id } = payload || {};
  if (!id) {
    ctx.notify('progress', { type: 'error', error: 'protocol.delete: id 必填' });
    return;
  }
  try {
    const success = await ProtocolStore.softDelete(id);
    ctx.notify('progress', { type: 'protocol_deleted', data: { id, success } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.delete failed: ${e.message}` });
  }
}

export async function handleProtocolSearchParams(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const protocols = await ProtocolStore.searchByParameters(payload?.query || '');
    ctx.notify('progress', { type: 'protocol_search_result', data: protocols });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.search failed: ${e.message}` });
  }
}

export async function handleProtocolVersionList(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const versions = await ProtocolVersionStore.list(payload?.id);
    ctx.notify('progress', { type: 'protocol_versions_result', data: versions });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.versions failed: ${e.message}` });
  }
}

export async function handleProtocolVersionRestore(ctx: BridgeContext, payload: any): Promise<void> {
  const { id, version } = payload || {};
  try {
    const success = await ProtocolVersionStore.restore(id, version);
    ctx.notify('progress', { type: 'protocol_restored', data: { id, version, success } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.restore failed: ${e.message}` });
  }
}

export async function handleProtocolRelateToPaper(ctx: BridgeContext, payload: any): Promise<void> {
  const { protocolId, paperItemId } = payload || {};
  if (!protocolId || !paperItemId) {
    ctx.notify('progress', { type: 'error', error: 'protocol.relate: protocolId 和 paperItemId 必填' });
    return;
  }
  try {
    // 创建 Zotero 双向关联
    const relation = `zotero://select/library/items/${paperItemId}`;
    const protocolItem = await Zotero.Items.getAsync(protocolId).catch(() => null);
    // 实际实现：Protocol 不是 Zotero Item，关联存到 ProtocolStore 的 source 字段
    await ProtocolStore.update(protocolId, {
      source: { type: 'paper', itemId: paperItemId },
    }, '关联论文');
    ctx.notify('progress', { type: 'protocol_related', data: { protocolId, paperItemId } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.relate failed: ${e.message}` });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/bridge/handlers/protocols.ts
git commit -m "feat(bridge): add protocol-* handlers (list/get/create/update/delete/search/versions)"
```

---

## Task 8: Pipeline Bridge Handlers

**Files:**
- Create: `src/bridge/handlers/pipelines.ts`

- [ ] **Step 1: 创建 handler 文件**

```typescript
// src/bridge/handlers/pipelines.ts

import type { BridgeContext } from '../types';
import PipelineStore from '../../core/protocol/PipelineStore';
import PipelineVersionStore from '../../core/protocol/PipelineVersionStore';
import { parseMarkdown, serializeStepsToMarkdown, validateMarkdown } from '../../core/protocol/MarkdownPipelineParser';
import type { PipelineFilter } from '../../core/protocol/types';

export async function handlePipelineList(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const filter: PipelineFilter = payload || {};
    const pipelines = await PipelineStore.list(filter);
    ctx.notify('progress', { type: 'pipeline_list_result', data: pipelines });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.list failed: ${e.message}` });
  }
}

export async function handlePipelineGet(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const pipeline = await PipelineStore.get(payload?.id);
    ctx.notify('progress', { type: 'pipeline_get_result', data: pipeline });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.get failed: ${e.message}` });
  }
}

export async function handlePipelineCreate(ctx: BridgeContext, payload: any): Promise<void> {
  const { name, description, category, markdownSource, tags } = payload || {};
  if (!name?.trim() || !markdownSource) {
    ctx.notify('progress', { type: 'error', error: 'pipeline.create: name 和 markdownSource 必填' });
    return;
  }
  try {
    const pipeline = await PipelineStore.create({ name, description, category, markdownSource, tags });
    ctx.notify('progress', { type: 'pipeline_created', data: pipeline });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.create failed: ${e.message}` });
  }
}

export async function handlePipelineUpdate(ctx: BridgeContext, payload: any): Promise<void> {
  const { id, markdown, changeSummary } = payload || {};
  if (!id || !markdown) {
    ctx.notify('progress', { type: 'error', error: 'pipeline.update: id 和 markdown 必填' });
    return;
  }
  try {
    const updated = await PipelineStore.updateMarkdown(id, markdown, changeSummary);
    ctx.notify('progress', { type: 'pipeline_updated', data: updated });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.update failed: ${e.message}` });
  }
}

export async function handlePipelineDelete(ctx: BridgeContext, payload: any): Promise<void> {
  const { id } = payload || {};
  if (!id) {
    ctx.notify('progress', { type: 'error', error: 'pipeline.delete: id 必填' });
    return;
  }
  try {
    const success = await PipelineStore.softDelete(id);
    ctx.notify('progress', { type: 'pipeline_deleted', data: { id, success } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.delete failed: ${e.message}` });
  }
}

export async function handlePipelineParseMarkdown(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const parsed = parseMarkdown(payload?.markdown || '');
    ctx.notify('progress', { type: 'pipeline_parsed', data: parsed });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.parse failed: ${e.message}` });
  }
}

export async function handlePipelineSerialize(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const markdown = serializeStepsToMarkdown(payload?.name || '', payload?.steps || [], payload?.notes);
    ctx.notify('progress', { type: 'pipeline_serialized', data: { markdown } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.serialize failed: ${e.message}` });
  }
}

export async function handlePipelineValidate(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const result = validateMarkdown(payload?.markdown || '');
    ctx.notify('progress', { type: 'pipeline_validated', data: result });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.validate failed: ${e.message}` });
  }
}

export async function handlePipelineVersionList(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const versions = await PipelineVersionStore.list(payload?.id);
    ctx.notify('progress', { type: 'pipeline_versions_result', data: versions });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.versions failed: ${e.message}` });
  }
}

export async function handlePipelineVersionRestore(ctx: BridgeContext, payload: any): Promise<void> {
  const { id, version } = payload || {};
  try {
    const success = await PipelineVersionStore.restore(id, version);
    ctx.notify('progress', { type: 'pipeline_restored', data: { id, version, success } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.restore failed: ${e.message}` });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/bridge/handlers/pipelines.ts
git commit -m "feat(bridge): add pipeline-* handlers (list/get/create/update/delete/parse/serialize/validate/versions)"
```

---

## Task 9: 注册 Bridge Handlers + LeaderoAPI 扩展

**Files:**
- Modify: `src/bridge/handlers/index.ts`
- Modify: `src/bridge/LeaderoAPI.ts`
- Modify: `src/bridge/types.ts`

- [ ] **Step 1: 注册到 buildHandlerMap**

Modify: `src/bridge/handlers/index.ts`

在 import 部分添加：
```typescript
import { handleProtocolList, handleProtocolGet, handleProtocolCreate, handleProtocolUpdate, handleProtocolDelete, handleProtocolSearchParams, handleProtocolVersionList, handleProtocolVersionRestore, handleProtocolRelateToPaper } from './protocols';
import { handlePipelineList, handlePipelineGet, handlePipelineCreate, handlePipelineUpdate, handlePipelineDelete, handlePipelineParseMarkdown, handlePipelineSerialize, handlePipelineValidate, handlePipelineVersionList, handlePipelineVersionRestore } from './pipelines';
```

在 `buildHandlerMap` 返回对象中添加（在现有 handlers 之后）：
```typescript
    // Protocol
    protocolList: (p) => handleProtocolList(ctx, p),
    protocolGet: (p) => handleProtocolGet(ctx, p),
    protocolCreate: (p) => handleProtocolCreate(ctx, p),
    protocolUpdate: (p) => handleProtocolUpdate(ctx, p),
    protocolDelete: (p) => handleProtocolDelete(ctx, p),
    protocolSearchParams: (p) => handleProtocolSearchParams(ctx, p),
    protocolVersionList: (p) => handleProtocolVersionList(ctx, p),
    protocolVersionRestore: (p) => handleProtocolVersionRestore(ctx, p),
    protocolRelateToPaper: (p) => handleProtocolRelateToPaper(ctx, p),
    // Pipeline
    pipelineList: (p) => handlePipelineList(ctx, p),
    pipelineGet: (p) => handlePipelineGet(ctx, p),
    pipelineCreate: (p) => handlePipelineCreate(ctx, p),
    pipelineUpdate: (p) => handlePipelineUpdate(ctx, p),
    pipelineDelete: (p) => handlePipelineDelete(ctx, p),
    pipelineParseMarkdown: (p) => handlePipelineParseMarkdown(ctx, p),
    pipelineSerialize: (p) => handlePipelineSerialize(ctx, p),
    pipelineValidate: (p) => handlePipelineValidate(ctx, p),
    pipelineVersionList: (p) => handlePipelineVersionList(ctx, p),
    pipelineVersionRestore: (p) => handlePipelineVersionRestore(ctx, p),
```

同时更新 `HandlerMap` 类型定义（如果有），添加对应字段。

- [ ] **Step 2: 扩展 LeaderoAPI**

Modify: `src/bridge/LeaderoAPI.ts`

在 `LeaderoAPI` interface 添加：
```typescript
  protocol: {
    list: (filter?: any) => Promise<any[]>;
    get: (id: string) => Promise<any | null>;
    create: (data: any) => Promise<any>;
    update: (id: string, changes: any, changeSummary?: string) => Promise<any | null>;
    delete: (id: string) => Promise<void>;
  };
  pipeline: {
    list: (filter?: any) => Promise<any[]>;
    get: (id: string) => Promise<any | null>;
    create: (data: any) => Promise<any>;
    update: (id: string, markdown: string, changeSummary?: string) => Promise<any | null>;
    delete: (id: string) => Promise<void>;
    parseMarkdown: (markdown: string) => Promise<any>;
    validate: (markdown: string) => Promise<any>;
  };
```

在 `buildLeaderoAPI()` 返回对象中添加：
```typescript
    protocol: {
      list: async (filter?: any) => bridgeCall('protocolList', filter),
      get: async (id: string) => bridgeCall('protocolGet', { id }),
      create: async (data: any) => bridgeCall('protocolCreate', data),
      update: async (id: string, changes: any, changeSummary?: string) =>
        bridgeCall('protocolUpdate', { id, changes, changeSummary }),
      delete: async (id: string) => { await bridgeCall('protocolDelete', { id }); },
    },
    pipeline: {
      list: async (filter?: any) => bridgeCall('pipelineList', filter),
      get: async (id: string) => bridgeCall('pipelineGet', { id }),
      create: async (data: any) => bridgeCall('pipelineCreate', data),
      update: async (id: string, markdown: string, changeSummary?: string) =>
        bridgeCall('pipelineUpdate', { id, markdown, changeSummary }),
      delete: async (id: string) => { await bridgeCall('pipelineDelete', { id }); },
      parseMarkdown: async (markdown: string) => bridgeCall('pipelineParseMarkdown', { markdown }),
      validate: async (markdown: string) => bridgeCall('pipelineValidate', { markdown }),
    },
```

注意：`bridgeCall` 是现有 helper（参考 chat 命名空间的实现方式）。

- [ ] **Step 3: 添加事件类型（如 types.ts 有定义）**

Modify: `src/bridge/types.ts`

在 `BridgeEventType` 添加 protocol_*/pipeline_* 事件类型（如该文件管理事件类型清单）。

- [ ] **Step 4: 验证编译**

Run: `npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 5: Commit**

```bash
git add src/bridge/
git commit -m "feat(bridge): register protocol/pipeline handlers + extend LeaderoAPI

19 个新 handler 注册到 buildHandlerMap。LeaderoAPI 添加 protocol/pipeline
命名空间。"
```

---

## Task 10: PipelineWindowBridge

**Files:**
- Create: `src/ui/pipeline/PipelineWindowBridge.ts`

参考：`src/ui/brain/BrainWindowBridge.ts`

- [ ] **Step 1: 创建 Bridge**

```typescript
// src/ui/pipeline/PipelineWindowBridge.ts

import { BaseWindowBridge } from '../bridge/BaseWindowBridge';
import ProtocolStore from '../../core/protocol/ProtocolStore';
import PipelineStore from '../../core/protocol/PipelineStore';
import ProtocolVersionStore from '../../core/protocol/ProtocolVersionStore';
import PipelineVersionStore from '../../core/protocol/PipelineVersionStore';
import { parseMarkdown, serializeStepsToMarkdown, validateMarkdown } from '../../core/protocol/MarkdownPipelineParser';

export class PipelineWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'pipelineBridge');
  }

  protected async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'protocol.list': {
          result = await ProtocolStore.list(payload);
          break;
        }
        case 'protocol.get': {
          result = await ProtocolStore.get(payload?.id);
          break;
        }
        case 'protocol.create': {
          result = await ProtocolStore.create(payload);
          break;
        }
        case 'protocol.update': {
          result = await ProtocolStore.update(payload?.id, payload?.changes, payload?.changeSummary);
          break;
        }
        case 'protocol.delete': {
          result = await ProtocolStore.softDelete(payload?.id);
          break;
        }
        case 'protocol.search': {
          result = await ProtocolStore.searchByParameters(payload?.query || '');
          break;
        }
        case 'protocol.versions': {
          result = await ProtocolVersionStore.list(payload?.id);
          break;
        }
        case 'protocol.restore': {
          result = await ProtocolVersionStore.restore(payload?.id, payload?.version);
          break;
        }

        case 'pipeline.list': {
          result = await PipelineStore.list(payload);
          break;
        }
        case 'pipeline.get': {
          result = await PipelineStore.get(payload?.id);
          break;
        }
        case 'pipeline.create': {
          result = await PipelineStore.create(payload);
          break;
        }
        case 'pipeline.update': {
          result = await PipelineStore.updateMarkdown(payload?.id, payload?.markdown, payload?.changeSummary);
          break;
        }
        case 'pipeline.delete': {
          result = await PipelineStore.softDelete(payload?.id);
          break;
        }
        case 'pipeline.parseMarkdown': {
          result = parseMarkdown(payload?.markdown || '');
          break;
        }
        case 'pipeline.serialize': {
          result = { markdown: serializeStepsToMarkdown(payload?.name || '', payload?.steps || [], payload?.notes) };
          break;
        }
        case 'pipeline.validate': {
          result = validateMarkdown(payload?.markdown || '');
          break;
        }
        case 'pipeline.versions': {
          result = await PipelineVersionStore.list(payload?.id);
          break;
        }
        case 'pipeline.restore': {
          result = await PipelineVersionStore.restore(payload?.id, payload?.version);
          break;
        }

        case 'locale.getString': {
          // 复用现有 locale 路由（参考 BrainWindowBridge）
          const api = (window as any).LeaderoAPI;
          result = api?.locale?.getString?.(payload?.key, payload?.args);
          break;
        }

        default:
          error = `Unknown pipeline method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/ui/pipeline/PipelineWindowBridge.ts
git commit -m "feat(ui): add PipelineWindowBridge extending BaseWindowBridge

handleRequest 路由 protocol.*/pipeline.* 方法。复用 BaseWindowBridge
的 setTimeout(0) 包装与 sendResponse。"
```

---

## Task 11: PipelineWindowManager + 窗口资源

**Files:**
- Create: `src/ui/pipeline/PipelineWindowManager.ts`
- Create: `addon/content/pipeline/pipelineWindow.xhtml`
- Create: `addon/content/pipeline/pipelineWindow.js`
- Create: `addon/content/pipeline/pipeline.html`

参考：`src/ui/brain/BrainWindowManager.ts` + `addon/content/brain/brainWindow.{xhtml,js,html}`

- [ ] **Step 1: 创建 PipelineWindowManager**

```typescript
// src/ui/pipeline/PipelineWindowManager.ts

import { PipelineWindowBridge } from './PipelineWindowBridge';

class PipelineWindowManagerClass {
  private win: Window | null = null;
  private bridge: PipelineWindowBridge | null = null;

  async openPipeline(): Promise<void> {
    if (this.win && !this.win.closed) {
      if ((this.win as any)._initFailed) {
        try { this.win.close(); } catch (_e) { /* ignore */ }
        this.win = null;
        this.bridge = null;
      } else {
        try {
          this.win.focus();
          return;
        } catch (_e) { /* focus failed — reopen */ }
      }
    }

    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');

    this.bridge = new PipelineWindowBridge();
    const win = mainWindow.openDialog(
      'chrome://leadero/content/pipeline/pipelineWindow.xhtml',
      'leadero-pipeline-window',
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );
    this.win = win;
    this.bridge.initialize(win);

    win.addEventListener('unload', () => {
      this.win = null;
      this.bridge = null;
    }, { once: true });
  }

  closePipeline(): void {
    if (this.win && !this.win.closed) {
      try { this.win.close(); } catch (_e) { /* ignore */ }
    }
    this.win = null;
    this.bridge = null;
  }
}

export default new PipelineWindowManagerClass();
```

- [ ] **Step 2: 创建 XUL 窗口（复制 brainWindow.xhtml 改名）**

`addon/content/pipeline/pipelineWindow.xhtml`：

```xml
<?xml version="1.0"?>
<?xml-stylesheet href="chrome://global/skin/" type="text/css"?>
<?xml-stylesheet href="chrome://zotero/skin/zotero.css" type="text/css"?>
<?xml-stylesheet href="chrome://zotero/skin/overlay.css" type="text/css"?>
<?xml-stylesheet href="chrome://zotero-platform/content/zotero.css" type="text/css"?>
<!DOCTYPE window>
<window
  id="leadero-pipeline-window"
  orient="vertical"
  width="1100"
  height="750"
  minwidth="900"
  data-l10n-id="leadero-pipeline-window"
  persist="screenX screenY width height"
  windowtype="leadero:pipeline"
  xmlns="http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul"
  xmlns:html="http://www.w3.org/1999/xhtml">

  <linkset><html:link rel="localization" href="leadero-addon.ftl"/></linkset>
  <script type="application/javascript" src="chrome://leadero/content/pipeline/pipelineWindow.js"/>

  <html:div id="leadero-pipeline-iframe-container" class="leadero-root"
    style="position:absolute;top:0;left:0;right:0;bottom:0;display:flex;flex-direction:column;overflow:hidden;">
  </html:div>

</window>
```

- [ ] **Step 3: 创建窗口初始化 JS（复制 brainWindow.js 改名）**

`addon/content/pipeline/pipelineWindow.js`：完整复制 `addon/content/brain/brainWindow.js`，做以下替换：
- `__brainBridge` → `__pipelineBridge`
- `leadero-brain-iframe-container` → `leadero-pipeline-iframe-container`
- `leadero-brain-iframe` → `leadero-pipeline-iframe`
- `leadero-brain-init` → `leadero-pipeline-init`
- `leadero-brain-ready` → `leadero-pipeline-ready`
- `brain.html` → `pipeline.html`
- `leadero-brain-window.title` → `leadero-pipeline-window.title`
- 删除 mermaid 相关代码（pipeline 不需要 mermaid）

- [ ] **Step 4: 创建 HTML 入口（复制 brain.html 改名）**

`addon/content/pipeline/pipeline.html`：

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Leadero Protocol/Pipeline Manager</title>
  <style>html,body{margin:0;padding:0;overflow:hidden;}</style>
</head>
<body style="background:var(--material-sidepane);">
  <div id="root" style="position:fixed;top:0;left:0;right:0;bottom:0;background:var(--material-sidepane);"></div>
  <script src="chrome://leadero/content/reactBundle.js"></script>
  <script>
    if (window.parent !== window.self) {
      window.parent.postMessage({ type: 'leadero-pipeline-ready' }, '*');
    }
    if (typeof LeaderoReact === 'undefined') {
      document.getElementById('root').innerHTML =
        '<div style="padding:20px;color:#dc2626;font-family:sans-serif;">' +
        'reactBundle.js failed to execute.</div>';
    }
  </script>
</body>
</html>
```

- [ ] **Step 5: Commit**

```bash
git add src/ui/pipeline/PipelineWindowManager.ts addon/content/pipeline/
git commit -m "feat(ui): add PipelineWindowManager + XUL/JS/HTML window resources

参考 BrainWindowManager 模式。单例窗口 + openDialog + bridge 同步初始化。
onUnload 不 destroy bridge（Gecko 同名窗口机制）。"
```

---

## Task 12: React 组件 - Dashboard + Sidebar

**Files:**
- Create: `src/react/components/Pipeline/PipelineDashboard.tsx`
- Create: `src/react/components/Pipeline/Sidebar.tsx`

- [ ] **Step 1: 创建 Dashboard 主容器**

```tsx
// src/react/components/Pipeline/PipelineDashboard.tsx

import React, { useState, useEffect, useCallback } from 'react';
import Sidebar from './Sidebar';
import ProtocolEditor from './ProtocolEditor';
import PipelineEditor from './PipelineEditor';
import DetailPanel from './DetailPanel';
import { EmptyState } from '../ui/EmptyState';
import { useBridge } from '../../hooks/useBridge';

type SelectionType =
  | { kind: 'protocol'; id: string }
  | { kind: 'pipeline'; id: string }
  | { kind: 'template'; id: string }
  | null;

type SidebarSection = 'protocol' | 'pipeline' | 'template';

export default function PipelineDashboard() {
  const bridge = useBridge();
  const [section, setSection] = useState<SidebarSection>('protocol');
  const [selection, setSelection] = useState<SelectionType>(null);
  const [protocols, setProtocols] = useState<any[]>([]);
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (section === 'protocol') {
        const result = await bridge.call('protocol.list', {});
        setProtocols(result || []);
      } else if (section === 'pipeline') {
        const result = await bridge.call('pipeline.list', {});
        setPipelines(result || []);
      }
    } catch (e: any) {
      setError(e.message || '加载失败');
    } finally {
      setLoading(false);
    }
  }, [bridge, section]);

  useEffect(() => { refresh(); }, [refresh]);

  return (
    <div className="pipeline-dashboard" style={{ display: 'flex', height: '100vh' }}>
      <Sidebar
        section={section}
        onSectionChange={setSection}
        protocols={protocols}
        pipelines={pipelines}
        selection={selection}
        onSelect={setSelection}
        loading={loading}
        onRefresh={refresh}
      />
      <main style={{ flex: 1, padding: '16px', overflow: 'auto', borderLeft: '1px solid var(--fill-quaternary)', borderRight: '1px solid var(--fill-quaternary)' }}>
        {error && <div style={{ color: 'var(--red-500)' }}>{error}</div>}
        {!selection && (
          <EmptyState
            title="选择左侧的 Protocol 或 Pipeline"
            desc="或点击 + 新建"
          />
        )}
        {selection?.kind === 'protocol' && (
          <ProtocolEditor protocolId={selection.id} onSave={refresh} />
        )}
        {selection?.kind === 'pipeline' && (
          <PipelineEditor pipelineId={selection.id} onSave={refresh} />
        )}
      </main>
      <DetailPanel selection={selection} />
    </div>
  );
}
```

- [ ] **Step 2: 创建 Sidebar**

```tsx
// src/react/components/Pipeline/Sidebar.tsx

import React from 'react';
import { EmptyState } from '../ui/EmptyState';

interface SidebarProps {
  section: 'protocol' | 'pipeline' | 'template';
  onSectionChange: (s: 'protocol' | 'pipeline' | 'template') => void;
  protocols: any[];
  pipelines: any[];
  selection: any;
  onSelect: (s: any) => void;
  loading: boolean;
  onRefresh: () => void;
}

export default function Sidebar(props: SidebarProps) {
  const { section, onSectionChange, protocols, pipelines, selection, onSelect, loading, onRefresh } = props;

  const items = section === 'protocol' ? protocols : pipelines;

  const grouped = items.reduce((acc: Record<string, any[]>, item: any) => {
    const key = item.category || 'uncategorized';
    (acc[key] = acc[key] || []).push(item);
    return acc;
  }, {});

  return (
    <aside style={{ width: '240px', borderRight: '1px solid var(--fill-quaternary)', overflow: 'auto', padding: '8px' }}>
      <div style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
        {(['protocol', 'pipeline', 'template'] as const).map(s => (
          <button
            key={s}
            onClick={() => onSectionChange(s)}
            style={{
              flex: 1, padding: '4px 8px',
              background: section === s ? 'var(--fill-secondary)' : 'transparent',
              border: '1px solid var(--fill-quinary)',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            {s === 'protocol' ? 'Protocol' : s === 'pipeline' ? 'Pipeline' : 'Template'}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
        <button onClick={onRefresh} disabled={loading} style={{ flex: 1, fontSize: '11px' }}>
          {loading ? '加载中...' : '刷新'}
        </button>
        <button style={{ flex: 1, fontSize: '11px' }}>+ 新建</button>
      </div>

      {section === 'template' ? (
        <EmptyState title="模板库（Phase 3）" desc="预设模板待实现" />
      ) : items.length === 0 ? (
        <EmptyState title="暂无内容" desc={`点击 + 新建${section === 'protocol' ? ' Protocol' : ' Pipeline'}`} />
      ) : (
        Object.entries(grouped).map(([category, list]) => (
          <div key={category}>
            <div style={{ fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', margin: '8px 0 4px' }}>
              {category}
            </div>
            {list.map((item: any) => (
              <div
                key={item.id}
                onClick={() => onSelect({ kind: section, id: item.id })}
                style={{
                  padding: '6px 8px',
                  cursor: 'pointer',
                  borderRadius: '4px',
                  background: selection?.id === item.id ? 'var(--fill-secondary)' : 'transparent',
                  fontSize: '12px',
                }}
              >
                {item.name}
              </div>
            ))}
          </div>
        ))
      )}
    </aside>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Pipeline/PipelineDashboard.tsx src/react/components/Pipeline/Sidebar.tsx
git commit -m "feat(react): add PipelineDashboard and Sidebar (three-pane shell)"
```

---

## Task 13: React 组件 - ProtocolEditor + DetailPanel

**Files:**
- Create: `src/react/components/Pipeline/ProtocolEditor.tsx`
- Create: `src/react/components/Pipeline/DetailPanel.tsx`

- [ ] **Step 1: 创建 ProtocolEditor**

```tsx
// src/react/components/Pipeline/ProtocolEditor.tsx

import React, { useState, useEffect } from 'react';
import { useBridge } from '../../hooks/useBridge';

interface Props {
  protocolId: string;
  onSave: () => void;
}

export default function ProtocolEditor({ protocolId, onSave }: Props) {
  const bridge = useBridge();
  const [protocol, setProtocol] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    bridge.call('protocol.get', { id: protocolId }).then(p => {
      setProtocol(p);
      setLoading(false);
    });
  }, [bridge, protocolId]);

  const handleFieldChange = (field: string, value: any) => {
    setProtocol((prev: any) => ({ ...prev, [field]: value }));
  };

  const handleParamChange = (key: string, value: any) => {
    setProtocol((prev: any) => ({
      ...prev,
      parameters: { ...prev.parameters, [key]: value },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await bridge.call('protocol.update', {
        id: protocolId,
        changes: {
          name: protocol.name,
          category: protocol.category,
          subcategory: protocol.subcategory,
          purpose: protocol.purpose,
          parameters: protocol.parameters,
          steps: protocol.steps,
          tags: protocol.tags,
        },
        changeSummary: 'UI 编辑',
      });
      onSave();
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div>加载中...</div>;
  if (!protocol) return <div>未找到 Protocol</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <h2 style={{ margin: 0 }}>{protocol.name}</h2>
      <div style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
        <span>v{protocol.version}</span>
        <span>·</span>
        <span>{protocol.category}</span>
        {protocol.subcategory && <span>· {protocol.subcategory}</span>}
        <span>·</span>
        <span>来源: {protocol.source.type}</span>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '11px' }}>名称</span>
        <input
          value={protocol.name}
          onChange={e => handleFieldChange('name', e.target.value)}
          style={{ padding: '4px 8px' }}
        />
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '11px' }}>目的</span>
        <textarea
          value={protocol.purpose || ''}
          onChange={e => handleFieldChange('purpose', e.target.value)}
          rows={2}
          style={{ padding: '4px 8px' }}
        />
      </label>

      <div>
        <div style={{ fontSize: '11px', marginBottom: '4px' }}>参数字典</div>
        <div style={{ border: '1px solid var(--fill-quinary)', borderRadius: '4px', padding: '8px' }}>
          {Object.entries(protocol.parameters || {}).map(([key, value]: [string, any]) => (
            <div key={key} style={{ display: 'flex', gap: '8px', marginBottom: '4px' }}>
              <input
                value={key}
                readOnly
                style={{ flex: 1, padding: '4px 8px', fontSize: '11px' }}
              />
              <input
                value={typeof value === 'object' ? JSON.stringify(value) : String(value)}
                onChange={e => handleParamChange(key, e.target.value)}
                style={{ flex: 2, padding: '4px 8px', fontSize: '11px' }}
              />
            </div>
          ))}
          <button style={{ fontSize: '11px', marginTop: '4px' }}>+ 添加参数</button>
        </div>
      </div>

      <div>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{ padding: '6px 16px', cursor: saving ? 'not-allowed' : 'pointer' }}
        >
          {saving ? '保存中...' : '保存（创建版本快照）'}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 创建 DetailPanel**

```tsx
// src/react/components/Pipeline/DetailPanel.tsx

import React, { useState, useEffect } from 'react';
import { useBridge } from '../../hooks/useBridge';

interface Props {
  selection: { kind: string; id: string } | null;
}

export default function DetailPanel({ selection }: Props) {
  const bridge = useBridge();
  const [item, setItem] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);

  useEffect(() => {
    if (!selection) { setItem(null); setVersions([]); return; }
    const method = selection.kind === 'protocol' ? 'protocol.get' : 'pipeline.get';
    const versionMethod = selection.kind === 'protocol' ? 'protocol.versions' : 'pipeline.versions';
    bridge.call(method, { id: selection.id }).then(setItem);
    bridge.call(versionMethod, { id: selection.id }).then(setVersions);
  }, [bridge, selection]);

  if (!selection || !item) {
    return <aside style={{ width: '280px', padding: '16px', overflow: 'auto' }} />;
  }

  return (
    <aside style={{ width: '280px', padding: '16px', overflow: 'auto', borderLeft: '1px solid var(--fill-quaternary)' }}>
      <h3 style={{ margin: '0 0 8px' }}>详情</h3>
      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
        <div>创建: {new Date(item.createdAt).toLocaleDateString()}</div>
        <div>更新: {new Date(item.updatedAt).toLocaleDateString()}</div>
        <div>执行: {item.executionCount} 次</div>
      </div>

      {selection.kind === 'protocol' && item.parameters && (
        <div style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '11px', marginBottom: '4px' }}>参数</div>
          <pre style={{
            fontSize: '10px', background: 'var(--fill-quinary)',
            padding: '8px', borderRadius: '4px', overflow: 'auto',
          }}>
            {JSON.stringify(item.parameters, null, 2)}
          </pre>
        </div>
      )}

      <div>
        <div style={{ fontSize: '11px', marginBottom: '4px' }}>版本历史</div>
        {versions.length === 0 ? (
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>暂无历史</div>
        ) : (
          versions.map(v => (
            <div key={v.id} style={{ fontSize: '11px', padding: '4px 0', borderBottom: '1px solid var(--fill-quinary)' }}>
              v{v.version} · {new Date(v.createdAt).toLocaleDateString()}
              {v.changeSummary && <div style={{ color: 'var(--text-secondary)' }}>{v.changeSummary}</div>}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Pipeline/ProtocolEditor.tsx src/react/components/Pipeline/DetailPanel.tsx
git commit -m "feat(react): add ProtocolEditor (structured form) and DetailPanel"
```

---

## Task 14: React 组件 - PipelineEditor（markdown + 实时预览）

**Files:**
- Create: `src/react/components/Pipeline/PipelineEditor.tsx`

- [ ] **Step 1: 创建 PipelineEditor**

```tsx
// src/react/components/Pipeline/PipelineEditor.tsx

import React, { useState, useEffect, useRef } from 'react';
import { useBridge } from '../../hooks/useBridge';

interface Props {
  pipelineId: string;
  onSave: () => void;
}

export default function PipelineEditor({ pipelineId, onSave }: Props) {
  const bridge = useBridge();
  const [pipeline, setPipeline] = useState<any>(null);
  const [markdown, setMarkdown] = useState('');
  const [parsed, setParsed] = useState<any>(null);
  const [validation, setValidation] = useState<{ valid: boolean; warnings: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<any>(null);

  useEffect(() => {
    setLoading(true);
    bridge.call('pipeline.get', { id: pipelineId }).then(p => {
      setPipeline(p);
      setMarkdown(p?.markdownSource || '');
      setLoading(false);
    });
  }, [bridge, pipelineId]);

  // debounce 解析
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      if (!markdown) return;
      const parseResult = await bridge.call('pipeline.parseMarkdown', { markdown });
      const validateResult = await bridge.call('pipeline.validate', { markdown });
      setParsed(parseResult);
      setValidation(validateResult);
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [markdown, bridge]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await bridge.call('pipeline.update', {
        id: pipelineId,
        markdown,
        changeSummary: 'UI 编辑',
      });
      onSave();
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div>加载中...</div>;
  if (!pipeline) return <div>未找到 Pipeline</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', height: '100%' }}>
      <h2 style={{ margin: 0 }}>{pipeline.name}</h2>
      <div style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
        <span>v{pipeline.version}</span>
        <span>·</span>
        <span>{pipeline.category}</span>
      </div>

      {validation && validation.warnings.length > 0 && (
        <div style={{
          padding: '6px 8px', background: 'var(--yellow-50)',
          border: '1px solid var(--yellow-200)', borderRadius: '4px',
          fontSize: '11px',
        }}>
          {validation.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}
        </div>
      )}

      <div style={{ display: 'flex', gap: '12px', flex: 1 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: '11px', marginBottom: '4px' }}>Markdown 源</div>
          <textarea
            value={markdown}
            onChange={e => setMarkdown(e.target.value)}
            style={{
              flex: 1, padding: '8px', fontFamily: 'monospace',
              fontSize: '12px', resize: 'none',
              border: '1px solid var(--fill-quinary)', borderRadius: '4px',
            }}
            placeholder="# Pipeline 名称

## 步骤
1. 步骤一 @protocol[protocol-id] {key: value}
2. 步骤二"
          />
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: '11px', marginBottom: '4px' }}>解析预览</div>
          <div style={{
            flex: 1, padding: '8px', overflow: 'auto',
            border: '1px solid var(--fill-quinary)', borderRadius: '4px',
            background: 'var(--fill-quinary)',
          }}>
            {parsed ? (
              <>
                <div style={{ fontWeight: 600, marginBottom: '8px' }}>{parsed.name || '(未命名)'}</div>
                {parsed.steps.map((s: any, i: number) => (
                  <div key={i} style={{ marginBottom: '4px', fontSize: '12px' }}>
                    <strong>{s.order}.</strong> {s.rawText}
                    {s.protocolId && (
                      <span style={{ marginLeft: '8px', color: 'var(--accent-blue)', fontSize: '10px' }}>
                        → {s.protocolId}
                      </span>
                    )}
                    {s.parametersOverride && Object.keys(s.parametersOverride).length > 0 && (
                      <span style={{ marginLeft: '8px', color: 'var(--text-secondary)', fontSize: '10px' }}>
                        {JSON.stringify(s.parametersOverride)}
                      </span>
                    )}
                  </div>
                ))}
                {parsed.notes.length > 0 && (
                  <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {parsed.notes.map((n: string, i: number) => <div key={i}>· {n}</div>)}
                  </div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--text-secondary)' }}>解析中...</div>
            )}
          </div>
        </div>
      </div>

      <div>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{ padding: '6px 16px', cursor: saving ? 'not-allowed' : 'pointer' }}
        >
          {saving ? '保存中...' : '保存（创建版本快照）'}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/react/components/Pipeline/PipelineEditor.tsx
git commit -m "feat(react): add PipelineEditor with markdown + live preview + validation"
```

---

## Task 15: React init 监听 + hooks

**Files:**
- Modify: `src/react/index.tsx`
- Create: `src/react/hooks/useBridge.ts`（如果不存在）

- [ ] **Step 1: 添加 init 监听**

Modify: `src/react/index.tsx`

在 import 部分添加：
```typescript
import PipelineDashboard from './components/Pipeline/PipelineDashboard';
```

在 `onInit` 函数中（参考 brain init 的位置）添加：
```typescript
  // Pipeline Dashboard init
  if (e.data?.type === 'leadero-pipeline-init') {
    mountDashboard(root, store, cleanup, e, 'leadero-pipeline-init',
      <PipelineDashboard />, 'Pipeline Manager failed to render');
    return;
  }
```

- [ ] **Step 2: 检查 useBridge hook 是否存在**

Run: `ls src/react/hooks/useBridge.ts 2>/dev/null && echo "exists" || echo "missing"`

如缺失，创建 `src/react/hooks/useBridge.ts`：

```typescript
// src/react/hooks/useBridge.ts

import { useMemo } from 'react';

interface Bridge {
  call: (method: string, payload?: any) => Promise<any>;
}

class PostMessageBridgeImpl implements Bridge {
  private messageId = 0;

  async call(method: string, payload?: any): Promise<any> {
    const id = ++this.messageId;
    const responsePromise = new Promise<any>((resolve, reject) => {
      const handler = (e: MessageEvent) => {
        if (e.data?.type === 'leadero-res' && e.data?.id === id) {
          window.removeEventListener('message', handler);
          if (e.data.payload?.success) resolve(e.data.payload.data);
          else reject(new Error(e.data.payload?.error || 'unknown'));
        }
      };
      window.addEventListener('message', handler);
      // 超时
      setTimeout(() => {
        window.removeEventListener('message', handler);
        reject(new Error(`${method} timeout`));
      }, 30000);
    });

    window.parent.postMessage({
      type: 'leadero-req',
      id, method, payload,
    }, '*');

    return responsePromise;
  }
}

let bridgeInstance: Bridge | null = null;

export function useBridge(): Bridge {
  if (!bridgeInstance) {
    bridgeInstance = new PostMessageBridgeImpl();
  }
  return useMemo(() => bridgeInstance!, []);
}
```

注意：如果 `src/react/index.tsx` 已有 `PostMessageBridge` 类，应复用而非新建。检查并复用现有实现。

- [ ] **Step 3: 验证编译**

Run: `npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 4: Commit**

```bash
git add src/react/index.tsx src/react/hooks/useBridge.ts
git commit -m "feat(react): add leadero-pipeline-init listener + useBridge hook"
```

---

## Task 16: 菜单注册 + 快捷键

**Files:**
- Modify: `src/modules/menuManager.ts`
- Modify: `src/shortcuts/window.ts`

- [ ] **Step 1: 注册菜单项**

Modify: `src/modules/menuManager.ts`

在 `items` 数组（约第 130-148 行）添加（在 System 分组前）：
```typescript
  // ── Protocol/Pipeline Manager ──
  { id: "open-pipeline-manager", l10n: "tools-open-pipeline-manager", action: "openPipelineManager" },
  { id: "sep-5", type: "separator" },
```

（放在 `sep-4` 之后、`open-cron` 之前，或在 `open-cron` 之后另起一组——参考现有分组风格）

- [ ] **Step 2: 添加快捷键 handler**

Modify: `src/shortcuts/window.ts`

在 import 部分添加：
```typescript
import pipelineWindowManager from "../ui/pipeline/PipelineWindowManager";
```

在 `windowShortcuts` 对象添加：
```typescript
  openPipelineManager: async (_ctx: ShortcutContext) => {
    await pipelineWindowManager.openPipeline();
  },
```

- [ ] **Step 3: 验证编译**

Run: `npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 4: Commit**

```bash
git add src/modules/menuManager.ts src/shortcuts/window.ts
git commit -m "feat(menu): register tools-open-pipeline-manager + shortcut handler"
```

---

## Task 17: i18n 三层同步

**Files:**
- Modify: `addon/locale/en-US/addon.ftl`
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`
- Modify: `typings/i10n.d.ts`

- [ ] **Step 1: en-US ftl**

在 `addon/locale/en-US/addon.ftl` 添加：
```fluent
tools-open-pipeline-manager = Protocol/Pipeline Manager

leadero-pipeline-window =
    .title = Leadero Protocol/Pipeline Manager
```

- [ ] **Step 2: zh-CN ftl**

在 `addon/locale/zh-CN/addon.ftl` 添加：
```fluent
tools-open-pipeline-manager = Protocol/Pipeline 管理器

leadero-pipeline-window =
    .title = Leadero Protocol/Pipeline 管理器
```

- [ ] **Step 3: zh-TW ftl**

在 `addon/locale/zh-TW/addon.ftl` 添加：
```fluent
tools-open-pipeline-manager = Protocol/Pipeline 管理器

leadero-pipeline-window =
    .title = Leadero Protocol/Pipeline 管理器
```

- [ ] **Step 4: i10n.d.ts**

在 `typings/i10n.d.ts` 添加对应 key 类型（参考现有 key 的声明方式）：
```typescript
tools-open-pipeline-manager: string;
leadero-pipeline-window: { title: string };
```

注意：此文件可能由脚本自动生成。运行生成命令（如有）或手动添加。

- [ ] **Step 5: 同步 Bridge LOCALE_KEYS（如有）**

Run: `grep -rn "LOCALE_KEYS" src/bridge/`
找到 LOCALE_KEYS 定义文件，添加 `tools-open-pipeline-manager` 和 `leadero-pipeline-window`。

- [ ] **Step 6: Commit**

```bash
git add addon/locale/ typings/i10n.d.ts
git commit -m "feat(i18n): add tools-open-pipeline-manager and window.title (3-layer sync)

en-US/zh-CN/zh-TW ftl + i10n.d.ts + LOCALE_KEYS。"
```

---

## Task 18: 集成测试（.spec.js）

**Files:**
- Create: `test/protocol-pipeline-crud.spec.js`

参考：`test/note-version-orphan.spec.js` 或其他 .spec.js 的测试模式

- [ ] **Step 1: 创建测试文件**

```javascript
// test/protocol-pipeline-crud.spec.js

// 集成测试：Protocol/Pipeline Manager Phase 1 CRUD
// 在 Zotero 加载插件后运行

const { zotero } = require('./utils/zotero-loader'); // 参考现有测试的加载方式

describe('Protocol/Pipeline Manager Phase 1', () => {
  beforeAll(async () => {
    // 确保 Schema 已初始化
    await zotero.Leadero.ProtocolSchema.initialize();
  });

  describe('Protocol CRUD', () => {
    let protocolId;

    test('create protocol', async () => {
      const protocol = await zotero.Leadero.ProtocolStore.create({
        name: 'Test PCR',
        category: 'experiment',
        subcategory: 'pcr',
        parameters: { cycles: 30, temp: '98°C' },
        steps: [{ order: 1, text: 'Mix reagents' }],
        source: { type: 'manual' },
      });
      protocolId = protocol.id;
      expect(protocol.id).toBeDefined();
      expect(protocol.name).toBe('Test PCR');
      expect(protocol.parameters.cycles).toBe(30);
      expect(protocol.version).toBe(1);
    });

    test('get protocol', async () => {
      const protocol = await zotero.Leadero.ProtocolStore.get(protocolId);
      expect(protocol).not.toBeNull();
      expect(protocol.name).toBe('Test PCR');
    });

    test('list protocols', async () => {
      const list = await zotero.Leadero.ProtocolStore.list({ category: 'experiment' });
      expect(list.length).toBeGreaterThanOrEqual(1);
      expect(list.find(p => p.id === protocolId)).toBeDefined();
    });

    test('update protocol creates version snapshot', async () => {
      const updated = await zotero.Leadero.ProtocolStore.update(
        protocolId,
        { parameters: { cycles: 35 } },
        'bump cycles'
      );
      expect(updated.version).toBe(2);
      expect(updated.parameters.cycles).toBe(35);

      const versions = await zotero.Leadero.ProtocolVersionStore.list(protocolId);
      expect(versions.length).toBe(1);
      expect(versions[0].version).toBe(1);
      expect(versions[0].snapshot.parameters.cycles).toBe(30);
    });

    test('restore version', async () => {
      const success = await zotero.Leadero.ProtocolVersionStore.restore(protocolId, 1);
      expect(success).toBe(true);
      const restored = await zotero.Leadero.ProtocolStore.get(protocolId);
      expect(restored.parameters.cycles).toBe(30);
      expect(restored.version).toBe(3);
    });

    test('soft delete', async () => {
      const success = await zotero.Leadero.ProtocolStore.softDelete(protocolId);
      expect(success).toBe(true);
      const list = await zotero.Leadero.ProtocolStore.list();
      expect(list.find(p => p.id === protocolId)).toBeUndefined();
      const listWithDeleted = await zotero.Leadero.ProtocolStore.list({ includeDeleted: true });
      expect(listWithDeleted.find(p => p.id === protocolId)).toBeDefined();
    });
  });

  describe('Pipeline CRUD + markdown parsing', () => {
    let pipelineId;

    test('create pipeline from markdown', async () => {
      const markdown = `# Test Pipeline

## 步骤
1. Step one @protocol[protocol-001] {cycles: 30}
2. Step two @protocol[protocol-002]
   - sub-step detail

## 备注
- important note`;

      const pipeline = await zotero.Leadero.PipelineStore.create({
        name: 'Test Pipeline',
        markdownSource: markdown,
        category: 'experiment',
      });
      pipelineId = pipeline.id;
      expect(pipeline.steps.length).toBe(2);
      expect(pipeline.steps[0].protocolId).toBe('protocol-001');
      expect(pipeline.steps[0].parametersOverride.cycles).toBe(30);
      expect(pipeline.steps[1].rawText).toContain('sub-step detail');
    });

    test('update markdown rebuilds steps', async () => {
      const newMarkdown = `# Updated Pipeline

## 步骤
1. Only step now`;
      const updated = await zotero.Leadero.PipelineStore.updateMarkdown(pipelineId, newMarkdown);
      expect(updated.version).toBe(2);
      expect(updated.steps.length).toBe(1);
    });

    test('markdown roundtrip', async () => {
      const { serializeStepsToMarkdown, parseMarkdown } = require('../src/core/protocol/MarkdownPipelineParser');
      const original = `# Roundtrip

## 步骤
1. First @protocol[a]
2. Second`;

      const parsed = parseMarkdown(original);
      const serialized = serializeStepsToMarkdown(parsed.name, parsed.steps.map((s, i) => ({
        id: `s${i}`, order: s.order, protocolId: s.protocolId, rawText: s.rawText,
      })), parsed.notes);
      const reparsed = parseMarkdown(serialized);

      expect(reparsed.name).toBe(parsed.name);
      expect(reparsed.steps.length).toBe(parsed.steps.length);
      expect(reparsed.steps[0].protocolId).toBe('a');
    });
  });

  describe('Schema versioning', () => {
    test('schema version persisted', async () => {
      const rows = await Zotero.DB.queryAsync(
        "SELECT version FROM leadero_schema_versions WHERE name = 'protocol'"
      );
      expect(rows[0].version).toBe(1);
    });

    test('re-initialize is idempotent', async () => {
      await zotero.Leadero.ProtocolSchema.initialize();
      await zotero.Leadero.ProtocolSchema.initialize();
      // 不应报错
    });
  });
});
```

- [ ] **Step 2: 运行测试**

Run: `npm test -- protocol-pipeline-crud`
Expected: 全部通过

如果项目用其他测试运行命令（参考 package.json scripts.test），用对应命令。

- [ ] **Step 3: Commit**

```bash
git add test/protocol-pipeline-crud.spec.js
git commit -m "test(protocol): add Phase 1 CRUD + markdown roundtrip + schema integration tests"
```

---

## Task 19: 手动端到端验证

**Files:** 无（手动操作）

- [ ] **Step 1: 构建插件**

Run: `npm run build:react && npm run build`（或项目对应构建命令）
Expected: 构建成功，无 TS 错误

- [ ] **Step 2: 加载插件到 Zotero**

启动 Zotero → 工具 → 附加组件 → 齿轮 → Install Add-on From File → 选择 build 产物

- [ ] **Step 3: 验证菜单项**

Zotero 主窗口 → Tools → Leadero → 应该看到 "Protocol/Pipeline Manager"（或对应 i18n 文本）

- [ ] **Step 4: 验证窗口打开**

点击菜单项 → 应该打开 1100×750 的窗口，显示三栏布局（Sidebar + 编辑区 + DetailPanel）

- [ ] **Step 5: 验证 Protocol CRUD**

- 点击 [+ 新建] → 创建 Protocol（名称、类别、参数）
- 应该出现在左侧列表
- 点击编辑 → 修改参数 → 保存
- 详情面板显示版本历史

- [ ] **Step 6: 验证 Pipeline markdown**

- 创建新 Pipeline
- 在 markdown 编辑器输入：
  ```
  # 我的 Pipeline

  ## 步骤
  1. 第一步 @protocol[xxx] {key: value}
  2. 第二步
  ```
- 右侧预览实时更新（300ms debounce）
- 保存 → 版本号递增

- [ ] **Step 7: 验证回归（关键）**

之前可用的功能必须仍然正常：
- Deep Research（`/research`）
- Gap Analysis
- Citation Trace
- 所有聊天功能
- Brain / Discovery / Usage 等其他独立窗口

- [ ] **Step 8: Commit（如有修复）**

如果回归测试发现问题，修复后单独 commit。

---

## Task 20: Phase 1 收尾 commit（如有遗漏）

- [ ] **Step 1: 全量 tsc 检查**

Run: `npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 2: git status 检查**

Run: `git status`
Expected: 无未提交文件（所有改动已分 task commit）

- [ ] **Step 3: 更新 memory（如有需要）**

如果实施过程中有重要的踩坑点/架构决策，记录到 `memory/bug-history.md` 或 `memory/zotero-details.md`。

---

## Self-Review Checklist

完成所有任务后，对照 spec 的 Phase 1 验收标准：

- [ ] **数据层**：5 张表创建成功，版本化机制工作
- [ ] **CRUD**：Protocol 和 Pipeline 都能创建/读取/更新/删除（软删除）
- [ ] **版本追溯**：每次 update 自动创建快照，可恢复
- [ ] **markdown 双向同步**：编辑 markdown → 解析 steps；steps 变更 → 序列化 markdown
- [ ] **独立窗口**：菜单项打开窗口，三栏布局正常
- [ ] **i18n 三层同步**：菜单项和窗口标题在 en-US/zh-CN/zh-TW 都正确显示
- [ ] **重命名回归**：Deep Research / Gap Analysis / Citation Trace 等全部正常
- [ ] **集成测试通过**：test/protocol-pipeline-crud.spec.js 全绿

## Phase 1 不在范围（留给后续 Phase）

- AI 辅助（从论文/GitHub/web/document 提取 Protocol）→ Phase 2
- 版本对比 UI / 执行追踪 checklist / Template Library → Phase 3
- 协议审查 / Soul 路由 / 统计仪表盘 → Phase 2/3/4
