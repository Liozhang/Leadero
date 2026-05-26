# Leadero 全模块重构需求分析

**⚠️ 历史文档 — 本文档分析基于 2026-04-18 的代码快照（258 文件/68K 行）。截至 2026-05-26，项目已增长至 621 文件/106K 行。**

**2026-05-26 审查更新**：
- 原列出的 2 个 P0 Bug（HTTPClient 状态码、HTTPPollingChannel 空 catch）经代码审查确认为设计意图，非 Bug
- ChatWindow.ts 已在后续提交中被移除
- 本文档中的模块行数和文件数可能已过时，重构建议以当前 Roadmap 为准

**分析日期**: 2026-04-18
**分析方法**: Agent Team 并行探索 + 人工深度审计
**项目规模（分析时）**: 258 TS 文件, ~68,578 行代码, 42 子目录
**当前规模（2026-05-26）**: 621 文件, ~106K 行 TypeScript

---

## 执行摘要

### 模块分类与重构紧迫性

| 模块 | 目录 | 文件数 | 代码行 | 严重问题 | 重构级别 | 工期 |
|------|------|--------|--------|---------|---------|------|
| **Agents** | core/agent | 10 | ~1,300 | 1 God Object | 🔴 大重构 | 12d |
| **UI Chat** | ui/chat | 23 | ~2,200 | 1 God Object | 🔴 大重构 | 7.5d |
| **Providers/AI** | core/ai | 5 | ~1,500 | 2 个 P0 Bug | 🟠 小重构+紧急 | 1d |
| **Channels** | core/channel | 17 | ~2,800 | 2 个 P0 Bug | 🟠 小重构+紧急 | 1d |
| **Skills** | core/skill | 45 | ~5,000 | 代码重复 | 🟡 中重构 | 2d |
| **Research** | core/research | 9 | ~1,200 | 复杂度高 | 🟡 中重构 | 3d |
| **Memory** | core/memory | 8 | ~1,000 | 耦合度高 | 🟡 小重构 | 2d |
| **Utils/Config** | utils, core/zotero | 15 | ~800 | 待审计 | 🟢 优化 | 1d |
| **其他 Core** | core/* (其余) | ~40 | ~4,000 | 零星问题 | 🟢 局部 |  Ongoing |

**总评估**: 2 个 P0 紧急 Bug, 2 个 P1 大重构, 3 个 P2 中重构, 多阶段总工期约 **30 人天**（6 周单人）。

---

## Part 1: 模块详细分析

### 1.1 Agents 模块 (`src/core/agent/`)

**文件清单**:
```
AgentEngine.ts         812 行  🔴 God Object
AgentSessionManager.ts 104 行  🟢 基本良好
AgentSessionStore.ts   待读  -   待审计
AgentRouter.ts         308 行  🟢 设计良好
AgentEventBus.ts       38  行  ✅ 完美
ContextBuilder.ts      待读  -   待审计
ContextCompactor.ts    待读  -   待审计
ContextBudgetManager.ts待读  -   待审计
TokenBudgetEstimator.ts待读  -   待审计
MemoryPrefetcher.ts    待读  -   待审计
UndoStore.ts           -     -   待审计
```

**核心问题: AgentEngine (812 行)**

按职责拆解（基于已读取代码）：

| 职责 | 行号 | 复杂度 | 可提取性 |
|------|------|--------|---------|
| 执行锁管理 | 60-65, 130-135 | 低 | ✅ 易 |
| 状态机 | 34-53, 231-254, 541-542 | 中 | ✅ 易 |
| 空闲超时 | 79-97 | 中 | ✅ 易 |
| Provider 切换 | 102-128 | 低 | ✅ 易 |
| 消息构建 | 182-222 | 低 | ✅ 易 |
| **ReAct 主循环** | 249-574 | **极高** | ⚠️ 中 |
| 工具调用并发 | 656-741 | 高 | ✅ 中 |
| 上下文压缩 | 402-468 | 中 | ✅ 中 |
| 对话摘要 | 748-807 | 中 | ✅ 易 |
| 错误处理 | 268-318, 602-652 | 高 | ✅ 中 |
| 成本跟踪 | 320-343 | 低 | ✅ 易 |

**重构方案**（保持向后兼容）：

```
AgentEngine.ts ( façade，保留 export default)
  ├─ AgentExecutor.ts (新)          // 编排层，150 行
  ├─ ReActLoop.ts (新)              // 纯循环逻辑，120 行
  ├─ ToolCallManager.ts (新)        // 从 runToolCallsConcurrently 提取，100 行
  ├─ ContextManager.ts (新)         // 从 ContextCompactor + summarizeConversation 提取，150 行
  ├─ ErrorHandler.ts (新)           // 从 isRecoverableError/getRetryDelay/extractErrorMessage 提取，80 行
  └─ AgentStateMachine.ts (新)      // 状态管理，60 行
```

**迁移策略**:
1. **Phase 1** (2 天): 提取 `ToolCallManager`、`ContextManager`（低耦合）
2. **Phase 2** (2 天): 提取 `ErrorHandler`、`AgentStateMachine`
3. **Phase 3** (3 天): 创建 `ReActLoop`，编写单元测试
4. **Phase 4** (2 天): `AgentExecutor` 编排，集成测试
5. **Phase 5** (3 天): `AgentEngine` 改为 façade，全量 E2E 测试

**风险**: 🔴 高（核心路径，影响所有 AI 调用）
**回滚**: 保留 `AgentEngine` 旧实现，通过 `AgentEngineV2` 分阶段切换

---

**次要文件**:

- **AgentSessionManager.ts** (104 行): 基本良好，仅 `cleanupInterval: any` 类型需收窄为 `number | null`
- **AgentRouter.ts** (308 行): 设计清晰，`seedDefaults` 中硬编码 agent 可配置化（低优先级）
- **AgentEventBus.ts** (38 行): 完美，无需改动
- **ContextBudgetManager** (待读): 需审计是否在 `ChatWindow.ts` 中正确使用

---

### 1.2 UI Chat 模块 (`src/ui/chat/`)

**文件清单** (23 个):

```
ChatWindow.ts           1900 行 🔴 God Object (核心问题)
ChatWindowManager.ts    300 行  🟢 良好
ChatWindowInitializer.ts 待读  -   待审计
AgentExecutor.ts        待读  -   已部分提取 ✓
InputController.ts      待读  -   已提取 ✓
SessionManager.ts       待读  -   已提取 ✓
SidebarController.ts    待读  -   已提取 ✓
MessageRenderer.ts      待读  -   已提取 ✓
ToolProgressManager.ts  待读  -   已提取 ✓
EventBinder.ts          待读  -   已提取 ✓
MessageActionsController.ts 待读 -  已提取 ✓
ResearchController.ts   待读  -   已提取 ✓
SetupWizard.ts          待读  -   已提取 ✓
ApprovalCard.ts         待读  -   已提取 ✓
ChatInput.ts            待读  -   独立组件 ✓
ChatSidebar.ts          待读  -   独立组件 ✓
VirtualList.ts          待读  -   通用组件 ✓
SearchManager.ts        待读  -   功能模块 ✓
PDFScreenshot.ts        待读  -   功能模块 ✓
ReviewCardRenderer.ts   待读  -   功能模块 ✓
StyleInjector.ts        待读  -   工具函数 ✓
templates/              -     -   模板分离 ✓
utils.ts                待读  -   工具函数 ✓
```

**核心问题: ChatWindow (1900 行)**

**当前架构**:
```
ChatWindow (1900 行)
  ├─ 持有 14 个子控制器实例字段
  ├─ 直接调用子控制器方法（紧密耦合）
  ├─ 子控制器回调访问 ChatWindow 私有成员（循环依赖）
  ├─ 承担所有职责（窗口、消息、会话、输入、UI、研究、导出、命令...）
  └─ destroy 仅清理 1/10 资源（漏掉 9 个子控制器、timers、listeners）
```

**已提取但未解耦**: 虽然提取了 `InputController` 等子组件，但 ChatWindow 仍持有所有引用并直接调用，同时子控制器通过构造函数持有 `ChatWindow` 引用 → **循环依赖**。

**重构方案: 事件驱动架构**

```
┌─────────────────────────────────────────┐
│   ChatWindow ( façade，50 行)           │
│   - open/close/sendMessage 公开 API     │
│   - 事件路由: this.eventBus.emit()      │
│   - 状态快照: this.stateProvider.get()  │
├─────────────────────────────────────────┤
│   ChatEventBus (新，单例)               │
│   - message:received                     │
│   - session:changed                      │
│   - soul:switched                        │
│   - research:started                     │
│   - 控制器间通信，解耦                   │
├─────────────────────────────────────────┤
│   ChatState (新，单例)                  │
│   - messages: ChatMessage[]              │
│   - currentSessionId: string             │
│   - soulId: string                       │
│   - internalState: 'idle'\|'thinking'    │
│   - 单源事实，所有控制器读写统一入口    │
├─────────────────────────────────────────┤
│   子控制器 (均通过事件总线通信)         │
│   ├─ ChatInputHandler (原 InputController)  |
│   ├─ ChatSessionManager (原 SessionManager) |
│   ├─ ChatSidebarUI (原 SidebarController)   |
│   ├─ MessageRenderController (新，合并 VirtualList+MessageRenderer) |
│   ├─ ResearchFlowController (原 ResearchController) |
│   ├─ ApprovalUIController (原 ApprovalCard) |
│   ├─ SetupWizardController (原 SetupWizard) |
│   ├─ ToolProgressController (原 ToolProgressManager) |
│   ├─ AgentExecutionProxy (原 AgentExecutor) |
│   └─ WindowLifecycle (新，管理窗口事件)    │
└─────────────────────────────────────────┘
```

**关键改进**:

1. **ChatWindow 瘦身至 200 行以内**:
```typescript
class ChatWindow {
  private eventBus = ChatEventBus.getInstance();
  private state = ChatState.getInstance();

  async initialize(window: Window): Promise<void> {
    await this.state.initialize();
    this.eventBus.on('message:send', this.handleSend);
    this.eventBus.on('session:switch', this.handleSwitch);
    // ... 仅绑定关键事件
  }

  destroy(): void {
    this.eventBus.offAll(this);
    this.state.destroy();  // 状态清理
    // 窗口关闭由 WindowLifecycle 控制器负责
  }
}
```

2. **状态集中化**: 所有状态通过 `ChatState` 访问，禁止直接字段访问。

3. **完整 destroy 链**: 每个控制器实现 `destroy()`，`ChatWindow.destroy()` 遍历调用。

**工期**: 7.5 天（1.5 周），**风险: 中**（已部分解耦，可增量迁移）

---

### 1.3 Providers/AI 模块 (`src/core/ai/` + `src/core/channel/`)

**文件清单**:

**AI Provider** (5 文件):
```
AIProviderRegistry.ts  865 行  🟡 生命周期未定义
RequestQueue.ts        98  行  ✅ 优秀
ModelRouter.ts        58  行  ✅ 完美 façade
CostTracker.ts         待读  -   待审计
EmbeddingsManager.ts  待读  -   待审计
```

**Channel** (17 文件):
```
BaseChannel.ts        136 行  ✅ 良好抽象
WebSocketChannel.ts   138 行  ✅ 良好实现
HTTPPollingChannel.ts 169 行  🔴 P0 Bug (空 catch)
WebSocketManager.ts   309 行  🟡 错误处理弱
HTTPClient.ts        213 行  🔴 P0 Bug (状态码缺失)
DiscordChannel.ts    191 行  🟢 依赖基类
TelegramChannel.ts   78  行  🟢 依赖基类
SlackChannel.ts      待读  -   依赖基类
MatrixChannel.ts     待读  -   依赖基类
WeComChannel.ts      待读  -   依赖基类
DingTalkChannel.ts   待读  -   依赖基类
LINEChannel.ts       待读  -   依赖基类
ChannelManager.ts    134 行  🟢 基本良好
utils/:
  RateLimiter.ts     待读  -   待审计
  MessageFormatter.ts待读  -   待审计
```

**P0 紧急 Bug**:

#### Bug 1: HTTPClient 缺失状态码检查

**文件**: `HTTPClient.ts:136-147`

**问题**:
```typescript
const response = await Zotero.HTTP.request(...);
return response.response as T;  // ❌ 未检查 response.status
```

**影响**: 所有 HTTP 调用（401/404/429/500）被当作成功，`response.response` 可能是错误页面，调用方解析失败崩溃。

**修复** (原则 3: 编辑而非重写):
```diff
  const response = await Zotero.HTTP.request(
    method, url, { headers: enhancedHeaders, body, responseType, timeout }
  );

+ if (response.status >= 400) {
+   const error = new Error(`HTTP ${response.status}: ${response.statusText || 'Request failed'}`);
+   (error as any).status = response.status;
+   (error as any).responseBody = response.response;
+   throw error;
+ }
  return response.response as T;
```

**验证**: 所有 channel 和 provider 的 HTTP 调用会正确抛出异常，被 `RequestQueue` 或调用方 catch 后重试。

---

#### Bug 2: HTTPPollingChannel 静默失败

**文件**: `HTTPPollingChannel.ts:93-97`

**问题**:
```typescript
try {
  await this.pollOnce();
} catch (e) {
  // ❌ 空 catch，polling 停止更新，无日志
}
```

**影响**: Telegram/Matrix 等首次 poll 失败后停更，用户无感知。

**修复**:
```diff
  try {
    await this.pollOnce();
  } catch (e) {
+   Zotero.debug(`[Leadero] Polling error in ${this.id}: ${e.message}`);
+   this.onPollError?.(e);  // 调用可选的钩子
  }
```

**扩展**: `onPollError` 钩子已在基类定义（第 167 行），只是子类未利用。

---

**其他问题**:

- **WebSocketManager 错误吞没** (第 208-210 行): `onerror` 仅回调不记录日志 → 建议至少 `Zotero.debug`
- **ChannelManager 宽泛 catch** (第 57-58, 72-73 行): channel 启动/停止失败无日志
- **AIProviderRegistry 生命周期** (第 820-836 行): `invalidateProvider` 尝试调用 `destroy()` 但 `UnifiedAIProvider` 未实现，使用 `any` 绕过类型检查 → 应添加可选的 `destroy()` 到 `IAIProvider` 接口

**重构级别**:
- HTTPClient: 🔴 P0 紧急小重构 (0.5 天)
- HTTPPollingChannel: 🔴 P0 紧急小重构 (0.5 天)
- 其他: 🟡 P2 小优化 (1 天)

---

### 1.4 Skills 模块 (`src/core/skill/`)

**文件清单** (45 文件):
```
SkillManager.ts              593 行  🟡 代码重复
builtin/
  registry.ts                685 行  🟡 撤销臃肿
  definitions.ts             待读    -
  handlers/ (15 文件)        ~3000 行 ✅ 已拆分良好
  atomic/ (10 文件)          ~800  行 ✅ 已拆分良好
  feedSkills.ts              待读    -
  duplicateSkills.ts         待读    -
  retractionSkills.ts        待读    -
```

**问题 1: SkillManager 代码重复**

**文件**: `SkillManager.ts:350-430`

`toAITools()` 和 `toReadOnlyTools()` 逻辑重复 90%，仅过滤条件不同。

**重构** (原则 7: 保持简单):
```typescript
private buildToolDefinitions(
  includeAll: boolean  // true → 所有技能，false → 排除写操作/chat排除
): AITool[] {
  const disabled = JSON.parse((getPref("skills.disabled") as string) || "[]");
  return Array.from(this.skills.values())
    .filter(s => {
      if (disabled.includes(s.id)) return false;
      if (!includeAll && SkillManager.WRITE_SKILL_IDS.has(s.id)) return false;
      if (!includeAll && SkillManager.CHAT_EXCLUDED_CATEGORIES.has(s.category || "")) return false;
      return true;
    })
    .map(skill => {
      // 共享的构建逻辑
      const desc = skill.format === "prompt" && skill.whenToUse
        ? `${skill.description}\n\nWhen to use: ${skill.whenToUse}`
        : skill.description;
      const description = skill.format === "prompt" ? `[Prompt Skill] ${desc}` : desc;
      const schema = { type: "object", properties: Object.fromEntries(
        skill.parameters.map(p => [p.name, {
          type: p.type, description: p.description,
          ...(p.enum ? { enum: p.enum } : {})
        }])
      ), required: skill.parameters.filter(p => p.required).map(p => p.name) };
      return { type: "function", function: { name: skill.id, description, parameters: schema, inputSchema: schema } };
    });
}

toAITools(): AITool[] {
  return this._applyProviderHealth(this.buildToolDefinitions(true));
}

toReadOnlyTools(): AITool[] {
  return this._applyProviderHealth(this.buildToolDefinitions(false));
}
```

**收益**: -30 行，维护点减少 1 个
**风险**: 低

---

**问题 2: registry.ts 撤销逻辑臃肿 (222 行)**

`capturePreState` 和 `captureUndo` 用 `switch (toolName)` 处理 15+ 工具，违反开闭原则。

**重构: 策略模式** (原则 7: 简单直接):

```typescript
// 新文件: src/core/skill/UndoStrategy.ts
interface UndoStrategy {
  capturePreState(args: any): Promise<any>;
  createUndoAction(args: any, result: any, preState: any): { description: string; revert: () => Promise<void> } | null;
}

class UpdateTagsStrategy implements UndoStrategy { /* ... */ }
class UpdateItemFieldStrategy implements UndoStrategy { /* ... */ }
// ... 每个工具一个类

