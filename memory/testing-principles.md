# Leadero 测试编写原则

基于对项目全部测试文件和源代码的审计，发现 37% 的测试是"虚假测试"——它们没有真正验证源代码行为。本文档提供具体的编写原则、禁止模式、推荐模板和修复方案。

> ⏰ **时效声明（2026-07-10）**：本文档基于 2026-05 的测试结构编写，引用的具体文件路径（`tests/unit/agent-engine-pure.test.ts`、`tests/unit/brain-store.test.ts` 等）在后续 **Vitest 迁移 + 目录重组**后多已不存在（当前 `tests/` 下无 `unit/` 子目录，结构为 `tests/core|multi-agent|components|utils`）。但下文的 **7 条编写原则、禁止模式 A–E、虚假测试检测清单是框架无关的通用方法论，仍然适用**。引用具体文件/行号前请先 Glob 确认存在。

---

## 1. 核心原则

### 原则 1：测试必须调用源代码，不能调用自己的复制品

虚假测试的根因 #1 是在测试文件里重新实现了源代码逻辑。这种测试永远会通过，即使源代码是错的。

**反例** — `tests/unit/agent-engine-pure.test.ts` 第 35-45 行：
```ts
// 在测试文件里重新实现了 truncateToolResult
const TOOL_RESULT_LIMIT = 8000;
const HIGH_VALUE_TOOL_LIMIT = 12000;
function truncateToolResult(result: string, toolName: string): string {
  const limit = HIGH_VALUE_TOOLS.has(toolName) ? HIGH_VALUE_TOOL_LIMIT : TOOL_RESULT_LIMIT;
  // ...与源代码一模一样的逻辑
}
```

**正例** — `tests/unit/research-orchestrator-pure.test.ts` 第 21 行：
```ts
// 通过单例实例访问真实的私有方法
const orch = ResearchOrchestrator.getInstance() as any;
// 直接调用源代码中的 parseDimensions
const result = orch.parseDimensions(content);
```

### 原则 2：断言必须验证结果正确性，不能只验证"调用了什么"

虚假测试的根因 #2 是把 `stub.called` 等价于"逻辑正确"。

**反例** — `tests/unit/leadero-api.test.ts` 第 370-372 行：
```ts
await api.chat.listSessions("academic");
expect(chatHistoryStoreMock.initialize.calledOnce).to.be.true;
expect(chatHistoryStoreMock.listSessions.calledOnceWith("academic")).to.be.true;
```
这验证的是 `buildTestAPI()` 手动写的委托代码调了 mock，而不是真实的 `buildLeaderoAPI()` 做了正确的事。

**正例** — `tests/unit/brain-store.test.ts` 第 471-489 行：
```ts
const id = await brainStore.storeKnowledge({ concept: "Transformer Architecture", ... });
expect(id).to.be.greaterThan(0);
const k = await brainStore.getKnowledge(id);
expect(k!.concept).to.equal("Transformer Architecture");
expect(k!.confidence).to.equal(0.9);
```
通过调用真实的 storeKnowledge，再用 getKnowledge 读回，验证完整的数据往返。

### 原则 3：测试必须能暴露源代码的 Bug

如果一个测试即使源代码有 Bug 也能通过，它就是虚假测试。用已知的源代码 Bug 验证：如果改动源代码使 Bug 触发，测试是否失败？

**已知 Bug 示例** — `AgentEngine.ts` 中 `isRecoverableError` 的 `msg.includes("max.*token")` 用了 `includes` 但写的是正则语法。如果测试也用同样的错误实现，这个 Bug 永远不会被发现。

**正例做法** — 构造精确的输入/输出对：
```ts
// 如果源代码用 includes("max.*token")，这个测试会通过（bug!）
// 如果源代码用 /max.*token/.test(msg)，测试行为不同
it("should return false for 'max token limit'", () => {
  expect(engine.isRecoverableError({ message: "max token limit" })).to.be.false;
});
```

### 原则 4：边界断言必须精确，不能用 startsWith/endsWith 敷衍

**反例** — `tests/unit/agent-engine-pure.test.ts` 的 `applyRoundBudget` 测试：
```ts
// 只检查了包含 "[round budget:"，没有验证截断通知的具体内容
expect(results[0].result).to.include("[round budget:");
```

**正例** — 同文件其他测试做得更好：
```ts
expect(result).to.include("showing first 4800");
expect(result).to.include("and last 3200]");
expect(result.startsWith("a".repeat(4800))).to.be.true;
```

### 原则 5：Mock 只能替换不可控的外部依赖，不能替换被测逻辑本身

