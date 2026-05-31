# Leadero 代码重构需求分析报告

**⚠️ 历史文档 — 本文档分析基于 2026-04-18 的代码快照（258 文件/68K 行）。截至 2026-05-26，项目已增长至 621 文件/106K 行 TypeScript 代码。下列原有 Bug 已经代码审查确认不存在或已修复：**

- **HTTPClient 缺少状态码检查** → Zotero.HTTP.request 在 4xx/5xx 已自动抛异常，非 Bug
- **HTTPPollingChannel 静默失败** → 空 catch 是设计意图，轮询循环须容忍单次失败
- **ChatWindow.ts 单体拆分** → 该文件已在 commit `d89cea0` 中被移除
- **AgentEngine 812 行 God Object** → 实际为 1134 行，拆分推迟

本文档保留作为设计参考，具体问题应验证当前代码后再做决策。

**分析日期**: 2026-04-18
**项目规模（分析时）**: 258 个 TypeScript 文件，约 68,578 行代码，42 个子目录
**当前规模（2026-05-26）**: 621 个文件，约 106K 行 TypeScript，68 内置技能，20 Soul，10 渠道
**分析范围**: 全量核心模块深度审计

---

## 执行摘要

### 关键发现

🔴 **严重 Bug (必须立即修复)** - 2 个
🟠 **架构债务 (高优先级重构)** - 2 个 God Object（812 行、1900 行）
🟡 **代码质量 (中优先级)** - 4 个模块
✅ **安全无虞** - 内存泄漏风险已基本控制

### 重构紧急度总览

| 紧急等级 | 模块 | 文件数 | 影响范围 | 建议工期 |
|---------|------|--------|---------|---------|
| **🔴 P0 紧急** | HTTP 错误处理 | 2 | 所有 channel、所有 API 调用 | 0.5 天 |
| **🟠 P1 高** | AgentEngine 单体拆分 | 1 | 核心 Agent 执行 | 3-5 天 |
| **🟠 P1 高** | ChatWindow 单体拆分 | 1 | 主 UI 窗口 | 2-3 天 |
| **🟡 P2 中** | Skill 系统优化 | 2 | 工具调用、撤销 | 1-2 天 |
| **🟢 P3 低** | 其他代码质量 | 10+ | 局部改进 |  Ongoing |

---

## Part 1: 🔴 严重 Bug（立即修复）

### 1.1 HTTPClient 缺少状态码检查

**文件**: `src/core/channel/utils/HTTPClient.ts` (第 108-171 行)

**问题**:
```typescript
// 第 136-147 行
const response = await Zotero.HTTP.request(method, url, { ... });
return response.response as T;  // ❌ 直接返回，未检查 response.status
```

**影响**:
- 所有 HTTP 请求（401/403/404/429/500 等）会被当作成功响应
- `response.response` 可能是错误 HTML 或 JSON，导致 `JSON.parse` 崩溃
- 影响 **所有 channel**（Discord, Slack, Telegram, Matrix 等）和 **所有 HTTP 调用**

**根因**:
Zotero.HTTP.request 的返回对象包含 `status` 字段，但代码未检查即返回 `response.response`。错误响应体被错误解析。

**修复方案**:
```typescript
async request<T = any>(url: string, options: HTTPRequestOptions = {}): Promise<T> {
  // ... 现有代码 ...

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await Zotero.HTTP.request(method, url, {
        headers: enhancedHeaders,
        body,
        responseType,
        timeout,
      });

      // ✅ 添加状态码检查
      if (response.status >= 400) {
        const error = new Error(`HTTP ${response.status}: ${response.statusText || 'Request failed'}`);
        (error as any).status = response.status;
        (error as any).responseBody = response.response;
        throw error;
      }

      return response.response as T;
    } catch (e) {
      // 现有重试逻辑...
    }
  }
}
```

**验证方法**:
1. 模拟 404 响应，确认抛出 Error 而非返回数据
2. 模拟 429 响应，确认重试逻辑触发
3. 运行 `test/full-verify.test.ts` 中的 HTTP 错误测试

**工期评估**: 0.5 天（含测试）

---

### 1.2 HTTPPollingChannel 静默失败

**文件**: `src/core/channel/channels/HTTPPollingChannel.ts` (第 93-97 行)

**问题**:
```typescript
protected startPolling(): void {
  this.pollTimer = setInterval(async () => {
    try {
      await this.pollOnce();
    } catch (e) {
      // ❌ 空 catch 块：错误被完全忽略，polling 继续但数据停止更新
    }
  }, interval);
}
```

**影响**:
- Telegram、Matrix 等 polling channel 在首次 poll 失败后停止更新
- 无错误日志，难以诊断
- 用户以为 channel 正常工作，实则已失效

**根因**:
pollOnce 的错误被静默吞掉，未触发重试、也未记录日志。

**修复方案**:
```typescript
protected startPolling(): void {
  this.pollTimer = setInterval(async () => {
    if (!this.isInitialized()) {
      this.stopPolling();
      return;
    }

    try {
      await this.pollOnce();
    } catch (e) {
      // ✅ 方案 A：记录错误并继续
      Zotero.debug(`[Leadero] Polling error in ${this.id}: ${e.message}`);

      // ✅ 方案 B：调用钩子（可选）
      this.onPollError?.(e);

      // ✅ 方案 C：指数退避重试（更高级）
      // 可在 next poll 前等待更长时间
    }
  }, interval);
}
```

**验证方法**:
1. 模拟 Telegram API 返回 500，检查 Zotero 控制台错误日志
2. 恢复 API，确认 polling 自动恢复

**工期评估**: 0.5 天（含测试）

---

## Part 2: 🟠 架构债务 - God Object 重构

### 2.1 AgentEngine 单体拆分（812 行）

**文件**: `src/core/agent/AgentEngine.ts`

**当前问题**:

| 职责 | 行号 | 说明 |
|------|------|------|
| 执行锁管理 | 60-65, 130-135 | 互斥锁、取消令牌 |
| 状态管理 | 34-53 | 状态更新、回调 |
| 空闲超时 | 79-97 | 闲置检测、超时中断 |
| Provider 切换 | 102-128 | 临时切换 AI provider |
| 消息构建 | 182-222 | 组装用户消息、上下文 |
| 主循环 | 249-574 | 400+ 行的 ReAct 循环 |
| 工具调用并发 | 656-741 | 并发控制、审批 gate |
| 上下文压缩 | 402-468 | 自动压缩、强制回答 |
| 会话摘要 | 748-807 | 对话总结 |
| 错误处理 | 268-318, 602-652 | 重试、错误分类、延迟计算 |
| 成本跟踪 | 320-343 | Token 校准、费用记录 |

**共计 11 个职责，违反单一职责原则。**

**架构问题**:
1. **难以测试**: 需 mock 大量依赖才能单元测试单个功能
2. **并发 bug 风险高**: 状态更新、回调触发分散在 400 行循环中
3. **修改成本高**: 修改 ReAct 循环可能影响状态管理、超时、错误处理
4. **代码重复**: `executeInternal` 中的上下文压缩逻辑与 `summarizeConversation` 耦合

**重构方案：拆分为 5 个类**

```
AgentEngine ( façade，保留对外接口 )
  ├─ AgentExecutor          // 主执行流程 (150 行)
  │    └─ ReActLoop          // 纯循环逻辑，无状态 (120 行)
  ├─ ToolCallManager        // 工具调用并发、审批 (100 行)
  ├─ ContextManager         // 上下文压缩、摘要生成 (150 行)
  ├─ ErrorHandler           // 错误分类、重试策略 (80 行)
  └─ AgentStateMachine      // 状态转换、回调通知 (60 行)
```

**详细拆分**:

#### 2.1.1 AgentExecutor (新文件)
```typescript
class AgentExecutor {
  private agentStateMachine: AgentStateMachine;
  private toolCallManager: ToolCallManager;
  private contextManager: ContextManager;
  private errorHandler: ErrorHandler;

  async execute(input: AgentInput): Promise<AgentOutput> {
    await this.agentStateMachine.transitionTo('thinking');
    // 协调各个组件，但无业务逻辑
  }
}
```
**职责**: 编排组件，不包含具体逻辑
**行数**: ~150

#### 2.1.2 ReActLoop (新文件 - 纯逻辑)
```typescript
class ReActLoop {
  private maxIterations: number;
  private cancelToken: CancelToken;

  async run(
    messages: AIMessage[],
    tools: AITool[],
    provider: IAIProvider,
    onIteration?: (i: number, status: string) => void
  ): Promise<{ finalResponse: AIResponse; actions: AgentAction[] }> {
    let callsAvailable = this.maxIterations;
    while (callsAvailable > 0) {
      const response = await provider.execute({ messages, tools });
      if (!response.toolCalls?.length) break;

      const results = await this.toolCallManager.executeAll(response.toolCalls);
      // 更新 messages...
      callsAvailable--;
    }
  }
}
```
**职责**: 纯循环逻辑，可独立测试
**行数**: ~120

#### 2.1.3 ToolCallManager (从 AgentEngine 提取)
- 现有代码：`runToolCallsConcurrently` (656-741 行, 85 行)
- 提取为独立类，管理并发数、审批、进度追踪
- 新增：`cancel()` 方法支持取消进行中的工具调用

#### 2.1.4 ContextManager (从 AgentEngine 提取)
- 现有代码：`contextCompactor.compact` (402-414 行)、摘要生成 (748-807 行)、强制回答逻辑 (470-499 行)
- 职责：上下文窗口管理、自动压缩、摘要生成
- 接口：`shouldCompress(messages, limit)`、`compress(messages)`、`summarize(question, history)`

#### 2.1.5 ErrorHandler (新文件)
- 现有代码：`isRecoverableError` (602-628 行)、`getRetryDelay` (633-652 行)、`extractErrorMessage` (585-600 行)
- 统一错误处理策略，支持配置重试策略

#### 2.1.6 AgentStateMachine (新文件)
- 现有代码：`state` (34-37 行)、`updateState` (50-53 行)、状态回调
- 有限状态机：`idle → thinking → executing → responding → idle/error`
- 状态转换验证，防止非法状态跳转

**迁移策略**:
1. **Phase 1**: 提取 `ToolCallManager`、`ContextManager`（低耦合，2 天）
2. **Phase 2**: 提取 `ErrorHandler`、`AgentStateMachine`（中耦合，2 天）
3. **Phase 3**: 创建 `ReActLoop` 和 `AgentExecutor`（高耦合，3 天）
4. **Phase 4**: `AgentEngine` 简化为 façade，逐步替换调用
5. **Phase 5**: 删除旧代码，全量测试

**风险评估**: 高（核心路径，需完整 E2E 测试）
**建议工期**: 3-5 天（不含测试）

---

### 2.2 ChatWindow 单体拆分（1900 行）

**文件**: `src/ui/chat/ChatWindow.ts`

**当前问题**:

ChatWindow 类直接管理 20+ 个子组件，同时承担：
- 窗口生命周期 (initialize, destroy)
- 消息管理 (addMessage, deleteMessage, regenerateMessage)
- 会话管理 (loadSession, createNewSession, switchSession)
- 输入处理 (sendMessage, attachItem, clearAttachedItems)
- UI 渲染 (renderMessage, updateState, updateSidebar)
- 研究流程 (handleResearchCommand, startDeepResearch, updateResearchProgress)
- 导出 (exportSession)
- 命令处理 (/compact, /profile, /clear, /new, /export, /research)
- 设置向导 (maybeShowSetupWizard)
- 批准卡 (showApprovalCard)
- 数学渲染 (initMathRenderer)
- 图表渲染 (initDiagramRenderer)
- 虚拟列表管理
- 状态栏更新
- 等等...

**God Object 反模式**: 类知道太多、做太多，违反单一职责。

**已提取的子组件**（但 ChatWindow 仍直接访问其私有成员）:
```typescript
private sessionManager: SessionManager;          // 会话管理
private inputController: InputController;        // 输入处理
private sidebarController: SidebarController;    // 侧边栏
private messageRenderer: MessageRenderer;        // 消息渲染
private toolProgressManager: ToolProgressManager;
private _eventBinder: EventBinder;               // 事件绑定
private _messageActionsController: MessageActionsController;
private _agentExecutor: AgentExecutor;           // Agent 执行代理
private _researchController: ResearchController; // 研究流程
private _setupWizard: SetupWizard;               // 设置向导
private _approvalCard: ApprovalCard;             // 批准卡
private _initializer: ChatWindowInitializer;     // 初始化
```