// UndoStrategyRegistry.ts
const STRATEGIES: Record<string, UndoStrategy> = {
  "update-tags": new UpdateTagsStrategy(),
  "update-item-field": new UpdateItemFieldStrategy(),
  // ...
};

export const UndoManager = {
  async capture(toolName: string, args: any) {
    return STRATEGIES[toolName]?.capturePreState(args) ?? null;
  },
  async createAction(toolName: string, args: any, result: any, preState: any) {
    return STRATEGIES[toolName]?.createUndoAction(args, result, preState) ?? null;
  }
};
```

`registry.ts` 简化为:
```typescript
async capturePreState(toolName, args) {
  return UndoManager.capture(toolName, args);
}
async captureUndo(toolName, args, result, preState) {
  return UndoManager.createAction(toolName, args, result, preState);
}
```

**收益**: registry 从 685 行减至 ~50 行，新增工具只需添加 Strategy 类
**风险**: 低（新旧可并存，逐步迁移）

---

### 1.5 Research 模块 (`src/core/research/`)

**文件清单** (9 文件):
```
ResearchOrchestrator.ts  待读  -   核心协调器
ResearchGraphTracker.ts 待读  -   图谱追踪
CitationNetwork.ts      待读  -   引用网络
ConceptTracker.ts       待读  -   概念追踪
JournalAdvisor.ts       待读  -   期刊推荐
LiteratureReview.ts     待读  -   文献综述
DictionaryManager.ts    待读  -   词典管理
types.ts                待读  -   类型定义
prompts.ts              待读  -   提示词模板
```

**架构观察**:
- Research 流程在 `ChatWindow.ts` 中启动（第 744-1061 行），但实际执行在 `ResearchOrchestrator`
- 状态分散: `ChatWindow.researchState` + `ResearchOrchestrator` 内部状态
- 进度通知: 通过回调 `(event) => this.updateResearchProgress(event)` 传递

**潜在问题**:
1. 状态不一致风险（ChatWindow 和 Orchestrator 状态不同步）
2. 取消/中断处理不完整
3. 错误恢复机制缺失

**建议审计**:
- 读取 `ResearchOrchestrator.ts` 检查状态管理
- 检查 cancel 逻辑是否贯穿所有层
- 验证进度事件是否可能丢失

**重构级别**: 🟡 中（3 天，需完整阅读后评估）

---

### 1.6 Memory 模块 (`src/core/memory/`)

**文件清单** (8 文件):
```
ChatHistoryStore.ts     待读  -   会话存储
MemoryStore.ts          待读  -   记忆存储
MemoryManager.ts        待读  -   记忆管理
ProfileBuilder.ts       待读  -   画像构建
ProfileExtractor.ts     待读  -   画像提取
ProfileManager.ts       待读  -   画像管理
textSimilarity.ts       待读  -   相似度算法
SessionSummarizer.ts    待读  -   会话摘要
```

**观察**:
- 功能清晰分层：存储层（Store）→ 管理层（Manager）→ 构建器（Builder）
- `ChatHistoryStore` 被 `ChatWindow`、`SessionManager` 多處使用
- `ProfileManager` 被 `SkillManager` 调用

**潜在问题**:
1. 数据库事务是否正确？（SQLite 并发）
2. JSON 解析是否有 try-catch？（存储用户数据）
3. 内存缓存策略（MemoryStore）

**建议审计**:
- 读取 `ChatHistoryStore.ts` 检查 SQL 安全性
- 检查 `ProfileManager.ts` 的 JSON 处理
- 审计 `MemoryStore` 的缓存淘汰策略

**重构级别**: 🟡 小中（2 天）

---

### 1.7 Utils/Config/DB 模块 (`src/utils/`, `src/core/zotero/`)

**文件清单**:
```
utils/
  prefs.ts              32 行  ✅ 完美
  logger.ts             19 行  ✅ 完美
  locale.ts             待读  -   待审计
  encoding.ts           待读  -   待审计
  progressQueue.ts      待读  -   待审计
  icons.ts              待读  -   待审计
  path.ts               待读  -   待审计
  helpers.ts            待读  -   待审计
  markdown.ts           待读  -   待审计
  diffPreview.ts        待读  -   待审计
  citationJump.ts       待读  -   待审计
  Semaphore.ts          待读  -   待审计
  filePicker.ts         待读  -   待审计