**反例** — `tests/unit/leadero-api.test.ts` 第 136-319 行：
整个 `buildTestAPI()` 手动重建了 `buildLeaderoAPI` 的委托模式。这测试的是测试代码自己，不是源代码。

**正例** — `tests/unit/brain-store.test.ts` 第 72-422 行：
`installBrainMock()` 只替换了 `Zotero.DB.query`（不可控的 SQLite 外部依赖），`brainStore` 是真实导入的模块级单例，所有业务逻辑都是真实的。

### 原则 6：先确认函数可访问，不可访问就先改源代码

当遇到 `module-scoped function not exported` 时，正确做法不是复制实现，而是修改源代码使其可测试。

**可接受的访问方式（按优先级）**：
1. 源代码直接导出函数（最佳）
2. 通过 `(instance as any).method` 访问类私有方法（可接受，项目中广泛使用）
3. 提取纯函数到独立文件并导出（推荐用于复杂逻辑）

**不可接受**：在测试文件中重新实现。

### 原则 7：SQL mock 必须保持与真实 SQLite 的语义一致

`tests/setup.ts` 和 `brain-store.test.ts` 中的 SQL mock 是必要的（替代真实 SQLite），但必须注意：

- `WHERE x IN (?)` 在 mock 中传入数组 vs 真实 SQLite 传入多个占位符，行为不同
- `ON CONFLICT` 在 mock 中手动实现 vs SQLite 自动处理
- Mock 简化可能导致测试通过但真实环境失败

**做法**：对关键路径（如 dedup、upsert）编写对读回结果的精确断言，不依赖 mock 的实现细节。

---

## 2. 禁止模式

### 禁止模式 A：在测试文件中重新实现源代码

**判定标准**：如果测试文件中的某个函数与源代码中的函数签名相同、逻辑相同，就是重新实现。

**涉及文件**：
| 测试文件 | 行号 | 重新实现的函数 | 源文件 |
|---|---|---|---|
| `agent-engine-pure.test.ts` | 35-45 | `truncateToolResult` | `AgentEngine.ts:47` |
| `skill-manager.test.ts` | 14-53 | `validateToolArgs` | `SkillManager.ts:38` |
| `memory-manager.test.ts` | 14-22 | `sanitizeForXml` | `MemoryManager.ts:182` |

### 禁止模式 B：用 `buildTestAPI` 替代导入真实的 `buildLeaderoAPI`

**涉及文件**：`tests/unit/leadero-api.test.ts` 第 136-319 行

整个 `buildTestAPI()` 是手动重建的委托逻辑。它不导入、不引用 `src/bridge/LeaderoAPI.ts` 中的任何代码。48 个测试全部验证 `stub.called` 而非"源代码的委托模式正确"。

### 禁止模式 C：用 `includes` 做模糊匹配代替精确断言

```ts
// 禁止：太模糊
expect(result).to.include("truncated");
// 应该：
expect(result).to.include("truncated 20000 -> 10000 chars");
expect(result).to.include("showing first 7000");
```

### 禁止模式 D：测试只在 mock 正确时才有效

如果一个测试的断言只检查 mock 是否被调用，而 mock 的返回值是硬编码的，这个测试无法发现源代码中的逻辑错误。

### 禁止模式 E：跳过验证的 "if (entries.length > 0)" 模式

```ts
// 禁止：如果源代码有 bug 返回空数组，测试仍然通过
const entries = store.getEntries();
if (entries.length > 0) {
  expect(entries[0].type).to.equal("pdf-text");
}
```

应该无条件断言，或者用 `expect(entries).to.have.length.greaterThan(0)` 作为前置条件。

---

## 3. 推荐模式

### 模式 A：纯函数测试 — 导出函数

**适用场景**：无外部依赖的纯函数。

**步骤**：
1. 在源文件中导出函数（`export function xxx`）
2. 在测试中直接 `import { xxx } from "../../src/..."`
3. 用精确的输入/输出对测试

**参考**：`tests/unit/research-orchestrator-pure.test.ts`

```ts
import ResearchOrchestrator from "../../src/core/research/ResearchOrchestrator";
const orch = ResearchOrchestrator.getInstance() as any;

describe("parseDimensions", () => {
  it("should parse numbered H3 headers", () => {
    const result = orch.parseDimensions(content);
    expect(result).to.deep.equal(["Machine Learning", "Rule-Based", "Hybrid"]);
  });
});
```

### 模式 B：类私有方法测试 — `(instance as any).method`

**适用场景**：类私有方法，不希望导出但需要测试。

**参考**：`tests/unit/agent-engine-pure.test.ts` 中 `isRecoverableError`、`extractErrorMessage` 等测试。