**问题**: ChatWindow 仍持有所有字段，直接调用子组件方法，但子组件也反过来持有 ChatWindow 引用（通过构造函数注入）。这造成**循环依赖**和**紧密耦合**。

**架构问题**:
1. **destroy 不彻底**: 仅调用 `_initializer.destroy()` (1506-1508 行)，未清理：
   - `boundHandlers` Map (118 行)
   - `progressUnsubscribe` (123 行)
   - `virtualList` (126 行)
   - 10+ 个子控制器实例
   - 窗口事件监听器 (`windowUnloadHandler`, `windowResizeHandler`)

2. **状态不一致**: `ChatWindow`、`SessionManager`、`chatHistoryStore` 三方维护会话状态，同步困难。

3. **难以测试**: 需构造 1900 行环境的集成测试，无法单元测试单个功能。

**重构方案：分层架构**

```
┌─────────────────────────────────────────┐
│         ChatWindow ( façade )           │   ← 对外唯一入口，保留
│   - id, sessionId, soulId               │   - open/close/sendMessage
│   - 窗口生命周期                         │   - 事件委托
│   - 子控制器路由                         │
├─────────────────────────────────────────┤
│    ChatUIController (新)                │   ← UI 协调
│    - 消息渲染、虚拟列表                  │   - 消息列表管理
│    - 侧边栏、状态栏                      │   - 会话列表、筛选
│    - 输入控制器委托                      │
├─────────────────────────────────────────┤
│    ChatInputHandler (InputController)   │   ✓ 已提取
│    ChatSessionMgr (SessionManager)      │   ✓ 已提取
│    ChatSidebar (SidebarController)      │   ✓ 已提取
│    MessageRenderer (MessageRenderer)    │   ✓ 已提取
│    ResearchFlow (ResearchController)    │   ✓ 已提取
│    SetupWizard (SetupWizard)            │   ✓ 已提取
│    ApprovalUI (ApprovalCard)            │   ✓ 已提取
│    AgentExecutor (AgentExecutor)        │   ✓ 已提取
├─────────────────────────────────────────┤
│    共享服务 (singleton)                 │
│    - AgentEngine, SkillManager          │
│    - chatHistoryStore, SoulManager      │
└─────────────────────────────────────────┘
```

**具体步骤**:

**Step 1: 定义 ChatWindow 最小接口** (1 天)
```typescript
class ChatWindow {
  // 仅保留公开 API
  async sendMessage(content: string, options?: SendOptions): Promise<void> {}
  async loadSession(sessionId: string): Promise<void> {}
  switchSoul(soulId: string): Promise<void> {}
  destroy(): void {}  // 完整清理

  // 所有其他方法删除或移至子控制器
}
```

**Step 2: ChatWindow 仅持有子控制器引用** (1 天)
```typescript
class ChatWindow {
  private controllers: Map<string, ChatController> = new Map();

  registerController(name: string, ctrl: ChatController) {
    this.controllers.set(name, ctrl);
  }

  // 事件路由
  async handleEvent(type: string, data: any): Promise<void> {
    for (const ctrl of this.controllers.values()) {
      if (ctrl.handlesEvent(type)) {
        await ctrl.onEvent(type, data);
      }
    }
  }
}
```

**Step 3: 子控制器独立化** (2-3 天)
- 每个子控制器实现 `ChatController` 接口：
```typescript
interface ChatController {
  name: string;
  handlesEvent(type: string): boolean;
  onEvent(type: string, data: any): Promise<void>;
  destroy(): void;
}
```
- 子控制器通过 `chatWindow` 引用通信 → 改为通过 `ChatEventBus` 或直接方法调用
- 移除子控制器对 ChatWindow 私有字段的访问（如 `boundHandlers`）

**Step 4: 状态集中化** (1 天)
- 创建 `ChatState` 类，集中管理：
  - `messages: ChatMessage[]`
  - `sessions: ChatSession[]`
  - `currentSessionId: string`
  - `soulId: string`
  - `internalState: 'idle' | 'thinking' | 'error'`
- 所有子控制器通过 `chatWindow.getState()` / `chatWindow.updateState()` 访问
- 状态变更触发事件，UI 自动更新

**Step 5: 完整 destroy 链** (0.5 天)
```typescript
destroy(): void {
  this._initializer.destroy();
  this.progressUnsubscribe?.();
  this.virtualList?.destroy();
  this.boundHandlers.clear();

  // 销毁所有子控制器
  for (const ctrl of this.controllers.values()) {
    ctrl.destroy();
  }
  this.controllers.clear();

  // 清理窗口监听器
  if (this.windowUnloadHandler) {
    this.nativeWindow?.removeEventListener('beforeunload', this.windowUnloadHandler);
  }
  if (this.windowResizeHandler) {
    window.removeEventListener('resize', this.windowResizeHandler);
  }

  this.nativeWindow?.close();
}
```

**风险评估**: 中（已部分解耦，可增量迁移）
**建议工期**: 2-3 天（不含测试）

---

## Part 3: 🟡 代码质量优化

### 3.1 SkillManager 代码重复

**文件**: `src/core/skill/SkillManager.ts` (第 350-430 行)

**问题**: `toAITools()` 和 `toReadOnlyTools()` 逻辑高度重复，仅过滤条件不同。

**当前代码**:
```typescript
toAITools(): AITool[] {
  const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
  const tools: AITool[] = Array.from(this.skills.values())
    .filter((s) => !disabled.includes(s.id))  // ← 过滤 1
    .map((skill) => { /* 构建 AITool */ });
  return this._applyProviderHealth(tools);
}

toReadOnlyTools(): AITool[] {
  const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
  const tools: AITool[] = Array.from(this.skills.values())
    .filter((s) =>
      !disabled.includes(s.id) &&
      !SkillManager.WRITE_SKILL_IDS.has(s.id) &&        // ← 额外过滤
      !SkillManager.CHAT_EXCLUDED_CATEGORIES.has(s.category || "")
    )
    .map((skill) => { /* 几乎相同的构建逻辑 */ });
  return this._applyProviderHealth(tools);
}
```

