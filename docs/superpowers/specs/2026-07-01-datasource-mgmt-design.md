# 文献质量数据源管理（CRUD + 导入导出 + Agent）设计

**日期**：2026-07-01
**状态**：Draft → 待用户审阅
**作者**：Claude（brainstorming 协作产出）

---

## 1. 背景与目标

### 1.1 现状

Leadero 内置四个文献质量数据源，存储在 SQLite，启动时从 `addon/data/*.json` 全量灌入：

| 数据源 | 表 | 现有 API |
|---|---|---|
| JCR 影响因子 | `leadero_impact_factors` | `initialize / lookup / batchLookupQuartiles / importData(全量) / getLatestYear / getCount` |
| CASS 分区 | `leadero_cass_quartiles` | 同上 |
| Bealls 掠夺名单 | `leadero_bealls_{journals,publishers,metrics}` | `initialize / checkItem / isPredatory / getStats / importData / getCounts` |
| 期刊预警 | `leadero_journal_warnings` | `initialize / lookup / isWarning / batchLookupWarnings / getCount / importData` |

**缺失能力**：
- 单条 `insert / update / delete`
- `clear` / `exportData`
- `dryRun`（冲突检测）
- 审计日志 + 快照回滚
- 运行时文件解析（CSV / JSON）
- 用户对话式 / 文件式触发更新
- 领域专属 Agent

### 1.2 目标

为四个数据源提供：
1. **Store 层**：完整 CRUD + 导入导出 + 冲突检测 + 审计/快照
2. **Agent**：`datasource-manager` preset sub-agent，独占写入工具
3. **文件输入**：用户可通过对话或上传 CSV/JSON/TXT 触发导入
4. **安全机制**：智能审批（基于冲突检测）+ 不可豁免操作 + AI 校验

### 1.3 非目标（明确排除）

- 设置面板任何 UI（用户确认不需要）
- xlsx 解析（运行时无库，引导用户转 CSV）
- 跨会话 planToken 持久化（接受丢失，重新 plan）
- "永久豁免" 审批级别
- 自动从外部源同步（用户主动触发才工作）
- 多用户协作/权限

---

## 2. 总体架构

### 2.1 数据流

```
用户（聊天 / 拖文件 / 粘贴路径）
     │
     │  attachments: [{ type: 'file-path', path, name, size }]
     ▼
┌─────────────────────────────────────┐
│ 主 AgentEngine                       │
│ 工具白名单含：jcr-query / cass-query │
│ / bealls-query / warning-query       │
│ + agent (派发子 agent)               │
└─────────────────────────────────────┘
     │  用户说"导入这个 CSV 到 JCR"
     │  主 Agent 自动通过 agent 工具派发
     ▼
┌─────────────────────────────────────┐
│ datasource-manager (preset sub-agent)│
│ 独占工具：                            │
│  - read-file(path) → content          │
│  - parse-csv(path) → rows[]           │
│  - parse-json(path) → data            │
│  - validate-data(target, rows)        │
│  - jcr/cass/bealls/warning-insert     │
│  - jcr/cass/bealls/warning-update     │
│  - jcr/cass/bealls/warning-delete     │
│  - jcr/cass/bealls/warning-clear      │
│  - jcr/cass/bealls/warning-export     │
│  - jcr/cass/bealls/warning-dry-run    │
│  - list-audit-log / restore-snapshot  │
│ ─────────────────────────────────── │
│ 强制审批 + 审计 + 快照                 │
└─────────────────────────────────────┘
     │
     ▼
┌─────────────────────────────────────┐
│ Store 层（P2 补齐）                  │
│ JCR/CASS/Bealls/WarningStore         │
│ + insert/update/delete/clear/export  │
│ + 通用工具：batchImport/batchLookup  │
└─────────────────────────────────────┘
     │
     ▼
SQLite:
  leadero_impact_factors / cass_quartiles / bealls_* / journal_warnings
  leadero_audit_log（新增）
  leadero_datasource_snapshots（新增）
```

### 2.2 实施阶段

| 阶段 | 子项目 | 依赖 | 可独立交付 |
|---|---|---|---|
| 1 | Store CRUD + 审计/快照 schema | 无 | ✅ |
| 2 | 文件路径 + parse 工具 | 无（可与阶段 1 并行） | ✅ |
| 3 | datasource-manager agent | 阶段 1 + 阶段 2 | ✅ |

---

## 3. 智能审批矩阵

### 3.1 冲突检测维度