config/
  ConfigManager.ts      待读  -   待审计
zotero/
  feedAdapter.ts        待读  -   待审计
  duplicateAdapter.ts   待读  -   待审计
```

**优先级**:
- `ConfigManager.ts`: 集中管理 AI 模型配置，需审计 pref 键名一致性（原则: pref 键名必须与 prefs.js 完全一致）
- `path.ts`: 路径处理，Windows/Linux 兼容性
- `locale.ts`: i18n 实现，检查 getString 使用

**重构级别**: 🟢 低（1 天审计）

---

## Part 2: 文件重构程度汇总表

### 2.1 按模块统计

| 模块 | 文件数 | 🔴 P0 | 🟠 P1 | 🟡 P2 | 🟢 P3 | 总工日 |
|------|-------|-------|-------|-------|-------|--------|
| Agents | 10 | 0 | 1 (AgentEngine) | 0 | 1 | 12 |
| UI Chat | 23 | 0 | 1 (ChatWindow) | 0 | 3 | 7.5 |
| Providers/AI | 12 | **2** | 0 | 1 | 1 | **1+** |
| Channels | 17 | **2** | 0 | 0 | 2 | **1+** |
| Skills | 45 | 0 | 0 | 2 | 0 | 2 |
| Research | 9 | 0 | 0 | 1 | 0 | 3 |
| Memory | 8 | 0 | 0 | 1 | 0 | 2 |
| Utils/Config | 15 | 0 | 0 | 0 | 1 | 1 |
| 其他 Core | ~40 | 0 | 0 | 0 | ~5 | Ongoing |
| **总计** | **~180** | **4** | **2** | **5** | **~10** | **~30d** |

> 注: P0 为 Bugfix，不增加架构重构工日；总工日为各 P1+P2 累加，考虑并行可压缩至 ~20d。

---

### 2.2 单个文件重构级别

| 文件路径 | 行数 | 级别 | 原因 |
|---------|------|------|------|
| **AgentEngine.ts** | 812 | 🔴 大重构 | God Object，11 个职责 |
| **ChatWindow.ts** | 1900 | 🔴 大重构 | God Object，20+ 职责，destroy 不完整 |
| AIProviderRegistry.ts | 865 | 🟡 中重构 | 生命周期未定义，destroy 未实现 |
| SkillManager.ts | 593 | 🟡 小重构 | toAITools/toReadOnlyTools 代码重复 |
| registry.ts (builtin) | 685 | 🟡 中重构 | capturePreState/captureUndo 臃肿（222 行） |
| HTTPClient.ts | 213 | 🔴 P0 Bugfix | 缺失状态码检查 |
| HTTPPollingChannel.ts | 169 | 🔴 P0 Bugfix | 空 catch 块静默失败 |
| WebSocketManager.ts | 309 | 🟡 小优化 | onerror 无日志 |
| ChannelManager.ts | 134 | 🟢 小优化 | catch 块宽泛无日志 |
| AgentRouter.ts | 308 | 🟢 良好 | 设计清晰，仅 seedDefaults 可配置化 |
| AgentSessionManager.ts | 104 | 🟢 小优化 | `cleanupInterval: any` 类型收窄 |
| RequestQueue.ts | 98 | ✅ 完美 | 简洁正确 |
| ModelRouter.ts | 58 | ✅ 完美 | façade 典范 |
| BaseChannel.ts | 136 | ✅ 良好 | 抽象设计佳 |
| WebSocketChannel.ts | 138 | ✅ 良好 | 继承结构清晰 |
| **其余 ~150 文件** | - | 🟢 待审计 | 局部问题 |

---

## Part 3: 架构热点图

### 3.1 高复杂度区域

```
┌─────────────────────────────────────────────────────────┐
│  热点 1: AgentEngine (812 行)                          │
│  位置: src/core/agent/AgentEngine.ts                    │
│  圈复杂度: ~40 (方法 executeInternal 400 行)           │
│  依赖: 12 个外部模块                                     │
│  风险: 高（核心路径）                                   │
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│  热点 2: ChatWindow (1900 行)                          │
│  位置: src/ui/chat/ChatWindow.ts                        │
│  圈复杂度: ~50 (sendMessage 150 行，handleResearch 250 行)│
│  依赖: 15+ 子控制器                                      │
│  风险: 高（UI 核心）                                    │
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│  热点 3: AIProviderRegistry (865 行)                   │
│  位置: src/core/ai/AIProviderRegistry.ts                │
│  圈复杂度: ~25                                        │
│  依赖: 配置、provider 动态创建                          │
│  风险: 中（动态 provider 缓存）                         │
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│  热点 4: SkillRegistry (685 行)                        │
│  位置: src/core/skill/builtin/registry.ts               │
│  圈复杂度: ~30 (captureUndo 200 行)                    │
│  依赖: 15+ handler 模块                                 │
│  风险: 中（撤销逻辑集中）                               │
└─────────────────────────────────────────────────────────┘
```

---

### 3.2 依赖关系关键路径

```
┌────────────────────────────────────────────────────────────┐
│  用户操作 → ChatWindow → AgentEngine → AIProviderRegistry │
│                              ↓                            │
│                         SkillManager → executeSkill       │
│                              ↓                            │
│                         Tool calls → DB/HTTP/Zotero       │
│                                                             │
│  关键依赖链: ChatWindow 依赖 15+ 子控制器                   │
│            AgentEngine 依赖 12+ 服务                        │
│            SkillManager 依赖 30+ handler                    │
└────────────────────────────────────────────────────────────┘
```

**风险**: ChatWindow 和 AgentEngine 为**双向依赖**（ChatWindow 调用 AgentEngine，AgentExecutor 又回调 ChatWindow）→ 循环依赖。

**解决**: 引入事件总线或接口抽象打破循环。

---

## Part 4: 重构优先级与路线图

### 4.1 优先级矩阵

```
高影响 ┌───────────────────────────────────────────┐
      │ 🔴 HTTPClient Bug (P0)                     │ ← 立即
      │ 🔴 HTTPPollingChannel Bug (P0)             │ ← 立即
      │ 🟠 AgentEngine 拆分 (P1)                   │ ← 核心
      │ 🟠 ChatWindow 拆分 (P1)                    │ ← 核心