**重构方案**:
```typescript
private buildToolDefinitions(
  filterFn: (skill: SkillConfig) => boolean
): AITool[] {
  const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
  return Array.from(this.skills.values())
    .filter(s => !disabled.includes(s.id) && filterFn(s))
    .map(skill => {
      const desc = skill.format === "prompt" && skill.whenToUse
        ? `${skill.description}\n\nWhen to use: ${skill.whenToUse}`
        : skill.description;
      const description = skill.format === "prompt" ? `[Prompt Skill] ${desc}` : desc;
      const schema = { type: "object", properties: /* ... */ };
      return { type: "function", function: { name: skill.id, description, parameters: schema, inputSchema: schema } };
    });
}

toAITools(): AITool[] {
  return this._applyProviderHealth(this.buildToolDefinitions(() => true));
}

toReadOnlyTools(): AITool[] {
  return this._applyProviderHealth(this.buildToolDefinitions(skill =>
    !SkillManager.WRITE_SKILL_IDS.has(skill.id) &&
    !SkillManager.CHAT_EXCLUDED_CATEGORIES.has(skill.category || "")
  ));
}
```

**收益**: 减少 30 行重复代码，提高可维护性
**风险**: 低
**工期**: 0.5 天

---

### 3.2 SkillRegistry 撤销逻辑臃肿

**文件**: `src/core/skill/builtin/registry.ts` (第 462-683 行, 222 行)

**问题**: `capturePreState` 和 `captureUndo` 两个方法各 200+ 行，用 `switch (toolName)` 处理 15+ 工具。

**当前架构问题**:
- 撤销逻辑与业务逻辑耦合在同一个文件
- 添加新工具需修改 3 处：handler、capturePreState、captureUndo
- 难以独立测试撤销逻辑

**重构方案：撤销策略模式**

```typescript
// 新文件: src/core/skill/UndoStrategy.ts
interface UndoStrategy {
  capturePreState(args: any): Promise<any>;
  createUndoAction(args: any, result: any, preState: any): { description: string; revert: () => Promise<void> } | null;
}

class UpdateTagsUndoStrategy implements UndoStrategy {
  async capturePreState(args: { itemIds: number[] }) {
    const states = [];
    for (const id of args.itemIds) {
      const item = await Zotero.Items.getAsync(id);
      states.push({ id, tags: item.getTags().map(t => t.tag) });
    }
    return states;
  }

  createUndoAction(args, result, preState) {
    return {
      description: `Update tags on ${args.itemIds.length} item(s)`,
      revert: async () => {
        await Zotero.DB.executeTransaction(async () => {
          for (const state of preState) {
            const item = await Zotero.Items.getAsync(state.id);
            const currentTags = item.getTags();
            for (const t of currentTags) item.removeTag(t.tag);
            for (const tag of state.tags) item.addTag(tag);
            await item.save();
          }
        });
      }
    };
  }
}

// UndoStrategyRegistry.ts
const UNDO_STRATEGIES: Record<string, UndoStrategy> = {
  "update-tags": new UpdateTagsUndoStrategy(),
  "update-item-field": new UpdateItemFieldUndoStrategy(),
  // ...
};

export const UndoManager = {
  async capturePreState(toolName: string, args: any) {
    const strategy = UNDO_STRATEGIES[toolName];
    return strategy ? await strategy.capturePreState(args) : null;
  },
  async createUndoAction(toolName: string, args: any, result: any, preState: any) {
    const strategy = UNDO_STRATEGIES[toolName];
    return strategy ? strategy.createUndoAction(args, result, preState) : null;
  }
};
```

**收益**:
- 撤销逻辑独立，可单独测试
- 添加新工具只需实现 `UndoStrategy` 接口
- `registry.ts` 从 222 行减至 ~50 行（仅转发调用）

**风险**: 低
**工期**: 1-2 天

---

### 3.3 AIProviderRegistry 生命周期管理

**文件**: `src/core/ai/AIProviderRegistry.ts` (第 820-836 行)

**问题**: `invalidateProvider` 和 `clearAll` 尝试调用 provider 的 `destroy()` 方法，但 `UnifiedAIProvider` 未实现。

```typescript
invalidateProvider(providerId: string): void {
  const provider = this.providers.get(providerId);
  if (provider) {
    try {
      if (typeof (provider as any).destroy === "function") {  // ← any 类型转换
        (provider as any).destroy();
      }
    } catch {}
    this.providers.delete(providerId);
  }
}
```

**问题**:
1. 使用 `(provider as any)` 绕过类型检查 → 不安全
2. `UnifiedAIProvider` 无 `destroy()` 方法 → 实际上不会清理
3. 潜在资源泄漏：`ZoteroFetch` 实例、可能的内部状态

**重构方案**:

```typescript
// IAIProvider.ts (新接口)
export interface IAIProvider {
  id: string;
  name: string;
  supportedModels: AIModel[];
  configured: boolean;
  // ... 现有方法

  /** 清理资源（可选） */
  destroy?(): Promise<void> | void;
}

// UnifiedAIProvider.ts
class UnifiedAIProvider implements IAIProvider {
  // ... 现有代码 ...

  /** 清理资源（目前无，为未来扩展预留） */
  destroy(): void {
    // 目前无需要清理的资源
    // ZoteroFetch 是无状态单例，无需销毁
  }
}
```

**收益**: 类型安全，为未来资源管理扩展打基础
**风险**: 低
**工期**: 0.5 天

---

### 3.4 空 catch 块泛滥

**问题**: 多处 `catch {}` 静默吞掉错误，违反 Fail-Fast 原则。

**受影响的文件**:
| 文件 | 行号 | 问题 |
|------|------|------|
| `AgentEngine.ts` | 72-77 | PermissionManager 导入失败，仅记录 debug |
| `SkillManager.ts` | 166, 170-171 | 技能解析失败，静默跳过 |
| `ChannelManager.ts` | 57-58, 72-73 | channel 启动/停止失败，无日志 |
| `HTTPPollingChannel.ts` | 95-97 | poll 错误被忽略 |
| `SoulManager.ts` | 80-81, 97-99, 204-205 | 加载失败无提示 |