| 数据源 | 业务键 | "新旧"判定维度 |
|---|---|---|
| JCR | `(issn)` 或 `(journal_name)` | `jcr_year` |
| CASS | `(issn)` 或 `(journal_name)` | `cass_year` |
| Warning | `(journal_name)` | `warning_year` |
| Bealls | `(journal_name, category)` / `(publisher_name)` / `(metric_name)` | 无 year（同 key 即"相同"） |

### 3.2 冲突分类 + 默认动作

| 操作 | 检测结果 | 默认动作 |
|---|---|---|
| `insert` 单条 | key 不存在 | 静默执行 |
| `insert` 单条 | key 已存在（隐式 update） | 转 update 流程 |
| `update` 单条 | 内容完全相同（no-op） | 静默跳过 + 返回 "0 rows affected" |
| `update` 单条 | key 存在，内容不同 | 审批（可豁免，见下） |
| `update` 单条 | 较旧年度覆盖较新年度（如 2024 → 已有 2025） | 强烈警告 + 强制单次审批（不可豁免） |
| `delete` 单条 | key 存在 | 审批（可豁免） |
| `delete` 单条 | key 不存在 | 静默跳过 |
| `clear` 单表 | 任意 | 强制审批，不可豁免 |
| `clear-all`（Bealls 专用） | 任意 | 强烈警告 + 强制单次审批 |
| `import` 批量 | mixed | 审批前返回 dryRun 报告：`新增 X / 更新 Y / 跳过 Z / 较旧警告 W` |

### 3.3 豁免级别

```
[ ] 仅本次
[ ] 本会话内：该数据源的 update 操作都允许
[ ] 本会话内：该数据源的 update + delete 都允许（clear / clear-all 仍审批）
```

- 不提供"永久豁免"
- session 级豁免随 agent 会话结束自动失效
- `clear` / `clear-all` / 较旧年度覆盖 永远不可豁免

---

## 4. 工作流

### 4.1 工作流 A：单条 insert / update / delete

```
agent 调用写入工具
   ↓
dryRun 冲突检测（工具内自动）
   ↓
按审批矩阵处理（静默 / 审批 / 强烈警告）
   ↓
执行 + 写审计日志 + 存快照（同一事务内）
```

### 4.2 工作流 B：import from file（CSV / JSON / TXT）

```
1. parse-csv(path) → rawRows[]
   ↓
2. validate-data 工具（确定性校验，非 LLM 推理）
   ↓ 输出 4 桶：
   ├─ valid[]          直接通过
   ├─ autoFixed[]      自动修复（无需确认）
   ├─ needConfirm[]    需用户确认的修复
   └─ rejected[]       必须丢弃
   ↓
3. 若 needConfirm 非空 → 用户逐项确认（或批量选择策略）
   ↓
4. 合并 valid + autoFixed + 确认后的 needConfirm → cleanedRows
   ↓
5. dryRun 冲突检测（基于 cleanedRows）
   ↓
6. 按审批矩阵处理
   ↓
7. 执行 + 写审计日志 + 存快照（同一事务内）
```

### 4.3 AI 校验维度

| 维度 | 检查内容 | 示例 |
|---|---|---|
| Schema 一致 | 列名/列数与目标表匹配 | "刊物名" → `journal_name` 映射 |
| 字段类型 | 数字字段是数字、年份合法 | `"3.5*"` → `3.5` |
| 格式归一化 | ISSN/EISSN 标准化 | `"ISSN 1234-5678"` → `"12345678"` |
| 必填字段 | journal_name、year 等非空 | 空 journal_name → rejected |
| 值域合法 | quartile ∈ {1,2,3,4} | `quartile=5` → 提示 |
| 业务一致 | JCR 的 jif_quartile ∈ {Q1-Q4,空} | 异常 → 提示 |
| 内部去重 | CSV 内部重复行 | 第二次出现 → 跳过 |

### 4.4 调整策略分桶

| 桶 | 处理 | 示例 |
|---|---|---|
| `autoFixed`（自动） | 低风险、可逆、确定性修复 | 前后空格清理、ISSN 去连字符、数字字段去标记字符 |
| `needConfirm`（确认） | 涉及业务判断、可能丢信息 | 缺字段填默认值、异常值截断、列顺序猜测映射 |
| `rejected`（丢弃） | 必填字段空、完全无法解析 | journal_name 为空、整行所有字段都是 null |

### 4.5 校验报告样例

