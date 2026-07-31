# Leadero 代码审查：真实性审核 + 修复规划

> 本文档对先前提出的"问题清单"逐条核验代码事实，剔除误判，保留真实问题，给出修复建议与分阶段规划，并对规划本身做二次审核。

---

## 第一部分：问题真实性审核

审核方法：对每条断言用 `grep`/`Read` 核对当前代码状态，标注 **✅ 真实 / ⚠️ 部分真实 / ❌ 误判**，并给出证据。

### ❌ 误判 1：`AgentEngine` 双方法职责混淆（原 P0）

**先前断言**：`_executeInternal` 与 `executeInternal` 命名混淆，职责犬牙交错。

**核验结果**：**误判**。当前代码（`AgentEngine.ts`）的真实结构是：

```
execute(input)                  [155]  公开入口，async 互斥锁 + 超时 + provider 切换
  └─ this.executeInternal(...)  [264]  private，真正的 ReAct 循环实现
```

不存在 `_executeInternal` 方法（先前读到的是**陈旧/被重构前的版本**）。当前只有一个公开 `execute` 和一个 private `executeInternal`，命名清晰，职责分明：
- `execute`：锁、超时、provider 保存/恢复、回调包装、finally 清理
- `executeInternal`：provider/model 选择、tools 组装、消息构建、ReAct 循环

**结论**：删除该条。无需修复。

---

### ❌ 误判 2：`IVFIndex` 持久化 no-op 导致每次启动重建（原 P0）

**先前断言**：IVF 的 `serialize/deserialize` 是空操作，大库每次启动全量重建。

**核验结果**：**误判**。`PdfChunkStore.loadIndexFromDB`（148-214 行）的注释和代码明确说明这是**有意设计**：

```typescript
// IVFIndex.ts:216-219
// serialize/deserialize are no-ops for IVF: the index rebuilds from entries
// on first search (k-means is deterministic-ish and fast relative to I/O).
// The cold-start binary cache is handled by PdfChunkStore against the
// InMemoryMatrixIndex; IVF is only constructed after a warm load.
```

实际逻辑：
- 小库（`< IVF_MIN_VECTORS = 2000`）：走二进制缓存快速路径（`deserialize(cachePath)`），冷启动单次 bulk read
- 大库（`>= 2000`）：走 SQL 逐行解码 + IVF 懒构建，首次搜索时 k-means 聚类

**结论**：删除该条。设计合理，k-means 相对 I/O 是廉价的。

---

### ⚠️ 部分真实 3：`ChatHistoryStore` 级联删除语义不透明（原 P0）

**先前断言**：`deleteSession` 级联删除用量/摘要，调用方不知情。

**核验结果**：**部分真实**。

真实情况：
- `ChatCleanup.ts` 的模块级注释**已经明确说明**了级联范围（第 4-6 行）：
  > "These cascade deletes across multiple Leadero tables that reference chat sessions (agent_sessions, reflections, summary-tier memory, token_usage)."
- 删除顺序正确（先删依赖表，最后删 `leadero_chat_sessions`，76 行）
- 有 `ensureRelatedTables()` 保证关联表已初始化

**真正的问题不在"不知情"**，而在 `ChatHistoryStore.deleteSession()`（门面层）**没有把这种级联语义透传给调用方**。门面方法签名是 `deleteSession(id)`，文档注释里看不到会清掉 token_usage。对通过 `LeaderoAPI` 间接调用的 React 侧尤甚。

**严重性下调**：P0 → **P2**（文档/注释问题，非功能性 bug）。

**修复建议**：在 `ChatHistoryStore.deleteSession` 的 JSDoc 补充级联范围说明；或拆分为 `deleteSessionMessages(id)` + `purgeSession(id)` 两个语义清晰的方法。

---

### ⚠️ 部分真实 4：`servicesInit` 无事务回滚（原 P1）

**先前断言**：单例初始化失败无回滚，资源泄漏。

**核验结果**：**部分真实，但被夸大**。