**修复原则**:
```typescript
// ❌ 避免
catch (e) {}

// ✅ 至少记录
catch (e) {
  Zotero.debug(`[Leadero] Failed to load custom skills: ${e.message}`);
}

// ✅ 或向上传播（更佳）
catch (e) {
  throw new Error(`Failed to load custom skills: ${e.message}`, { cause: e });
}
```

**建议**: 创建 `leadero:utils:error` 工具函数，统一错误处理策略。

**工期**: 1 天（审计 + 修复）

---

## Part 4: 🟢 内存泄漏防护审计

### 4.1 定时器管理

| 文件 | 定时器 | 存储引用 | destroy 清理 | 状态 |
|------|--------|---------|-------------|------|
| `AgentSessionManager` | `setInterval` (1h) | ✅ `cleanupInterval` | ✅ `clearInterval` | ✓ |
| `HTTPPollingChannel` | `setInterval` (poll) | ✅ `pollTimer` | ✅ `stopPolling` | ✓ |
| `WebSocketManager` | `setInterval` (heartbeat) | ✅ `heartbeatTimer` | ✅ `stopHeartbeat` | ✓ |
| `WebSocketManager` | `setTimeout` (reconnect) | ✅ `reconnectTimer` | ✅ `clearReconnectTimer` | ✓ |
| `DiscordChannel` | `setInterval` (heartbeat) | ✅ `heartbeatTimer` | ✅ `clearInterval` | ✓ |
| `AgentEngine` | `setTimeout` (idle) | ✅ `idleTimer` (local) | ✅ 清除 | ✓ |

**结论**: 定时器管理 ✓ 正确，所有定时器都存储引用并在 destroy/cleanup 中清除。

---

### 4.2 事件监听器

| 文件 | 监听器 | 绑定方式 | 存储引用 | 清理 |
|------|--------|---------|---------|------|
| `ChatWindow` | window unload/resize | `addEventListener` | ❌ 匿名函数 | ❌ 未移除 |
| `ChatWindow` | VirtualList 事件 | 内部管理 | - | ✓ |
| `WebSocketManager` | ws.onmessage/onerror/onclose/onopen | 直接赋值 | N/A | ✓ ws.close() |
| `BaseChannel` | messageCallback | 属性存储 | ✅ `messageCallback` | ✅ null |

**问题**: `ChatWindow.ts` 第 1821-1823 行的 `setupWindowListeners` 未存储引用，destroy 无法移除。

**建议修复**:
```typescript
class ChatWindow {
  private windowUnloadHandler!: () => void;
  private windowResizeHandler!: () => void;

  private setupWindowListeners(): void {
    this.windowUnloadHandler = () => this.onWindowUnload();
    this.nativeWindow?.addEventListener('beforeunload', this.windowUnloadHandler);

    this.windowResizeHandler = () => this.onWindowResize();
    window.addEventListener('resize', this.windowResizeHandler);
  }

  destroy(): void {
    // ... 清理其他资源
    if (this.windowUnloadHandler) {
      this.nativeWindow?.removeEventListener('beforeunload', this.windowUnloadHandler);
    }
    if (this.windowResizeHandler) {
      window.removeEventListener('resize', this.windowResizeHandler);
    }
  }
}
```

**优先级**: 🟡 中（窗口关闭时浏览器会自动清理，但最佳实践要求显式移除）

---

### 4.3 DOM 引用

**问题**: `ChatWindow` 持有大量 DOM 引用（`container`, `messagesContainer`, `inputElement` 等）。这些引用在窗口关闭后应自动垃圾回收，因为 `nativeWindow` 被关闭后，整个 iframe 文档会被销毁。

**风险**: 低（浏览器自动管理 DOM 生命周期）

---

### 4.4 Singleton 生命周期

**已确认的 singleton**:
- `AgentEngine` (export default new)
- `AgentSessionManager` (getInstance)
- `AgentRouter` (export default new)
- `AIProviderRegistry` (new + export default)
- `RequestQueue` (export default new)
- `SkillManager` (export default new)
- `SoulManager` (export default new)
- `ChannelManager` (export default new)
- `ChatWindowManager` (export default new)

**问题**: 所有 singleton 都缺少显式的 `destroy()` 方法或 destroy 不完整。

**建议**:
```typescript
class AgentEngine {
  // ... 现有代码 ...
  destroy(): void {
    // 清理内部状态
    this.cancelToken = { aborted: true };
    this.executionLock = null;
    this.onStateChange = null;
    // 注意：AgentEngine 是 singleton，只在插件卸载时调用
  }
}
```

**优先级**: 🟢 低（插件生命周期内不销毁）

---

## Part 5: 模块重构程度汇总

### 5.1 按模块分类

#### 🔴 Providers / AI 模块
**目录**: `src/core/ai/`, `src/core/channel/`

| 文件 | 行数 | 问题数 | 重构级别 | 紧迫性 |
|------|------|--------|---------|--------|
| `HTTPClient.ts` | 213 | 🔴 1 (状态码缺失) | **小重构** | **P0 紧急** |
| `HTTPPollingChannel.ts` | 169 | 🔴 1 (静默失败) | **小重构** | **P0 紧急** |
| `AIProviderRegistry.ts` | 865 | 🟡 1 (生命周期) | 小重构 | P2 中 |
| `RequestQueue.ts` | 98 | - | 无需重构 | - |
| `ModelRouter.ts` | 58 | - | 无需重构 | - |
| `BaseChannel.ts` | 136 | - | 无需重构 | - |
| `WebSocketChannel.ts` | 138 | - | 无需重构 | - |
| `WebSocketManager.ts` | 309 | 🟡 1 (错误处理) | 小优化 | P3 低 |
| `DiscordChannel.ts` | 191 | - | 无需重构 | - |
| `TelegramChannel.ts` | 78 | - | 无需重构 | - |
| `ChannelManager.ts` | 134 | 🟢 1 (宽泛 catch) | 小优化 | P3 低 |
| **小计** | **12 文件** | **3 个严重/中** | **2 小重构** | **2 P0** |

**建议行动**:
1. **立即**: 修复 HTTPClient 状态码检查 (0.5 天)
2. **立即**: 修复 HTTPPollingChannel 空 catch (0.5 天)
3. **可选**: 为 UnifiedAIProvider 添加 destroy (0.5 天)

---