```ts
const engine = AgentEngineModule as any;

describe("isRecoverableError", () => {
  it("should return true for HTTP 429", () => {
    expect(engine.isRecoverableError({ message: "429 Too Many Requests" })).to.be.true;
  });
});
```

**注意**：这些测试是有效的，因为它们调用了真实的私有方法。问题只出在 `truncateToolResult` 这种重新实现的情况。

### 模式 C：数据库依赖模块测试 — Mock DB + 真实业务逻辑

**适用场景**：依赖 `Zotero.DB.query` 的模块。

**参考**：`tests/unit/brain-store.test.ts` 和 `tests/unit/evidence-store.test.ts`

```ts
// 1. Mock 只替换不可控的 DB 层
function installBrainMock(): void {
  const originalQuery = zotero.DB.query.bind(zotero.DB);
  zotero.DB.query = (sql, params) => {
    const brainResult = handleBrainQuery(sql, params);
    if (brainResult !== undefined) return brainResult;
    return originalQuery(sql, params);
  };
}

// 2. 导入真实的业务模块
import brainStore from "../../src/core/brain/AcademicBrainStore";

// 3. 通过公共 API 测试完整行为
const id = await brainStore.storeKnowledge({ concept: "RNN", ... });
const k = await brainStore.getKnowledge(id);
expect(k!.description).to.equal("Recurrent Neural Network");
```

### 模式 D：数据往返测试（Round-trip）

**适用场景**：有序列化/反序列化的模块。

**参考**：`tests/unit/evidence-store.test.ts` 的 serialize/deserialize 测试。

```ts
it("should round-trip through serialize/deserialize", () => {
  store.hydrateFromEntries([makeEntry({ noteId: 1 })]);
  const json = store.serialize();

  const store2 = new EvidenceStore("test-2");
  expect(store2.deserialize(json)).to.be.true;
  expect(store2.getEntries()).to.have.length(1);
});
```

---

## 4. 可测试性改造指南

当源代码的函数不可被测试访问时，需要先改造源代码。以下是具体的改造策略：

### 策略 A：导出模块级函数

**适用**：`truncateToolResult`、`validateToolArgs`、`sanitizeForXml` 等无状态的纯函数。

**改造方式**：在函数定义前加 `export`。

```ts
// 改造前
function truncateToolResult(result: string, toolName: string): string { ... }

// 改造后
export function truncateToolResult(result: string, toolName: string): string { ... }
```

**优点**：最小改动，不影响其他代码。纯函数导出不会破坏封装性。

### 策略 B：提取到独立文件

**适用**：函数较复杂或被多个地方使用。

```ts
// 新文件 src/core/agent/truncate.ts
export function truncateToolResult(result: string, toolName: string): string { ... }

// 原文件 AgentEngine.ts
import { truncateToolResult } from "./truncate";
```

### 策略 C：依赖注入

**适用**：`buildLeaderoAPI` 这种组装函数。

**改造方式**：让 `buildLeaderoAPI` 接受依赖参数。

```ts
// 改造后
export function buildLeaderoAPI(deps?: {
  chatStore?: typeof chatHistoryStore;
  agentEngine?: typeof AgentEngine;
  // ...
}): LeaderoAPI {
  const chatStore = deps?.chatStore ?? chatHistoryStore;
  // ...
}
```

测试时注入 mock 依赖，不需要手动重建委托逻辑。

### 策略 D：通过类实例访问（当前广泛使用）

**适用**：类的方法（包括 private）。

```ts
const engine = AgentEngineModule as any;
engine.isRecoverableError({ message: "429" }); // 直接调用 private 方法
```

**局限**：TypeScript 类型安全丢失；重构时测试可能静默失败。

---

## 5. 虚假测试检测清单（Code Review 检查项）

在 review 测试代码时，逐项检查：

- [ ] **导入检查**：测试文件是否 `import` 了被测的源代码？如果没有，就是虚假测试。
- [ ] **重新实现检查**：搜索测试文件中的 `function` 定义，对比源代码，是否有同名/同签名的函数？
- [ ] **断言质量检查**：断言是否验证了具体的输出值？还是只检查了 `stub.called` / `result.includes`？
- [ ] **边界值检查**：是否有 off-by-one 测试（正好等于、正好超过、空输入、极大输入）？
- [ ] **Bug 暴露能力**：如果故意在源代码中引入一个错误，这个测试会失败吗？
- [ ] **Mock 范围检查**：Mock 替换的是外部依赖（DB、网络、Zotero）还是被测逻辑本身？
- [ ] **条件断言检查**：是否有 `if (result.length > 0)` 后才断言的模式？如果有，源代码返回空数组时测试不会失败。
- [ ] **硬编码常量检查**：测试文件是否重新声明了源代码中的常量（如 `TOOL_RESULT_LIMIT = 8000`）？如果源代码修改了常量值，测试不会反映变化。