```
解析 jcr-2024.csv：2,341 行

✅ 直接通过：1,420
🔧 自动修复：782
   - 612 条 ISSN 格式归一化
   - 145 条 影响因子去除 "*"
   - 25 条 列名映射（"刊物名" → journal_name）
⚠️ 需要确认：89
   - 67 条 quartile 为空，建议填 "Q4"  [是/否/丢弃]
   - 22 条 年份=2026（异常），建议改 2024  [是/否/丢弃]
❌ 丢弃：50
   - 50 条 journal_name 为空

[全部确认 / 查看需确认项明细 / 取消]
```

---

## 5. Store 层 API + Schema 设计

### 5.1 共享工具函数（src/core/data/utils/）

**不强行基类**（Bealls 三表 + 内存索引对基类不友好），用工具函数。

```typescript
// src/core/data/utils/crud.ts
insertRecord(opts: {
  tableName: string;
  columns: string[];
  record: Record<string, unknown>;
  keyColumns: string[];
  yearColumn?: string;
}, tx?): Promise<InsertResult>
// → { status: 'inserted' | 'already-exists', id?, existingId? }

updateRecord(opts: {
  tableName: string;
  keyColumns: string[];
  changes: Record<string, unknown>;
  yearColumn?: string;
}, tx?): Promise<UpdateResult>
// → { status: 'updated' | 'noop' | 'not-found' | 'older-overwrite-warning', before? }

deleteRecord(opts: {
  tableName: string;
  keyColumns: string[];
  keyValues: unknown[];
}, tx?): Promise<DeleteResult>

dryRunImport(opts: {
  tableName: string;
  keyColumns: string[];
  yearColumn?: string;
  rows: Record<string, unknown>[];
}): Promise<ConflictReport>
// → { insertCount, updateCount, noopCount, olderOverwrites[] }

importRows(opts: {
  tableName: string;
  columns: string[];
  rows: Record<string, unknown>[];
  keyColumns: string[];
}, tx?): Promise<{ inserted, updated, noop }>

clearTable(tableName: string, tx?): Promise<{ deleted: number }>
```

```typescript
// src/core/data/utils/audit.ts
writeAuditLog(entry: AuditEntry, tx?): Promise<number>
writeSnapshot(opts: {
  tableName: string;
  reason: 'pre-update' | 'pre-clear' | 'pre-import' | 'pre-delete';
  agentId: string;
  rows?: unknown[];        // 不传 = 全表快照
}, tx?): Promise<number>   // snapshotId
restoreSnapshot(snapshotId: number, tx?): Promise<{ restored: number }>
pruneSnapshots(): Promise<void>     // 启动时清理（保留 30 天 + 每表 50 条）
pruneAuditLog(): Promise<void>      // 启动时清理（保留 90 天 + 每表 500 条）
```

### 5.2 每个 Store 新增 API

**JCRStore / CASSStore / WarningListStore**：

```typescript
async insert(record): Promise<InsertResult>
async updateByKey(key, changes): Promise<UpdateResult>
async deleteByKey(key): Promise<DeleteResult>
async clear(): Promise<{ deleted: number }>
async exportData(opts?: { year?, format?: 'json' | 'csv' }): Promise<ExportResult>
async dryRunImport(rows): Promise<ConflictReport>
```

**BeallsListStore**（三表参数化）：

```typescript
async insert(table: 'journals' | 'publishers' | 'metrics', record): Promise<InsertResult>
async updateByKey(table, key, changes): Promise<UpdateResult>
async deleteByKey(table, key): Promise<DeleteResult>
async clear(table: 'journals' | 'publishers' | 'metrics'): Promise<{ deleted: number }>  // 强制必传
async clearAll(): Promise<{ journals: number, publishers: number, metrics: number }>
async exportData(table?, opts?): Promise<ExportResult>
async dryRunImport(table, rows): Promise<ConflictReport>
```

### 5.3 新增 Schema

```sql
CREATE TABLE leadero_audit_log (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp       INTEGER NOT NULL,
  agent_id        TEXT,
  operation       TEXT NOT NULL,     -- insert/update/delete/clear/import/export
  table_name      TEXT NOT NULL,
  record_key      TEXT,              -- 业务键 JSON
  before          TEXT,              -- 旧值 JSON
  after           TEXT,              -- 新值 JSON
  affected_count  INTEGER DEFAULT 1,
  snapshot_id     INTEGER
);
CREATE INDEX idx_audit_log_ts     ON leadero_audit_log(timestamp);
CREATE INDEX idx_audit_log_table  ON leadero_audit_log(table_name);
CREATE INDEX idx_audit_log_agent  ON leadero_audit_log(agent_id);

CREATE TABLE leadero_datasource_snapshots (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp   INTEGER NOT NULL,
  agent_id    TEXT,
  table_name  TEXT NOT NULL,
  reason      TEXT NOT NULL,
  row_count   INTEGER NOT NULL,
  data        TEXT NOT NULL          -- JSON
);
CREATE INDEX idx_snapshots_ts    ON leadero_datasource_snapshots(timestamp);
CREATE INDEX idx_snapshots_table ON leadero_datasource_snapshots(table_name);
```