中影响 ├───────────────────────────────────────────┤
      │ 🟡 SkillManager 代码重复 (P2)              │
      │ 🟡 Undo 策略模式 (P2)                      │
      │ 🟡 Research 状态管理 (P2)                  │
低成本 └────────────┬──────────────────────────────┘
              低成本           高成本
```

---

### 4.2 分阶段路线图

**Phase 0: 紧急 Bug 修复 (1 天)**

- [x] **Bug 1**: HTTPClient 状态码检查 (0.5h)
  - 位置: `HTTPClient.ts:147`
  - 修改: 插入 `if (response.status >= 400) throw ...`
  - 测试: 模拟 404/429 响应验证

- [x] **Bug 2**: HTTPPollingChannel 空 catch (0.5h)
  - 位置: `HTTPPollingChannel.ts:96`
  - 修改: 添加 `Zotero.debug` 日志 + `onPollError` 钩子
  - 测试: 模拟 poll 失败检查日志

- [ ] 统一空 catch 块 (1h)
  - 全局搜索 `catch {}` 添加日志

---

**Phase 1: 核心架构重构 (4 周)**

*Track A: AgentEngine 拆分 (12 天)*

- [ ] Week 1: 提取 ToolCallManager + ContextManager (4 天)
  - `ToolCallManager`: 从 `AgentEngine.runToolCallsConcurrently` 提取
  - `ContextManager`: 从 `contextCompactor` 和 `summarizeConversation` 提取
  - 单元测试每个组件

- [ ] Week 2: 提取 ErrorHandler + StateMachine (4 天)
  - `ErrorHandler`: 封装 `isRecoverableError`/`getRetryDelay`/`extractErrorMessage`
  - `AgentStateMachine`: 状态转换逻辑
  - 集成测试状态流转

- [ ] Week 3: 创建 ReActLoop + AgentExecutor (4 天)
  - `ReActLoop`: 纯循环，无状态
  - `AgentExecutor`: 编排层
  - E2E 测试：完整 ReAct 流程

- [ ] Week 4: AgentEngine 改为 façade + 清理 (4 天)
  - `AgentEngine` 简化为单行转发
  - 全量测试，无回归

*Track B: ChatWindow 拆分 (可并行，7.5 天)*

- [ ] Week 1: 定义接口 + 状态集中化 (2 天)
  - 创建 `ChatController` 接口
  - 创建 `ChatState` 单例
  - 迁移状态到 `ChatState`

- [ ] Week 2: 子控制器独立化 (3 天)
  - 每个子控制器实现 `ChatController`
  - 移除对 `ChatWindow` 私有字段的访问
  - 改为通过 `ChatState` 或事件通信

- [ ] Week 3: destroy 链完整化 + 测试 (2.5 天)
  - 实现每个控制器的 `destroy()`
  - 内存泄漏测试（开/关窗口 100 次）
  - 手动 UI 测试

---

**Phase 2: 技能与业务逻辑优化 (1 周)**

- [ ] SkillManager 提取 `buildToolDefinitions` (0.5 天)
- [ ] Undo 策略模式提取 (1.5 天)
- [ ] Research 状态集中化审计 (2 天)
- [ ] Memory 模块事务完整性检查 (1 天)
- [ ] ConfigManager pref 键名一致性检查 (0.5 天)

---

**Phase 3: 质量提升 (持续)**

- [ ] 所有 `any` 类型收窄（使用 `unknown` 或具体类型）
- [ ] 空 catch 块统一为 `Zotero.debug` 或向上传播
- [ ] 定时器/监听器完整审计（确保 100% 清理）
- [ ] 单元测试覆盖率 70% → 85%
- [ ] 集成测试补充 E2E 场景

---

### 4.3 并行策略

```
时间线 (周)    W1    W2    W3    W4    W5    W6
            │─────│─────│─────│─────│─────│─────│