---

## 6. 具体修复方案

### 6.1 `tests/unit/agent-engine-pure.test.ts` — truncateToolResult

**问题**：第 35-45 行重新实现了 `truncateToolResult` 函数。

**修复方案**：
1. 在 `src/core/agent/AgentEngine.ts` 第 47 行，将 `function truncateToolResult` 改为 `export function truncateToolResult`
2. 在测试文件中删除重新实现的函数和常量，改为导入：
   ```ts
   import { truncateToolResult } from "../../src/core/agent/AgentEngine";
   ```
3. 删除测试文件中的 `TOOL_RESULT_LIMIT`、`HIGH_VALUE_TOOL_LIMIT` 常量

**注意**：`isRecoverableError`、`extractErrorMessage`、`buildCompactBoundary`、`applyRoundBudget` 的测试是有效的——它们通过 `(engine as any)` 调用了真实的私有方法。无需修改。

### 6.2 `tests/unit/skill-manager.test.ts` — validateToolArgs

**问题**：第 14-53 行重新实现了 `validateToolArgs` 函数。

**修复方案**：
1. 在 `src/core/skill/SkillManager.ts` 第 38 行，将 `function validateToolArgs` 改为 `export function validateToolArgs`
2. 在测试文件中删除重新实现的函数，改为导入：
   ```ts
   import { validateToolArgs } from "../../src/core/skill/SkillManager";
   ```

**注意**：`isWriteSkill`、`listSkills`、`toSkillContext` 等测试是有效的——它们调用了真实的 SkillManager 方法。无需修改。

### 6.3 `tests/unit/memory-manager.test.ts` — sanitizeForXml

**问题**：第 14-22 行重新实现了 `sanitizeForXml` 函数。

**修复方案**：
1. 在 `src/core/memory/MemoryManager.ts` 第 182 行，将 `function sanitizeForXml` 改为 `export function sanitizeForXml`
2. 在测试文件中删除重新实现的函数，改为导入：
   ```ts
   import { sanitizeForXml } from "../../src/core/memory/MemoryManager";
   ```

**注意**：`addRule`、`buildRulesContext`、`addFact`、`addKnowledge` 等测试是有效的——它们调用了真实的 MemoryManager 方法。无需修改。

### 6.4 `tests/unit/leadero-api.test.ts` — buildTestAPI

**问题**：第 136-319 行的 `buildTestAPI()` 手动重建了 `buildLeaderoAPI` 的全部委托逻辑。48 个测试全部验证 stub 调用而非源代码行为。

**修复方案**（两个选项）：

**选项 A：依赖注入（推荐）**
1. 修改 `buildLeaderoAPI` 接受可选的依赖参数：
   ```ts
   export function buildLeaderoAPI(deps?: Partial<LeaderoAPIDeps>): LeaderoAPI {
     const chatStore = deps?.chatStore ?? chatHistoryStore;
     // ...
   }
   ```
2. 测试中注入 mock：
   ```ts
   import { buildLeaderoAPI } from "../../src/bridge/LeaderoAPI";
   const api = buildLeaderoAPI({ chatStore: mockChatStore, ... });
   ```
3. 删除整个 `buildTestAPI()` 和所有 mock stub 对象

**选项 B：删除测试**
如果 `buildLeaderoAPI` 本身只是简单的委托组装（没有复杂逻辑），它可能不值得单元测试。它的正确性可以通过集成测试或 E2E 测试验证。删除这个文件比维护虚假测试更好。

**选项 C：只测试关键转换逻辑**
如果 `buildLeaderoAPI` 中有数据转换（如 `updateAgent` 的 `!!result` 转换），只测试这些转换函数，不测试委托本身。

---

## 附录：高质量测试 vs 虚假测试 对比表

| 维度 | 高质量测试 | 虚假测试 |
|---|---|---|
| **导入** | `import { EvidenceStore } from "..."` | `function validateToolArgs(...) { ... }` (复制) |
| **被测对象** | 真实的源代码 | 测试文件中重新实现的逻辑 |
| **断言目标** | 输出值精确匹配 | `stub.called` / `includes("...")` |
| **Bug 暴露** | 源代码有 Bug 时测试失败 | 源代码有 Bug 时测试仍然通过 |
| **维护成本** | 源代码改了只需更新测试数据 | 源代码改了必须同时更新复制品 |
| **参考文件** | `evidence-store.test.ts`、`brain-store.test.ts`、`research-orchestrator-pure.test.ts` | `leadero-api.test.ts`、部分 `agent-engine-pure.test.ts` |