### 5.4 事务一致性

实际写入 + 快照 + 审计必须在**同一事务**内：

```typescript
async updateByKey(key, changes) {
  return await Zotero.DB.executeTransaction(async () => {
    const before = await queryByKey(this.tableName, key);
    const snapshotId = before ? await writeSnapshot({ ... }) : null;
    await doUpdate(this.tableName, key, changes);
    await writeAuditLog({ operation: 'update', before, after: changes, snapshotId });
    return { status: 'updated', before };
  });
}
```

### 5.5 Cache 失效

每个 Store 在 `insert/update/delete/clear/import` 后必须：
- **JCRStore**：调用 `resetLatestYear()`
- **BeallsListStore**：设置 `indexLoaded = false`
- **CASSStore / WarningListStore**：无缓存，无需操作

封装到 Store 方法内，对 agent 工具透明。

### 5.6 ExportResult 格式

```typescript
interface ExportResult {
  format: 'json' | 'csv';
  year?: number;                  // JCR/CASS 有
  count: number;
  content: string;                // 序列化后的字符串
  columns: string[];              // 列顺序（保证 round-trip）
}
```

- 不支持 xlsx（运行时无库）

### 5.7 Bealls `clear` 修订（拒绝过宽 API）

```typescript
async clear(table: 'journals' | 'publishers' | 'metrics'): Promise<{ deleted: number }>
async clearAll(): Promise<{ journals, publishers, metrics }>
```

- `clear(table)`：强制必传，走标准审批（可豁免）
- `clearAll()`：走强烈警告 + 单次审批 + 不可豁免

### 5.8 工具函数内 IN 999 限制

`dryRunImport` / `importRows` 内部按 `SAFE_BATCH_SIZE = 900` 分批 `IN(?, ?, ...)` 查询，对调用方透明。

---

## 6. 文件路径传递 + parse 工具设计

### 6.1 路径获取方案

| 方案 | 评估 | 决定 |
|---|---|---|
| 拖拽 mozFullPath | Gecko 扩展，跨版本不稳定 | ❌ 不依赖 |
| Bridge 新增 pickFile API（Zotero nsIFilePicker） | 最可靠 | ✅ 主路径 |
| 用户对话粘贴路径 | "导入 D:/jcr.csv" → agent 正则提取 | ✅ Fallback |

### 6.2 Bridge API

```typescript
// src/bridge/LeaderoAPI.ts
datasource: {
  pickFile(opts?: {
    title?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    multiple?: boolean;
  }): Promise<string | string[] | null>
}
```

`readFile` 不放 Bridge——agent 读文件走工具调用。

### 6.3 前端改造

**`useInputSend.ts`**：

```typescript
attachments.push({
  type: 'file-path',
  path: absolutePath,
  name: fileName,
  size: fileSize,
});
```

**`ChatInput.tsx`**：

- 输入框旁加"+"按钮 → 调 `Bridge.datasource.pickFile({ filters: [{name:'Data', extensions:['csv','json','txt']}] })`
- 拿到路径后 push 到 attachments
- 拖拽：保持现有 PDF，不扩展到 CSV/JSON（避免假可用）

**`AttachmentPreview.tsx`**：新增 `file-path` 类型预览。

### 6.4 `AgentInput` 扩展

```typescript
// src/types/agent.ts
interface AgentInput {
  // ... 现有
  filePaths?: Array<{ path: string; name: string; size: number }>;
}
```

**`initialContextBuilder.ts`** 注入：user message 末尾追加：

```
[Attached files for this turn]
- D:/jcr-2024.csv (CSV, 234KB)
```

只告知有这些文件，不读内容。agent 按需调 `read-file` / `parse-csv`。

### 6.5 新增工具（仅 datasource-manager 可见）

#### `read-file`

```typescript
{
  id: "read-file",
  description: "Read text content from absolute file path. Use for txt/md/small json.",
  parameters: [
    { name: "path", type: "string", required: true },
    { name: "maxBytes", type: "number", default: 1048576, minimum: 1024, maximum: 5242880 }
  ]
}
// 返回: { content, size, truncated }
```

#### `parse-csv`