真实情况（`servicesInit.ts`）：
- 每个服务初始化都包在独立 `try/catch` 里（131、337、358、378、401、413、425、438、447、464、472、513、523、533 行等）
- 失败时调用 `appStateManager.setServiceStatus(name, "failed")`（298、488 行等）
- 分 Phase 1 / Phase 2 两批，单服务失败不阻断其他服务
- `onStartup` 末尾有 `isCriticalReady()` 守卫（hooks.ts:39），关键服务失败则 `initialized = false`

**真正缺失的是**：
1. 已初始化成功的单例在**后续单例失败时不会逆序 destroy**——但这其实是对的（降级运行比全盘失败好）
2. 没有统一的"已注册但未初始化"清单，`onShutdown` 依赖每个单例自己判空

**严重性下调**：P1 → **P3**（设计取舍，当前降级策略合理）。

**修复建议**：在 `shutdownSequence` 统一加空值守卫（实际多数单例已有），可不做。

---

### ✅ 真实 5：`useSessionManager` 高扇入（原 P1）

**核验结果**：**真实**。`useSessionManager.ts` 982 行，import 了 7 个 atom 模块（chat/agent/research/search/sidebar/messageUIState/grill/reader）+ 6 个 utils + ConfirmDialog + grill/questionTrees。

**严重性维持**：**P1**（可维护性风险，非 bug）。

---

### ✅ 真实 6：大文件集中（原 P1）

**核验结果**：**真实**。

| 文件 | 行数 |
|------|------|
| `AcademicBrainStore.ts` | 1231 |
| `HubWindowBridge.ts` | 1513 |
| `AIProviderRegistry.ts` | 1198 |
| `DiscoveryEngine.ts` | 1043 |
| `useSessionManager.ts` | 982 |
| `SearchPipeline.ts` | 899 |
| `servicesInit.ts` | 728 |
| `sendMessage.ts` | 671 |

**严重性维持**：**P1**（可维护性）。

---

### ⚠️ 部分真实 7：双 PDF 后端无统一抽象（原 P1）

**先前断言**：两套 orchestrator 共享下游，新增后端复制粘贴成本高。

**核验结果**：**部分真实**。
- `splitTranslateOrchestrator.ts` 和 `opendataloaderSplitAdapter.ts` 确实共享 `LayoutPreservingRenderer` / `pdfMerge` / `translatedAttachment` / `splitViewFactory`
- 但二者输入契约不同（一个吃 ODL JSON，一个吃 pdf.js page proxy），上游适配是必要的，**强行抽象反而增加间接层**
- 目前两个后端是"互斥选择"（用户二选一），不是"并行运行"，所以维护成本可控

**严重性下调**：P1 → **P2**。等真要加第三个后端时再抽象。

---

### ⚠️ 部分真实 8：单例难 mock（原 P2）

**核验结果**：**真实，但有缓解措施**。
- 确实大量 `export default new X()`
- 但团队已意识到，刻意把纯逻辑（`resolveVerificationFlags`、`searchTypes`、`buildTimeline`）抽成独立函数 export
- `TokenBudgetEstimator`、`TaskRegistry` 等有 `resetForTest()` 方法

**严重性维持**：**P2**。

---

### ✅ 真实 9：`InputSanitizer` 输入侧覆盖偏窄（原 P2）

**核验结果**：**真实**。
- `sanitizeExternalContent` 仅在 AgentEngine / ContextBuilder / initialContextBuilder 三处调用（工具结果进入上下文时）
- 用户聊天输入未经过统一净化，依赖 React Markdown 渲染层的 `rehype-sanitize`（`sanitizeSchema.ts`）兜底
- `sanitizeForXml` 只用于构建 system prompt 的 XML 结构

**严重性维持**：**P2**。当前由前端 sanitize 兜底，风险可控。

---

### ⚠️ 部分真实 10：`CodeExecutor` 无 Worker（原 P2）

**先前断言**：同步死循环冻结 UI。

**核验结果**：**部分真实，被简化**。实际有两层策略：
1. **首选 Node.js 子进程**（196 行）：可被 kill，能中断死循环
2. **回退 `Cu.evalInSandbox`**（341 行）：**无法中断同步死循环**，只能用 `setTimeout` 超时（但同步代码不响应 setTimeout）

**真正的问题**：sandbox 回退路径的 `setTimeout` 超时（349-352 行）对**同步**死循环无效——`evalInSandbox` 是阻塞的，超时回调根本排不上。这是**真实缺陷**，但只在"Node.js 不可用 + AI 生成同步死循环"双重条件下触发。