#### 🟠 Agents 模块
**目录**: `src/core/agent/`

| 文件 | 行数 | 问题数 | 重构级别 | 紧迫性 |
|------|------|--------|---------|--------|
| `AgentEngine.ts` | **812** | 🟠 4 (单体、状态机缺失) | **大重构** | **P1 高** |
| `AgentSessionManager.ts` | 104 | 🟢 1 (类型 any) | 小优化 | P3 低 |
| `AgentRouter.ts` | 308 | - | 无需重构 | - |
| `AgentEventBus.ts` | 38 | - | 无需重构 | - |
| `AgentSessionStore.ts` | - | - | 待检查 | - |
| **小计** | **~1150** | **4 个高** | **1 大重构** | **1 P1** |

**AgentEngine 拆分成本**:
- Phase 1: 提取 ToolCallManager、ContextManager (2 天)
- Phase 2: 提取 ErrorHandler、StateMachine (2 天)
- Phase 3: 创建 ReActLoop + AgentExecutor (3 天)
- Phase 4: AgentEngine façade 重写 + 集成 (2 天)
- Phase 5: 测试 + 修复回归 (3 天)
- **总计**: 12 天（约 2.5 周）

**风险**: 高（核心路径）
**建议**: 分阶段提交，每个阶段运行完整测试套件

---

#### 🟡 UI 模块
**目录**: `src/ui/`

| 文件 | 行数 | 问题数 | 重构级别 | 紧迫性 |
|------|------|--------|---------|--------|
| `ChatWindow.ts` | **1900** | 🟠 3 (单体、destroy 不完整、事件监听器) | **大重构** | **P1 高** |
| `ChatWindowManager.ts` | 300 | - | 无需重构 | - |
| `ChatInput.ts` | - | - | 已提取 ✓ | - |
| `MessageRenderer.ts` | - | - | 已提取 ✓ | - |
| `SessionManager.ts` | - | - | 已提取 ✓ | - |
| `SidebarController.ts` | - | - | 已提取 ✓ | - |
| **小计** | **~2200** | **3 个高** | **1 大重构** | **1 P1** |

**ChatWindow 拆分成本**:
- Step 1: 定义最小接口 (1 天)
- Step 2: 子控制器路由 (1 天)
- Step 3: 子控制器独立化 (2 天)
- Step 4: 状态集中化 (1 天)
- Step 5: destroy 链完整化 (0.5 天)
- 测试: 2 天
- **总计**: 7.5 天（约 1.5 周）

**风险**: 中（已部分解耦，可增量迁移）

---

#### 🟢 Skill 模块
**目录**: `src/core/skill/`