```typescript
{
  id: "parse-csv",
  description: "Parse CSV file into structured rows. Handles quoted fields, multi-line, BOM, auto-detects delimiter.",
  parameters: [
    { name: "path", type: "string", required: true },
    { name: "delimiter", type: "string", enum: [",", ";", "\t", "|", "auto"], default: "auto" },
    { name: "hasHeader", type: "boolean", default: true },
    { name: "maxRows", type: "number", default: 10000, maximum: 50000 }
  ]
}
// 返回: { headers, rows, totalRows, truncated }
```

#### `parse-json`

```typescript
{
  id: "parse-json",
  description: "Parse JSON file. Validates structure. Optional JSON pointer to extract sub-section.",
  parameters: [
    { name: "path", type: "string", required: true },
    { name: "jsonPointer", type: "string", description: "RFC 6901 pointer e.g. '/data'" }
  ]
}
// 返回: { summary: { type, length?, keys? }, data, truncated }
```

#### `validate-data`

```typescript
{
  id: "validate-data",
  description: "Validate parsed rows against target datasource schema. Returns 4-bucket classification: valid/autoFixed/needConfirm/rejected. Does NOT write to DB.",
  parameters: [
    { name: "target", type: "string", enum: ["jcr", "cass", "bealls-journals", "bealls-publishers", "bealls-metrics", "warning"], required: true },
    { name: "rows", type: "array", required: true },
    { name: "columnMapping", type: "object", description: "Override default column name mapping" }
  ]
}
// 返回: { valid, autoFixed, needConfirm, rejected, summary }
```

**为什么 validate-data 是工具而非 agent 推理**：
- LLM 推理 2000 行数据慢且贵
- 工具内做确定性校验（类型/格式/值域）快且可靠
- LLM 只在 `needConfirm` 上做最终判断

### 6.6 CSV parser 实现

**不引入外部库**（papaparse ~80KB）。手写轻量 parser：

- 复用 `scripts/import-bealls.cjs:24-67` 的引号+多行处理逻辑
- 增强：BOM 剥离 + delimiter 自动检测（首行统计 `,;\t|` 频率）
- 放在 `src/core/data/utils/csvParser.ts`

**编码策略**：默认 `utf-8-sig`，检测到非 UTF-8 字节序列时**返回错误**让 agent 提示用户转换（不自动尝试 GBK——检测不可靠且容易乱码）。错误后 agent 引导用户：「请用 VSCode/Notepad 打开文件 → 另存为 → 选择 UTF-8 编码 → 重新上传」。

### 6.7 安全/限制

所有 parse 工具强制：
- path 必须绝对（拒绝相对路径）
- size/row 硬上限（5MB / 50000 行）
- 二进制文件拒绝（前 4 字节检测 PDF/png/jpg/zip magic number）
- `.xlsx` 检测到 → 拒绝并返回明确提示

---

## 7. datasource-manager agent + 工具集

### 7.1 Preset 注册

```typescript
// src/core/agent/presets/datasource-manager.ts
export const datasourceManagerPreset: AgentConfig = {
  id: 'datasource-manager',
  name: 'Datasource Manager',
  soulId: 'datasource-manager-soul',
  level: 'domain',
  temperature: 0.2,
  tools: [/* 见 7.3 */],
  soul: { systemPrompt: DATASOURCE_MANAGER_SYSTEM_PROMPT },
};
```

### 7.2 System Prompt 硬约束

```
你是 Leadero 的「文献质量数据源管理专家」，负责 JCR / CASS / Bealls / Warning 四个数据源。

【硬约束】
1. 任何写入操作前必须先调用对应 dryRun 工具，绝不跳过
2. 批量 import 前必须先 validate-data 分桶
3. 不得绕过工具直接构造 SQL
4. 不得使用 SELECT/INSERT/UPDATE/DELETE 之外的 SQL（即不 DROP / ALTER）

【冲突处理】
- 较旧年度覆盖较新年度 → 强制警告返回，不自动执行
- clear / clearAll 操作 → 必须先全表 writeSnapshot，绝不跳过
- 任何写入必须配合 writeAuditLog + writeSnapshot（事务内）

【工具使用顺序】
- 单条 update/delete：先 dryRun（工具内）→ 用户审批 → execute
- 文件 import：parse → validate → dryRun-import → 用户审批 → execute

【用户授权级别】
- "仅本次"：仅当前操作
- "本会话允许 update"：当前 session 内同数据源同操作跳过审批
- clear / 较旧年度覆盖 → 永远不可豁免

【拒绝场景】
- 用户要 DROP/ALTER 表 → 直接拒绝
- 用户要修改 schema（加列/改类型）→ 拒绝，引导走迁移脚本
- 用户要批量删除 ≥1000 条 → 强烈警告，建议先 export 再删
```