**严重性维持**：**P2**（罕见但真实）。

---

## 第二部分：真实性审核汇总

| # | 先前断言 | 审核结论 | 最终严重性 |
|---|---------|---------|-----------|
| 1 | AgentEngine 双方法混淆 | ❌ 误判（基于陈旧读取） | — |
| 2 | IVFIndex no-op 致重建 | ❌ 误判（有意设计） | — |
| 3 | ChatHistoryStore 级联不透明 | ⚠️ 注释缺失，非 bug | P2 |
| 4 | servicesInit 无回滚 | ⚠️ 夸大，降级策略合理 | P3 |
| 5 | useSessionManager 高扇入 | ✅ 真实 | P1 |
| 6 | 大文件集中 | ✅ 真实 | P1 |
| 7 | 双 PDF 后端无抽象 | ⚠️ 互斥选择，成本低 | P2 |
| 8 | 单例难 mock | ✅ 真实（有缓解） | P2 |
| 9 | InputSanitizer 覆盖窄 | ✅ 真实（前端兜底） | P2 |
| 10 | CodeExecutor 无 Worker | ⚠️ sandbox 回退有真实缺陷 | P2 |

**审核结论**：10 条里 **2 条误判、5 条部分真实需下调、3 条真实**。先前的清单**整体偏激进**，需要收敛。

---

## 第三部分：修复规划（按真实优先级）

### 阶段一：低成本高收益（1-2 天，纯文档/注释）