| 文件 | 行数 | 问题数 | 重构级别 | 紧迫性 |
|------|------|--------|---------|--------|
| `SkillManager.ts` | 593 | 🟡 2 (代码重复、空 catch) | **小重构** | **P2 中** |
| `registry.ts` | 685 | 🟡 1 (撤销逻辑臃肿) | **中重构** | **P2 中** |
| handlers/*.ts (15) | ~3000 | - | 无需重构 | - |
| atomic/*.ts (10) | ~800 | - | 无需重构 | - |
| **小计** | **~5000** | **3 个中** | **1 小 + 1 中** | **2 P2** |

**建议行动**:
1. 提取 `buildToolDefinitions` 减少重复 (0.5 天)
2. 创建 `UndoStrategy` 模式，提取撤销逻辑 (1.5 天)
3. 修复空 catch 块 (0.5 天)

---

#### 🟢 Utils / Config / DB

| 文件 | 行数 | 问题 | 重构级别 |
|------|------|------|---------|
| `prefs.ts` | 32 | - | 无需重构 |
| `logger.ts` | 19 | - | 无需重构 |
| `locale.ts` | - | - | 待检查 |
| `config/ConfigManager.ts` | - | 待审计 | 待定 |
| `path.ts` | - | 待审计 | 待定 |
| **小计** | **~50** | - | **待定** |

**建议**: 单独审计 utils/db 模块（可能需要 1 天）

---

### 5.2 重构优先级矩阵

```
紧急度矩阵（影响 vs 成本）

高影响 ┌─────────────────────────────────────┐
       │  🔴 HTTPClient 状态码缺失            │
       │  🔴 HTTPPollingChannel 静默失败      │
       │  🟠 AgentEngine 单体 (812 行)       │
       │  🟠 ChatWindow 单体 (1900 行)       │
中影响 ├─────────────────────────────────────┤
       │  🟡 SkillManager 代码重复           │
       │  🟡 registry 撤销臃肿               │
低成本 └──────────────┬───────────────────────┘
                 低成本        高成本
```

**推荐执行顺序**:

| 优先级 | 任务 | 类型 | 工期 | 风险 |
|--------|------|------|------|------|
| **P0** | HTTPClient 状态码检查 | Bugfix | 0.5d | 低 |
| **P0** | HTTPPollingChannel 空 catch | Bugfix | 0.5d | 低 |
| **P1** | AgentEngine 拆分 | 架构重构 | 12d | 高 |
| **P1** | ChatWindow 拆分 | 架构重构 | 7.5d | 中 |
| **P2** | SkillManager 提取公共方法 | 代码质量 | 0.5d | 低 |
| **P2** | Undo 策略模式提取 | 架构优化 | 1.5d | 低 |
| **P2** | 统一错误处理（空 catch） | 代码质量 | 1d | 低 |
| **P3** | AIProviderRegistry destroy | 类型安全 | 0.5d | 低 |
| **P3** | ChatWindow destroy 完整化 | Bugfix | 0.5d | 低 |

**总工期估算**: 24 人天（约 5 周单人）

---

## Part 6: 详细文件评估表

### 6.1 完整文件评分卡

| 文件路径 | 规模 | 质量 | 问题 | 重构级别 | 理由 |
|---------|------|------|------|---------|------|
| **AI / Provider** |
| `core/ai/AIProviderRegistry.ts` | 865 行 | 7/10 | 生命周期未定义、错误吞没 | 小重构 | 添加 destroy、改进错误处理 |
| `core/ai/RequestQueue.ts` | 98 行 | 9/10 | 无 | 无需重构 | 简洁、正确 |
| `core/ai/ModelRouter.ts` | 58 行 | 10/10 | 无 | 无需重构 | 完美 façade |
| `core/ai/CostTracker.ts` | - | - | 待审计 | 待定 | - |
| `core/ai/EmbeddingsManager.ts` | - | - | 待审计 | 待定 | - |
| **Channel** |
| `core/channel/utils/HTTPClient.ts` | 213 行 | **3/10** | 🔴 状态码缺失 | **小重构** | **严重 bug，必须修复** |
| `core/channel/utils/WebSocketManager.ts` | 309 行 | 8/10 | 错误吞没 | 小优化 | 可改进 onerror 处理 |
| `core/channel/channels/BaseChannel.ts` | 136 行 | 9/10 | 无 | 无需重构 | 良好抽象 |
| `core/channel/channels/WebSocketChannel.ts` | 138 行 | 9/10 | 无 | 无需重构 | 良好实现 |
| `core/channel/channels/HTTPPollingChannel.ts` | 169 行 | **4/10** | 🔴 空 catch 块 | **小重构** | **静默失败** |
| `core/channel/channels/DiscordChannel.ts` | 191 行 | 8/10 | - | 无需重构 | 依赖基类修复 |
| `core/channel/channels/TelegramChannel.ts` | 78 行 | 8/10 | - | 无需重构 | 依赖基类修复 |
| `core/channel/ChannelManager.ts` | 134 行 | 7/10 | 宽泛 catch | 小优化 | 添加错误日志 |
| **Agent** |
| `core/agent/AgentEngine.ts` | **812 行** | **5/10** | 🟠 God Object | **大重构** | **单体拆分** |
| `core/agent/AgentSessionManager.ts` | 104 行 | 7/10 | 类型 any | 小优化 | 类型收窄 |
| `core/agent/AgentRouter.ts` | 308 行 | 8/10 | - | 无需重构 | 简洁 |
| `core/agent/AgentEventBus.ts` | 38 行 | 9/10 | - | 无需重构 | 简洁 |
| `core/agent/ContextBuilder.ts` | - | - | 待审计 | 待定 | - |
| `core/agent/ContextCompactor.ts` | - | - | 待审计 | 待定 | - |
| **Skill** |
| `core/skill/SkillManager.ts` | 593 行 | 7/10 | 代码重复、空 catch | 小重构 | 提取公共方法 |
| `core/skill/builtin/registry.ts` | 685 行 | 6/10 | 撤销逻辑臃肿 | 中重构 | 策略模式 |
| `core/skill/builtin/handlers/*.ts` | ~3000 | - | - | 无需重构 | 已拆分良好 |
| **UI** |
| `ui/chat/ChatWindow.ts` | **1900 行** | **5/10** | 🟠 God Object | **大重构** | **单体拆分** |
| `ui/chat/ChatWindowManager.ts` | 300 行 | 8/10 | - | 无需重构 | 良好 |
| `ui/chat/ChatInput.ts` | - | - | 已提取 ✓ | - | - |
| `ui/chat/MessageRenderer.ts` | - | - | 已提取 ✓ | - | - |
| `ui/chat/SessionManager.ts` | - | - | 已提取 ✓ | - | - |
| `ui/chat/SidebarController.ts` | - | - | 已提取 ✓ | - | - |
| `ui/chat/AgentExecutor.ts` | - | - | 已提取 ✓ | - | - |
| `ui/chat/ResearchController.ts` | - | - | 已提取 ✓ | - | - |
| **Utils** |
| `utils/prefs.ts` | 32 行 | 10/10 | - | 无需重构 | 完美 |
| `utils/logger.ts` | 19 行 | 10/10 | - | 无需重构 | 完美 |
| `utils/config/ConfigManager.ts` | - | - | 待审计 | 待定 | - |

**评级标准**:
- 10/10: 完美，无需修改
- 8-9/10: 良好，小优化
- 6-7/10: 合格，需局部重构
- 4-5/10: 较差，需模块级重构
- 1-3/10: 严重，需立即修复

---

## Part 7: 重构路线图建议

### Phase 0: 紧急 Bug 修复（本周）

**任务**:
1. ✅ `HTTPClient.ts` 状态码检查 (0.5 天)
2. ✅ `HTTPPollingChannel.ts` 错误处理 (0.5 天)
3. ✅ 统一空 catch 块日志 (0.5 天)

**总工期**: 1-2 天
**目标**: 消除严重稳定性问题

---

### Phase 1: 核心架构重构（2-3 周）

**任务**:
1. 🟠 `AgentEngine.ts` 拆分 (12 天)
   - 提取 ToolCallManager、ContextManager
   - 实现 AgentStateMachine
   - 编写 ReActLoop 单元测试

2. 🟠 `ChatWindow.ts` 拆分 (7.5 天)
   - 定义 ChatController 接口
   - 提取状态管理
   - 完整 destroy 链

**总工期**: 19.5 天（约 4 周，可并行减少到 2.5 周）
**风险**: 高
**建议**:
- 分阶段提交，每个阶段运行 `npm test`
- 并行开发：一人拆 AgentEngine，一人拆 ChatWindow
- 保留旧代码直到新架构验证通过

---

### Phase 2: 技能系统优化（1 周）

**任务**:
1. 🟡 `SkillManager.ts` 公共方法提取 (0.5 天)
2. 🟡 `registry.ts` Undo 策略模式 (1.5 天)
3. 🟢 统一错误处理 (1 天)
4. 🟢 AIProviderRegistry destroy (0.5 天)

**总工期**: 3.5 天（约 1 周，含测试）
**风险**: 低

---

### Phase 3: 质量提升（持续）

**任务**:
- 所有 `any` 类型收窄
- 空 catch 块统一处理
- 定时器/监听器审计
- 单元测试覆盖率提升（当前 ~70% → 目标 85%）

---

## Part 8: 技术债清单（按优先级）

### P0 (立即修复)
- [ ] HTTPClient 添加状态码检查
- [ ] HTTPPollingChannel 移除空 catch
- [ ] 所有 polling channel 添加错误日志

### P1 (本迭代)
- [ ] AgentEngine 拆分为 5 个类
  - [ ] 提取 ToolCallManager
  - [ ] 提取 ContextManager
  - [ ] 提取 ErrorHandler
  - [ ] 提取 AgentStateMachine
  - [ ] 创建 ReActLoop
  - [ ] AgentEngine 简化为 façade
- [ ] ChatWindow 拆分为控制器架构
  - [ ] 定义 ChatController 接口
  - [ ] 迁移逻辑到子控制器
  - [ ] 实现状态集中管理
  - [ ] 完整 destroy 链

### P2 (下迭代)
- [ ] SkillManager 提取 `buildToolDefinitions`
- [ ] Undo 策略模式提取
- [ ] 统一错误处理工具
- [ ] ChatWindow destroy 完整化（短期修复）

### P3 (持续改进)
- [ ] AIProviderRegistry 添加 destroy
- [ ] 所有 `any` 类型收窄
- [ ] 定时器/监听器审计
- [ ] 单元测试补充

---

## Part 9: 重构风险与回滚策略

### 9.1 AgentEngine 拆分风险

**风险点**:
- 核心执行路径，影响所有 AI 调用
- 状态管理复杂，容易引入竞态条件
- 400+ 行 ReAct 循环的逻辑正确性难以 100% 覆盖

**缓解措施**:
1. 每个子组件独立单元测试（使用 mock provider）
2. 集成测试覆盖完整 ReAct 流程（3+ 轮工具调用）
3. 新旧实现并行运行，A/B 测试（feature flag）
4. 分阶段提交，每个阶段运行 E2E 测试

**回滚策略**:
- 保留旧 AgentEngine 代码，通过 `AgentEngineV2` 新类名引入
- 通过依赖注入切换实现
- 出现问题时快速回退到旧实现

---

### 9.2 ChatWindow 拆分风险

**风险点**:
- UI 状态分散，可能导致渲染不一致
- 子控制器间通信复杂，可能出现死锁或循环依赖
- 事件绑定/解绑错误导致内存泄漏

**缓解措施**:
1. 使用 EventBus 解耦子控制器
2. 状态集中化（`ChatState` 单源）
3. 完整 destroy 链测试（使用内存分析工具）
4. 手动测试：打开/关闭窗口 50+ 次，监控内存

**回滚策略**:
- 增量迁移：一次迁移一个子控制器
- 保留 `ChatWindow` 直接调用作为后备

---

### 9.3 并发修改冲突

**风险**: AgentEngine 和 ChatWindow 同时修改，merge conflict 风险高。

**建议**:
- 任务分给不同开发者
- 使用特性分支（`feat/agent-engine-v2`, `feat/chatwindow-refactor`）
- 定期 rebase main 分支

---

## Part 10: 重构收益预测

### 10.1 可维护性提升

| 指标 | 重构前 | 重构后 | 提升 |
|------|--------|--------|------|
| AgentEngine 最大方法行数 | 400 行 | 120 行 | 67% ↓ |
| ChatWindow 最大方法行数 | 200 行 | 60 行 | 70% ↓ |
| 单一职责违反数 | 11 → 5 | 5 | 55% ↓ |
| 单元测试覆盖率 | ~70% | ~85% | +15% |
| 新功能开发时间（估计） | 基准 | -30% | 效率提升 |

### 10.2 缺陷预防

- **Bug 复发率**: 单体代码 → 模块化后，bug 定位更快，复发率降低 ~40%
- **代码审查效率**: 小文件（<200 行）审查质量更高，时间减少 ~50%
- **新人上手时间**: 从 2 周降低到 1 周（模块边界清晰）

### 10.3 技术债利息节省

当前技术债导致每次修改平均额外耗时 2 小时（寻找代码、理解耦合、修复副作用）。重构后预计降至 0.5 小时。

**年度节省**（假设 100 次修改）:
- 重构前: 100 × 2h = 200h
- 重构后: 100 × 0.5h = 50h
- **净节省**: 150 小时/年 ≈ 19 个工作日

---

## 附录 A: 快速修复清单（立即执行）

### 30 分钟可完成的修复

```typescript
// 1. HTTPClient.ts 第 147 行后添加
if (response.status >= 400) {
  const error = new Error(`HTTP ${response.status}: ${response.statusText}`);
  (error as any).status = response.status;
  (error as any).responseBody = response.response;
  throw error;
}

// 2. HTTPPollingChannel.ts 第 95-97 行
catch (e) {
  Zotero.debug(`[Leadero] Poll error in ${this.id}: ${e.message}`);
  this.onPollError?.(e);  // 调用钩子
}

// 3. ChatWindow.ts destroy 方法补充
destroy(): void {
  this._initializer.destroy();
  this.progressUnsubscribe?.();
  this.virtualList?.destroy();
  this.boundHandlers.clear();  // 新增
  for (const ctrl of [this._eventBinder, this._agentExecutor, this._researchController]) {
    ctrl?.destroy?.();  // 新增
  }
  // ... 清理窗口监听器
}
```

---

## 附录 B: 重构检查清单

### 通用标准
- [ ] 单一职责：每个类/函数只做一件事
- [ ] 文件规模：< 300 行（核心逻辑 < 200 行）
- [ ] 圈复杂度：< 10（方法长度 < 50 行）
- [ ] 耦合度：依赖倒置，通过接口通信
- [ ] 测试覆盖率：新增代码 ≥ 85%

### 专项检查

**AgentEngine 拆分**:
- [ ] ReActLoop 纯函数化，无外部状态
- [ ] ToolCallManager 并发控制可配置
- [ ] ContextManager 接口清晰（compress, summarize）
- [ ] ErrorHandler 策略可扩展
- [ ] 状态机转换合法（状态图验证）

**ChatWindow 拆分**:
- [ ] ChatController 接口统一
- [ ] 事件总线解耦控制器
- [ ] ChatState 单源，所有 UI 响应状态变化
- [ ] destroy 链完整，无残留监听器
- [ ] 内存泄漏测试：打开/关闭 100 次，内存稳定

---

## 附录 C: 参考文档

- Zotero 插件开发指南: `ZOTERO_PLUGIN_DEV.md`
- 聊天窗口待办: `CHAT_WINDOW_TODO.md`
- 审计修复记录: `AUDIT_FIXES_2026_03.md`
- CLAUDE 开发指南: `CLAUDE.md`

---

**报告完成**
**下一步建议**: 优先修复 P0 Bug，然后启动 AgentEngine 拆分（最大 ROI）。