### 7.3 工具白名单

**主 Agent 可见（共享查询）**：

```typescript
'jcr-query', 'cass-query', 'bealls-query', 'warning-query'
// 每个: { by: 'issn'|'name'|'year', value, limit }
```

**仅 datasource-manager 可见（独占）**：

```typescript
// 文件读取层
'read-file', 'parse-csv', 'parse-json', 'validate-data'

// 写入层
// JCR / CASS / Warning 各 6 个
'jcr-insert', 'jcr-update', 'jcr-delete', 'jcr-clear', 'jcr-export', 'jcr-import-rows'
'cass-insert', 'cass-update', 'cass-delete', 'cass-clear', 'cass-export', 'cass-import-rows'
'warning-insert', 'warning-update', 'warning-delete', 'warning-clear', 'warning-export', 'warning-import-rows'
// Bealls 三表 × (insert/update/delete) + 三表 × clear + clear-all + export + import-rows = 14 个
'bealls-journals-insert', 'bealls-journals-update', 'bealls-journals-delete', 'bealls-journals-clear',
'bealls-publishers-insert', 'bealls-publishers-update', 'bealls-publishers-delete', 'bealls-publishers-clear',
'bealls-metrics-insert', 'bealls-metrics-update', 'bealls-metrics-delete', 'bealls-metrics-clear',
'bealls-clear-all', 'bealls-export', 'bealls-import-rows'

// dry-run（每数据源 1 个 = 4 个）
'jcr-dry-run', 'cass-dry-run', 'bealls-dry-run', 'warning-dry-run'

// 审计/回滚
'list-audit-log', 'restore-snapshot'
```

### 7.4 完整工作流（带 planToken）

避免"审批后重新 parse"的浪费：

```
用户："导入 D:/jcr.csv"
    ↓
主 Agent → agent({ subagent_type: 'datasource-manager', prompt: 'plan: import D:/jcr.csv to JCR' })
    ↓
子 Agent：
  1. parse-csv(path) → rawRows
  2. validate-data(target='jcr', rows) → { valid, autoFixed, needConfirm, rejected }
  3. 如 needConfirm 非空 → 报告返回主 Agent，让用户决策
  4. 合并 cleanedRows
  5. jcr-dry-run(rows=cleanedRows) → { insertCount, updateCount, olderOverwrites, planToken }
  6. 返回完整 plan（含 planToken）给主 Agent
    ↓
主 Agent 把 plan 报告给用户
    ↓
用户确认（"同意" / "调整" / "取消"）
    ↓
主 Agent → agent({ subagent_type: 'datasource-manager', prompt: 'execute planToken=abc123' })
    ↓
子 Agent：
  7. jcr-import-rows(planToken='abc123')
  8. 事务内：writeSnapshot → importRows → writeAuditLog
  9. 返回 { inserted, updated, noop, snapshotId }
```

**planToken 设计要点**：
- 内存 `Map<token, { rows, plan, expiresAt }>`
- TTL 10 分钟（用户审批期间不会过期；超时强制重 plan）
- 模块级单例，不持久化（重启丢失可接受，最坏重新 plan）
- Map 大小上限 1000，启动时清理过期项

### 7.5 审批/豁免实现

```typescript
class DatasourceManagerSession {
  private approvedActions = new Set<string>();   // 'jcr:update' / 'cass:delete' 等

  isApproved(domain: string, op: string): boolean {
    return this.approvedActions.has(`${domain}:${op}`);
  }

  approve(domain: string, op: 'update' | 'delete', scope: 'once' | 'session') {
    if (scope === 'session') {
      this.approvedActions.add(`${domain}:${op}`);
    }
  }

  isAlwaysAsk(domain: string, op: string, plan: Plan): boolean {
    if (op === 'clear' || op === 'clear-all') return true;
    if (plan.olderOverwrites.length > 0) return true;
    return false;
  }
}
```

### 7.6 错误处理

工具调用统一返回结构化错误，子 agent 不重试、不掩盖：

```typescript
{ ok: false, error: { code: 'FILE_NOT_FOUND' | 'PARSE_ERROR' | 'VALIDATION_FAILED' | 'DB_LOCKED' | 'PLAN_EXPIRED', message, details? } }
```

子 agent 收到错误 → 把错误原样返回主 Agent → 用户决定下一步。

### 7.7 子 agent 递归防护