**R1. 补充级联删除文档** [对应 #3]
- 在 `ChatHistoryStore.deleteSession` JSDoc 注明级联表清单
- 在 `LeaderoAPI` 的 `chat.deleteSession` 类型注释补充
- 工作量：30 分钟，零风险

**R2. 修正架构解读文档** [对应 #1 #2]
- 删除 `docs/architecture-interpretation.md` 中关于 `_executeInternal`/`_reactLoop` 的过时描述
- 修正 IVFIndex "无法持久化"的错误表述
- 工作量：20 分钟

### 阶段二：中等改进（1-2 周）

**R3. `HubWindowBridge` 拆分** [对应 #6，最高 ROI]
- 现状：1513 行，单一 class 处理 `hub.*` + 委托 `prefs.*`/`config.*`/`soul.*`
- 方案：按命名空间拆分为独立 handler 模块（参考 `bridge/handlers/` 的模式）
  - `hubHandlers/home.ts`（getHomeStats）
  - `hubHandlers/brain.ts`（已有 `ui/brain/brainHandlers.ts` 可复用）
  - `hubHandlers/research.ts`、`hubHandlers/discovery.ts`、`hubHandlers/usage.ts`
  - `hubHandlers/settings.ts`（prefs/config/soul 委托块）
- 主 bridge 退化为路由分发
- 风险：中（需保证 postMessage 契约不变），建议加回归测试

**R4. `useSessionManager` 拆分** [对应 #5]
- 现状：982 行，7 个 atom 模块依赖
- 方案：按职责拆分
  - `useSessionCrud`（增删改查）
  - `useSessionSend`（send/regenerate）
  - `useSessionEdit`（edit/retry）
  - `useSlashCommands`（斜杠命令分发）
- 保持对外 API 不变（组合 hook）
- 风险：中（状态时序敏感）

### 阶段三：防御性增强（按需）

**R5. `CodeExecutor` sandbox 死循环防护** [对应 #10]
- 现状：`Cu.evalInSandbox` 回退路径对同步死循环无防护
- 方案：在 sandbox 回退路径增加 **心跳检测**——用 Zotero 主线程的 `setInterval` 监控，若连续 N 秒主线程无响应则提示用户重启；或直接禁用 sandbox 回退，强制要求 Node.js 可用
- 风险：低（只收紧回退条件）

**R6. 输入侧 sanitize 统一入口** [对应 #9]
- 现状：用户输入靠前端 `rehype-sanitize` 兜底
- 方案：在 `bridge/handlers/sendMessage.ts` 的 `handleSendMessage` 入口加一道 `sanitizeUserInput`（复用 `sanitizeSvgHtml` 逻辑），作为纵深防御
- 风险：低（不改变行为，仅加保护层）

### 暂不处理（已证伪或收益过低）

- ~~AgentEngine 重构~~ [误判]
- ~~IVFIndex 持久化~~ [有意设计]
- ~~servicesInit 事务回滚~~ [降级策略合理]
- ~~双 PDF 后端抽象~~ [互斥选择，成本低]
- ~~单例依赖注入改造~~ [范围过大，纯函数抽取已缓解]

---

## 第四部分：规划严谨性审核

对上述规划本身做二次审核，检查是否有"为改而改"或隐藏风险。

### 审核项 A：阶段一的"纯文档"是否低估了影响？

**检查**：R1 改 JSDoc、R2 改文档，**不改代码逻辑**，确实零运行时风险。✅ 通过。

### 审核项 B：R3（HubWindowBridge 拆分）是否过度工程？

**质疑**：1513 行的 router 真的需要拆吗？很多成功项目有更大的单文件。

**反查证据**：
- `bridge/handlers/` 目录**已经存在**并成功用于 SidebarBridge/ChatWindowBridge 的共享 handler
- HubWindowBridge 是**唯一**没采用这种模式的 bridge
- 团队的既有架构方向就是"handler 模块化"

**结论**：拆分符合既有架构演进方向，非过度工程。但应**先加测试覆盖再拆**，避免回归。⚠️ 规划需补充"先补测试"前置步骤。

### 审核项 C：R4（useSessionManager 拆分）是否引入状态时序 bug？

**质疑**：React hook 拆分最容易出"闭包陈旧值"和"setState 批处理顺序"问题。

**结论**：**真实风险**。规划应明确：
1. 拆分后用 `useReducer` 聚合相关状态，而非多个 `useState` 散落
2. 必须保留组合 hook 对外签名不变
3. 需要端到端测试覆盖（send → tool call → approval → result 全链路）

⚠️ 规划需补充"测试先行"和"状态聚合策略"。

### 审核项 D：R5（CodeExecutor）是否在解决不存在的问题？

**质疑**：Node.js 子进程是首选路径，sandbox 回退很少触发。

**反查**：Zotero 7/8 在某些发行版（如 snap/flatpak 沙箱）可能限制子进程创建，触发 sandbox 回退。AI 生成同步死循环虽罕见，但一旦触发会**冻结整个 Zotero UI**，用户体验灾难性。

**结论**：收益/成本比合理，但优先级可放到阶段三末尾。✅ 通过。

### 审核项 E：规划是否遗漏了核验中发现的真实高优问题？

**复查**：核验中 `grep "TODO"` 仅发现 1 处真实 TODO（`bridge/LeaderoAPI.ts:155`，外部 API 调用路由到 main engine），非架构问题。无遗漏。✅ 通过。

### 规划审核结论

| 审核项 | 结论 | 是否需调整规划 |
|--------|------|--------------|
| A. 阶段一影响 | 零风险 | 否 |
| B. R3 过度工程 | 符合架构方向 | **是：补"先测试"前置** |
| C. R4 时序风险 | 真实风险 | **是：补"状态聚合 + 测试"** |
| D. R5 解决伪问题 | 合理 | 否 |
| E. 遗漏高优 | 无遗漏 | 否 |

---

## 最终建议执行顺序

```
第 0 步（立即，0.5 天）
  └─ R1 + R2：修文档与注释（含删除已证伪的架构描述）

第 1 步（1 周）
  └─ R3 前置：为 HubWindowBridge 补集成测试（覆盖关键 hub.* 方法）
  └─ R4 前置：为 useSessionManager 补端到端测试

第 2 步（2-3 周）
  └─ R3：HubWindowBridge 按命名空间拆分
  └─ R4：useSessionManager 按职责拆分（useReducer 聚合）

第 3 步（按需）
  └─ R5：CodeExecutor sandbox 回退死循环防护
  └─ R6：输入侧 sanitize 纵深防御
```

**核心原则**：先证伪、再修文档、后改代码、测试先行。先前的"问题清单"有 20% 是基于陈旧代码的误判，说明**任何代码审查都必须以当前 git HEAD 为准重新核验**。