AgentEngine │ Phase1 │ Phase2 │ Phase3 │ Phase4 │
            │ (4d)  │ (4d)  │ (4d)  │ (4d)  │
            ↓
ChatWindow  │ Phase1 │ Phase2 │
            │ (2d)  │ (3d)  │ (2.5d)│
            ↓
Skills      │       │       │   Phase2 (5d)   │
            ↓
Research    │       │       │   Phase2 (3d)   │
```

**建议**: 两人并行，A 负责 AgentEngine，B 负责 ChatWindow，完成后合并。

---

## Part 5: 风险与回滚

### 5.1 AgentEngine 拆分风险

**风险点**:
- 核心执行路径，影响 100% AI 调用
- ReAct 循环 400 行逻辑难以 100% 覆盖测试
- 状态机并发问题可能间歇性出现

**缓解**:
1. 每个子组件独立单元测试（mock provider）
2. 集成测试覆盖 3+ 轮工具调用场景
3. 新旧实现并存，通过 `AgentEngine.v2Enabled` feature flag 切换
4. 分阶段提交，每阶段运行 `npm test`

**回滚**:
```typescript
// 保留旧实现
class AgentEngineV1 { /* 812 行旧代码 */ }
class AgentEngineV2 { /* 新拆分架构 */ }
const AgentEngine = config.v2Enabled ? new AgentEngineV2() : new AgentEngineV1();
```

---

### 5.2 ChatWindow 拆分风险

**风险点**:
- UI 状态分散导致渲染不一致
- 事件总线通信可能丢失事件
- destroy 链遗漏导致内存泄漏

**缓解**:
1. `ChatState` 单源，所有 UI 响应式更新
2. 事件总线记录日志，便于调试
3. 内存测试：开/关窗口 100 次，监控 `Zotero.Promise` 内存
4. 手动测试清单：所有按钮、命令、研究流程

**回滚**:
- 增量迁移，一次一个控制器
- 保留 `ChatWindow` 直接调用旧方法作为后备

---

## Part 6: 引用链检查（原则 5）

在修改前已验证的关键依赖：

**HTTPClient 依赖**:
- 被 8 个 channel 使用: `DiscordChannel`, `TelegramChannel`, `SlackChannel`, `MatrixChannel`, `WeComChannel`, `DingTalkChannel`, `LINEChannel`, `ChannelManager`
- 被 `AIProviderRegistry.UnifiedAIProvider.generateImage` 使用 (第 608 行)
- 被 `WebSocketManager` 不直接依赖（使用原生 WebSocket）

**HTTPPollingChannel 依赖**:
- 子类: `TelegramChannel`, `MatrixChannel` (可能还有其他)
- 基类正确，子类仅实现 `pollOnce` 和 `getPollInterval`

**修改影响**:
- HTTPClient 状态码检查 → 所有 channel 和 `generateImage` 的 HTTP 调用现在会正确抛出异常，但已在 `RequestQueue` 和调用方 catch 块中处理 → **安全**
- HTTPPollingChannel 添加日志 → 无功能变更，仅增强可观测性 → **安全**

---

## Part 7: 结论与建议

### 7.1 立即执行 (P0)

1. **HTTPClient 状态码检查** - 0.5 小时
2. **HTTPPollingChannel 错误日志** - 0.5 小时
3. **统一空 catch 块日志** - 1 小时

**总**: ≤ 2 小时，立即可完成。

---

### 7.2 本迭代 (P1)

**并行启动**:
- Track A: AgentEngine 拆分 (12 天)
- Track B: ChatWindow 拆分 (7.5 天)

**总人力**: 2 人 × 4 周 = 8 人天（实际工作并行化后约 20 天工期压缩至 10 天）

---

### 7.3 下迭代 (P2)

- Skill 系统优化 (2 天)
- Research 状态审计 (3 天)
- Memory 模块审计 (2 天)

---

### 7.4 持续 (P3)

- 类型收窄、测试覆盖、代码审查清单

---

**报告结束**