`SUB_AGENT_DISALLOWED_TOOLS` 已含 `'agent'`，datasource-manager 自动禁止再派 agent。

---

## 8. 阶段交付计划

### 阶段 1：Store 层补齐（P2）

**工作项**：

| 文件 | 内容 |
|---|---|
| `src/core/data/utils/crud.ts`（新建） | insertRecord / updateRecord / deleteRecord / dryRunImport / importRows / clearTable |
| `src/core/data/utils/audit.ts`（新建） | writeAuditLog / writeSnapshot / restoreSnapshot / pruneSnapshots / pruneAuditLog |
| `src/core/data/utils/csvParser.ts`（新建） | 手写轻量 CSV parser |
| `JCRStore.ts` / `CASSStore.ts` / `BeallsListStore.ts` / `WarningListStore.ts` | 新增 insert/updateByKey/deleteByKey/clear/exportData/dryRunImport |
| `JCRSchema.ts` / `CASSSchema.ts` / `BeallsListSchema.ts` / `WarningListSchema.ts` | 升级版本，建 `leadero_audit_log` + `leadero_datasource_snapshots` |
| `servicesInit.ts` | 新增 pruneSnapshots + pruneAuditLog 调用 |
| `WebDAVBackupManager.ts` | `TABLE_GROUPS` 新增 `datasource` 组（含 6 张表） |

**验证标准**：
- `npx tsc --noEmit` 通过
- 工具函数单元测试：4 种冲突类型 + IN 999 分批 + 事务原子性
- 审计/快照：写入/查询/回滚 + TTL 清理
- CSV parser：标准/引号嵌套/多行/`;` `\t` 分隔/BOM/空行
- 每个 Store 新 API 单元测试
- Round-trip：`export('json') → import → 比对数据一致`
- Schema 升级：现有 DB 升级到含 `audit_log + snapshots` 不破坏现有数据
- WebDAV 备份：新增 `datasource` 分组能备份恢复

### 阶段 2：文件路径 + parse 工具（P1）

**工作项**：

| 文件 | 内容 |
|---|---|
| `src/bridge/LeaderoAPI.ts` | 新增 `datasource.pickFile` |
| `useInputSend.ts` | 修订 attachments 增加 `file-path` 类型 |
| `ChatInput.tsx` | 新增"+"按钮触发 pickFile |
| `AttachmentPreview.tsx` | 新增 `file-path` 预览 |
| `useInputAttachments.ts` | 接入新附件类型 |
| `src/types/agent.ts` | 加 `filePaths` 字段 |
| `initialContextBuilder.ts` | 注入文件路径列表到 user message |
| `src/core/tool/builtin/atomic/read-file.ts`（新建） | 实现 read-file 工具 |
| `src/core/tool/builtin/atomic/parse-csv.ts`（新建） | 实现 parse-csv 工具 |
| `src/core/tool/builtin/atomic/parse-json.ts`（新建） | 实现 parse-json 工具 |
| `src/core/tool/builtin/atomic/validate-data.ts`（新建） | 实现 validate-data 工具 |
| `src/core/tool/builtin/registry.ts` + `definitions/` | 注册新工具 |
| i18n 三层 | 新按钮的 ftl + i10n.d.ts + LOCALE_KEYS |

**验证标准**：
- Bridge.pickFile 在 iframe 内点击 → 弹原生选择器 → 拿到完整路径
- `useInputSend` 改造后新链路工作 + 原 PDF 拖拽链路不退化
- ChatInput 新按钮：点击 → 选文件 → 预览 → send → AgentInput.filePaths 正确填充
- `initialContextBuilder` 注入格式正确
- 4 个工具单元测试覆盖所有边界（utf-8-sig/不存在/超限/二进制拒绝/路径非绝对 等）
- 现有 `attachment-text-extractor` 等工具不破坏

### 阶段 3：datasource-manager agent（P3）

**工作项**：

| 文件 | 内容 |
|---|---|
| `src/core/agent/presets/datasource-manager.ts`（新建） | Preset 定义 + System prompt |
| AgentRouter | 启动注册 |
| 24 个写入工具 + 4 个 dry-run 工具 | `src/core/tool/builtin/atomic/` 下按数据源分文件 |
| 4 个查询工具（共享） | 同上 |
| 审计/回滚工具 | `list-audit-log` / `restore-snapshot` |
| `src/core/data/utils/planStore.ts`（新建） | planToken 内存 Map + TTL |
| `DatasourceManagerSession` | 会话级豁免状态 |

**验证标准**：
- 主 Agent 收到"导入 D:/jcr.csv" → 自动调 `agent` 工具派发 → 子 Agent 返回 plan
- planToken：plan → 10 分钟内 execute 成功；11 分钟后返回 `PLAN_EXPIRED`
- 审批矩阵全覆盖：
  - 纯 insert（key 不存在）→ 静默
  - update（key 存在）→ 第一次问，"本会话允许" 后跳过
  - clear / older-overwrite → 永远问
- `needConfirm` 项用户确认后正确合并到 cleanedRows
- 每次写入后 `leadero_audit_log` + `leadero_datasource_snapshots` 有对应记录
- `restore-snapshot` 后数据完整恢复到快照时状态
- 错误传播：文件不存在/DB 锁/parse 失败 → 主 Agent 收到原始错误，不掩盖
- 递归防护：子 Agent 调 `agent` 工具被拒
- 启动时 `pruneSnapshots` 清理 30 天前数据

---

## 9. CLAUDE.md 合规性自检

| 原则 | 实现 |
|---|---|
| 破坏性操作 confirm + alert | ✅ 强制审批 + 不可豁免项 |
| 配置变更使缓存失效 | ✅ `resetLatestYear` / `indexLoaded = false` 在每个写入工具内自动调 |
| IN 子句 ≤ 999 | ✅ 工具函数内 `SAFE_BATCH_SIZE = 900` 分批 |
| INSERT+SELECT 事务包裹 | ✅ `executeTransaction` 包整段（snapshot → write → audit） |
| 单例不缓存 provider 引用 | ✅ 工具函数无状态，planToken Map 模块级单例 |
| 子组件错误不污染父级 | ✅ 子 Agent 错误原样返回主 Agent |
| 新组件 i18n 同步 | ✅ ChatInput 新按钮 + 审批弹窗文案三层（ftl + i10n.d.ts + LOCALE_KEYS） |
| 用户操作必须有反馈 | ✅ 每个写入返回 `{ status, affected, snapshotId }` |
| `??` vs `\|\|` | ✅ year/record_count 等数值用 `??` |
| 死代码立即删 | ✅ 旧 `importData` 被 `importRows` 替换后删除，不留兼容层 |

### 9.1 现有 `servicesInit.ts` 启动导入链路的迁移

阶段 1 完成后，`servicesInit.ts:177-235` 现有的四处 `importData(...)` 调用切换为新 `importRows(...)`：

| 现有调用 | 新调用 |
|---|---|
| `jcrStore.importData(jcr.data)` | `jcrStore.importRows(jcr.data)` |
| `cassStore.importData(cass.data)` | `cassStore.importRows(cass.data)` |
| `warningStore.importData(warning.data)` | `warningStore.importRows(warning.data)` |
| `beallsStore.importData({...})` | `beallsStore.importRows({...})` |

旧 `importData` 方法在阶段 1 末尾从 4 个 Store 中**删除**（不留兼容层），同时修改所有调用方。`tsc --noEmit` 保证无遗漏引用。

---

## 10. 风险与缓解

| 风险 | 概率 | 缓解 |
|---|---|---|
| 手写 CSV parser 边界 bug | 中 | 复用 `import-bealls.cjs` 已验证逻辑 + 大量测试 + `auto` 分隔符保守降级 |
| planToken 内存泄漏 | 低 | TTL 10 分钟 + Map 上限 1000 + 启动清理 |
| AI 绕过审批直接调 Store | 中 | 写入工具仅在 datasource-manager 白名单；主 Agent 白名单不含写入工具；Store API 不通过 Bridge 暴露 |
| 现有 `servicesInit` 启动导入链路破坏 | 低 | 旧 `importData` 调用改为新 `importRows`，逻辑等价；启动测试覆盖 |
| 子 Agent 卡死 | 低 | `idleTimeoutMs` 复用 pipeline 默认（10 分钟）+ 子 Agent 工具白名单禁 `agent` |
| Schema 升级失败 | 低 | 迁移用 `executeTransaction` 包裹；schema_version 单调递增；测试现有 DB 升级路径 |

---

## 11. 不在本 spec 范围内（明确排除）

- ❌ 设置面板任何 UI（用户确认不需要）
- ❌ xlsx 解析（运行时无库，引导用户转 CSV）
- ❌ 跨会话 planToken 持久化（接受丢失，重新 plan）
- ❌ "永久豁免" 审批级别（破坏性太大）
- ❌ 自动从外部源同步（如自动下载最新 JCR）——用户主动触发才工作
- ❌ 多用户协作/权限（单用户场景）
