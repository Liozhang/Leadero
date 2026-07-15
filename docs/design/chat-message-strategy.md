# 聊天消息策略：Steering 注入 + Queue 结合设计

> 状态：草稿 | 2026-07-15
>
> 动机：Leadero 当前执行期间用户输入走 Steering 注入（实时但延迟一轮消费），Claude Code 采用命令队列（等回合结束再处理）。两者互补而非互斥——核心是对 AI 执行阶段做细粒度路由。

---

## 📋 代码可行性验证（2026-07-15）

> 本设计文档已对照真实代码做了可行性验证。以下三个结论影响最广，实施任何 Phase 前请先阅读对应章节。

🔴 **[Cancel 路由 bug（隐藏前置阻塞）](#6-实现计划)** — cancel 按钮当前对正在执行的 chat **基本无效**。cancel 走 `AgentEngine` 单例（`AgentEngine.ts:1085`），执行走 `agentEngineFactory.create(sid)` 实例（`sendMessage.ts:110`），单例的 `cancelToken`/`streamingProvider` 与执行实例无关。UI 之所以"看似取消成功"，靠的是 `approval.ts:20-41` 的 200ms `forceReset` 兜底强制重置 UI，但执行实例的循环并没真正中断。**Phase 3/4 都建在这个失效的地基上**，已新增 [Phase 0](#phase-0修复-cancel-路由最高优先级前置) 作为最高优先级前置项。

🟡 **[responding 阶段当前是"伪存在"](#3-核心概念执行阶段execution-phase)** — 后端 `AgentEngine.ts:927` 发出了 `status: "responding"` 事件，但前端 `useProgressEvents.ts:104-105` **主动把它降级映射成 `'thinking'`**，且 `executionStateAtom`（`agent.ts:8`）的类型联合里**根本没有 `'responding'`**。Phase 1/2 的前置阻塞，必改 3 处（见 [Phase 1 补充](#phase-1阶段区分最小改动)）。

🔴 **[跨窗口非"后端单一来源"](#101-技术风险)** — §10.1 假设"队列数据存在后端（BridgeState），前端只读"是**事实性误解**。BridgeState 是 per-instance 内存态（SidebarBridge 与 ChatWindowBridge 各自独立）。唯一跨窗口共享的是 `Zotero.__leaderoJotaiStore`。详见 [§10.1 勘误](#101-技术风险)。

---

---

## 1. 现状与痛点

### 1.1 当前 Leadero 行为

```
用户输入 → 检测 isExecuting → 走 onSteer → 写入 DB + steeringQueue
                                                    │
                                             下一轮循环顶部消费
```

**问题**：
- AI 正在流式输出最终文本（responding）时，用户输入要等到当前输出**完全结束后**下一轮才被处理
- 用户期望"你现在就往这个方向写"，但实际是延迟的，体验断裂
- Cancel 时 steeringQueue 被清空，用户中途输入的转向指令丢失
- 没有"等当前回合自然结束再处理"的模式

> 🔧 **勘误（2026-07-15 代码验证）**：原文写"`cancelExecution` 直接清空 steeringQueue"——**职责归属不准确**。
>
> - `AgentEngine.cancelExecution()`（`AgentEngine.ts:287-295`）只做两件事：设 `cancelToken.aborted = true` + 调 `streamingProvider?.abort?.()`。它**不清空 queue，也不碰 partial text**。
> - 真正清空 queue 的是 **Bridge 层的 `handleCancelExecution`**（`approval.ts:15` 的 `ctx.setState({ steeringQueue: [] })`）。
> - `clearAllPending()`（`AgentEngine.ts:133-135`）只清 pending approval resolver，**不碰 queue 也不碰 partial**。
>
> 这个区分很重要：**任何"取消时保留 queue / 保留 partial"的改造，落点在 `approval.ts` 和 `sendMessage.ts`，而不是 `AgentEngine`。**
>
> 🔴 **更严重：cancel 根本打不到正在执行的实例（隐藏前置阻塞）**——cancel 走 `AgentEngine` 单例（`AgentEngine.ts:1085` 默认导出），执行走 `agentEngineFactory.create(sid)` per-session 实例（`sendMessage.ts:110`）。单例的 `cancelToken`/`streamingProvider` 在 cancel 时与正在执行的 factory 实例**完全无关**（单例的 `streamingProvider` 为 null，abort 调用是 no-op）。UI 之所以"看似取消成功"，靠的是 `approval.ts:20-41` 的 200ms `forceReset` 兜底强制重置 UI，**但 factory 实例的执行循环并没真正中断**。
>
> 这意味着：当前 cancel 后的"queue 被清空 / partial 丢失"，部分原因不是设计选择，而是 cancel 路由 bug 的副作用。详见 [Phase 0](#phase-0修复-cancel-路由最高优先级前置)。

### 1.2 Claude Code 参考行为

```
用户输入 → 检测 isActive → 入 commandQueue (priority: next)
                                        │
                             当前回合完成 → 从 queue 取下一个处理
```

**优势**：
- 保留了回合语义清晰性
- Escape 中断时会保存 partial text，不丢失进度
- 可中断工具（如 SleepTool）支持 abort + restart

**劣势**：
- 没有"实时影响当前执行"的能力
- 工具调用循环中用户无法调整方向

---

## 2. 设计目标

1. **阶段感知路由**：根据 AI 执行阶段选择不同处理策略
2. **不丢失用户输入**：任何阶段的输入都有明确去向
3. **保留 partial 进度**：取消/中断时不丢失已生成的内容
4. **最小侵入**：在现有架构上扩展，不重写核心引擎
5. **用户体验一致**：同一操作在不同阶段的反馈符合直觉

---

## 3. 核心概念：执行阶段（Execution Phase）

扩展现有 `executionStateAtom`，明确六阶段状态机：

```
idle ──→ thinking ──→ executing ──→ responding ──→ idle
                               │                    │
                               └──→ approving ──→──┘
```

| 阶段 | 说明 | 特征 |
|------|------|------|
| `idle` | 无活跃执行 | `isExecuting = false` |
| `thinking` | 模型正在推理，未开始工具调用 | 有 API 调用在进行，尚未返回 tool_calls |
| `executing` | 工具调用循环中 | 正在或即将执行工具，有副作用 |
| `responding` | 生成最终文本回复 | 纯文本流，无工具调用 |
| `approving` | 等待用户批准工具调用 | 前端展示批准对话框 |
| `error` | 执行出错 | 错误状态，可恢复 |

> 🔧 **勘误（2026-07-15 代码验证）**：上表的"现有值"映射**与代码不符**，尤其是 `responding` 行。
>
> - 前端 `executionStateAtom`（`src/react/atoms/agent.ts:8`）的类型联合是 `'idle' | 'thinking' | 'executing' | 'approving' | 'error'`——**根本没有 `'responding'`**。
> - 后端 `AgentEngine.ts:927` **确实发出了** `onIteration({ status: "responding" })` 事件，但前端 `useProgressEvents.ts:104-105` **主动把它降级映射成 `'thinking'`**：
>   ```ts
>   } else if (info?.status === 'responding') {
>     store.set(executionStateAtom, 'thinking');   // ← 信号被吞，responding 退化成 thinking
>   }
>   ```
> - 所以上表"现有值 → 新阶段"的对应里，`responding` 不是"不变（新增细分）"，而是**当前完全不存在于前端**。
>
> **后端状态机也不认识 responding/approving**：`AgentStateMachine.ts:7-14` 的 `AgentStatus = "idle" | "thinking" | "executing" | "error"`，`VALID_TRANSITIONS` 表里没有这些转换。后端 `AgentEngine.ts:927` 发出 responding 事件后，`:952` 直接 `updateState({ status: "idle" })`——后端状态机从 executing/thinking **直接跳 idle**，跳过 responding。`responding`/`approving` 目前**仅活在 React atom 层**，是前端通过 iteration 事件的 `info.status` 字段约定的信号，不是后端状态机的合法状态。

**与现有 `executionStateAtom` 的映射**：

| 现有值 | 新阶段 | 说明 |
|--------|--------|------|
| `'idle'` | `idle` | 不变 |
| `'thinking'` | `thinking` | 不变 |
| `'executing'` | `executing` | 不变 |
| `'responding'` | `responding` | 不变（新增细分） |
| `'approving'` | `approving` | 不变 |
| `'error'` | `error` | 不变 |

**区分 `thinking` vs `responding` 的方法**：
- 后端 API 返回包含 `tool_calls` → 进入 `executing`
- 后端 API 返回纯文本 → 进入 `responding`
- 已在 `AgentEngine.ts` 的流式处理中有对应逻辑，需提取为明确的阶段标记

> 🔧 **勘误（2026-07-15 代码验证）**：这段判断**后端已经实现**，区分逻辑非常清晰，**不需要提取**——后端早就发出了 `responding` 信号。
>
> - `AgentEngine.ts:591` 的 `if (response.toolCalls && response.toolCalls.length > 0)` 分支 → `updateState({ status: "executing" })` + `onIteration({ status: "executing" })`
> - `AgentEngine.ts:926-927` 无 toolCalls 的最终响应分支 → `onIteration({ status: "responding" })`
>
> **真正要做的不是"提取阶段标记"，而是"修前端映射"**：把 `useProgressEvents.ts:104-105` 的降级映射改对（详见 [Phase 1 补充](#phase-1阶段区分最小改动)）。`thinking` vs `executing` 的区分几乎是免费的，`responding` 只差一行映射代码 + 一处类型定义。

---

## 4. 行为矩阵（核心设计）

### 4.1 各阶段用户输入处理

| AI 阶段 | 用户输入 | 策略 | 具体行为 | UI 反馈 |
|---------|---------|------|----------|---------|
| `idle` | 有文字 | **Normal Send** | 正常 `sendMessage` | 标准发送 |
| `thinking` | 有文字 | **Interrupt + Restart** | abort 当前推理 → 保存 partial → 带新输入重新执行 | 显示"重新思考..." |
| `executing` | 有文字 | **Steering 注入** | 当前工具跑完 → 下一轮带用户输入 | Steering 按钮 + placeholder |
| `responding` | 有文字 | **Queue for Next Turn** | 保存到 pendingQueue → 当前回复结束后自动处理 | 显示"已加入队列(1)" |
| `approving` | 有文字 | **Queue for Next Turn** | 保存到 pendingQueue → 批准/拒绝后处理 | 显示"已加入队列(1)" |
| `error` | 有文字 | **Retry with Input** | 带新输入重新执行 | 标准发送 |

### 4.2 策略详解

#### Strategy A: Interrupt + Restart（thinking 阶段）

```
用户输入
    │
    ▼
[1] abortController.abort()          ← 中断当前 API 调用
[2] 保存 partial text 为 assistant    ← 不丢失进度
[3] 将用户输入入 pendingQueue          ← 等中断完成
[4] 当前 API 返回/抛出                 ← 引擎回到 idle
[5] 从 pendingQueue 取输入              ← 自动执行
[6] 带用户输入重新调用 LLM             ← 新的推理开始
```

**为什么不直接 restart？**
- abort 是异步的，需要等当前 API 调用真正结束
- 不能在同一轮中同时 abort 和 send，必须串行
- `QueryGuard` 模式可借鉴：idle 后自动处理队列

#### Strategy B: Steering 注入（executing 阶段）

```
用户输入
    │
    ▼
[1] 写入 DB 作为 user 消息
[2] 入 steeringQueue（标记为 immediate）
[3] 当前工具继续执行
[4] 工具结果返回 → 进入下一轮循环
[5] 循环顶部消费 steeringQueue → push 到 messages[]
[6] 下一轮 LLM 调用带用户输入
```

**保持不变**——这是当前已验证的行为，工具有副作用不应中断。

#### Strategy C: Queue for Next Turn（responding / approving 阶段）

```
用户输入
    │
    ▼
[1] 写入 DB 作为 user 消息
[2] 入 pendingUserQueue（前端本地状态）
[3] UI 显示队列计数
[4] 当前文本流自然结束 / 用户批准工具
[5] 引擎回到 idle
[6] 自动从 pendingUserQueue 取输入 → 发送给后端
```

**与 Steering 的区别**：
- Steering 是在后端排队（跨 iframe/window 安全）
- PendingQueue 是前端本地（仅当前会话）
- 两者可以合并为一个后端队列，但用不同 tag 区分处理时机

---

## 5. 数据结构设计

### 5.1 扩展 BridgeState

```ts
// BridgeContext.ts — BridgeState
interface BridgeState {
  // ... 现有字段 ...

  // 替换现有的 steeringQueue: string[]
  messageQueue: MessageQueueItem[];

  // 新增：前端本地待发送（responding 阶段用）
  pendingUserQueue: string[];
}

interface MessageQueueItem {
  type: 'steering' | 'queued';
  content: string;
  timestamp: number;
  sessionId: string;
}
```

### 5.2 前端 Atoms 扩展

```ts
// atoms/chat.ts — 新增
export const pendingUserQueueAtom = atom<string[]>([]);
export const pendingUserCountAtom = atom((get) => get(pendingUserQueueAtom).length);
```

### 5.3 executionPhaseAtom

```ts
// atoms/chat.ts — 替代/扩展 executionStateAtom
export const executionPhaseAtom = atom<ExecutionPhase>(ExecutionPhase.Idle);

// 或保持 backward compatible：
export const executionStateAtom = atom<ExecutionState>({
  phase: ExecutionPhase.Idle,
  subState: 'idle',
});
```

---

## 6. 实现计划

### Phase 0：修复 cancel 路由（最高优先级前置）

> 🔧 **新增（2026-07-15 代码验证）**：本设计原文档未覆盖此前置项，但它是 Phase 3/4 的隐藏地基。建议**优先单独修复**，不依赖整体设计推进。

**目标**：让 cancel 按钮真正中断正在执行的 factory 实例，而非只重置单例 UI。

**背景 bug**：cancel 走 `AgentEngine` 单例（`AgentEngine.ts:1085` 默认导出），执行走 `agentEngineFactory.create(sid)` per-session 实例（`sendMessage.ts:110`）。单例的 `cancelExecution()` 设的是单例自己的 `cancelToken`（factory 实例看不到），调的是单例自己的 `streamingProvider?.abort?.()`（为 null，no-op）。结果：cancel 后 factory 实例的工具循环顶部的 `if (this.cancelToken?.aborted) break`（`AgentEngine.ts:389`）不触发，XHR 也不 abort，执行继续到自然结束。

**改动点**：

1. `AgentEngineFactory`（`src/core/agent/AgentEngineFactory.ts`）新增便捷方法：
   ```ts
   /** Cancel the engine running for the given session. Returns true if found. */
   cancelSession(sid: string): boolean {
     const engine = this.engines.get(sid);
     if (engine) {
       engine.cancelExecution();
       engine.clearAllPending();
       return true;
     }
     return false;
   }
   /** Cancel all known per-session engines (fallback when sessionId unknown). */
   cancelAll(): void {
     for (const engine of this.engines.values()) {
       engine.cancelExecution();
       engine.clearAllPending();
     }
   }
   ```
2. **所有 cancel 调用点**从单例改为 factory 实例：
   - `src/bridge/handlers/approval.ts:7,12,24`（`handleCancelExecution`、approval 拒绝路径）
   - `src/bridge/handlers/session.ts:21`（session 切换/卸载）
   - `src/bridge/LeaderoAPI.ts:88`（API 层 cancel）
   - `src/bridge/SidebarBridge.ts:104`（sidebar unload）
   - `src/ui/chat/ChatWindowBridge.ts:228`（chat 窗口 destroy）
   ```ts
   // approval.ts —— 从：
   import AgentEngine from '../../core/agent/AgentEngine';
   AgentEngine.cancelExecution();
   AgentEngine.clearAllPending();
   // 改为：
   import { agentEngineFactory } from '../../core/agent/AgentEngineFactory';
   const cancelled = agentEngineFactory.cancelSession(ctx.getState().sessionId);
   if (!cancelled) agentEngineFactory.cancelAll(); // 兜底
   ```

**不涉及**：partial 保存逻辑（那是 Phase 4 的事，但**修复 cancel 路由后 responding 阶段的 partial 会自动保存**——见 Phase 4 勘误）。

**验证方法**：cancel 后检查 `AgentEngine` 单例与 factory 实例的 `cancelToken.aborted` 是否都为 true；确认 XHR 真的被 abort（流式输出立即停止）。

---

### Phase 1：阶段区分（最小改动）

**目标**：准确区分 `thinking` / `executing` / `responding` 三个阶段

**改动点**：
- `AgentEngine.ts`：在流式处理中设置明确的 `currentPhase`，暴露给前端
- `useProgressEvents.ts`：接收 phase 更新，设置 `executionPhaseAtom`
- `ChatInput.tsx`：根据 `executionPhase` 显示不同的 placeholder 和工具栏

**不涉及**：发送逻辑路由变更

> 🔧 **勘误（2026-07-15 代码验证）**：原文假设"需在 AgentEngine 中设置 currentPhase 并暴露给前端"——**后端已经发出了 phase 信号**，不需要新增。`thinking` vs `executing` 的区分几乎免费（`AgentEngine.ts:591` 的 toolCalls 分支天然存在）。
>
> 真正要做的是**修前端的信号接收**，必改 **3 处**（低风险）：
>
> | 文件:行号 | 改动 |
> |---|---|
> | `src/react/atoms/agent.ts:8` | 联合类型加 `'responding'`：`atom<'idle' \| 'thinking' \| 'executing' \| 'responding' \| 'approving' \| 'error'>('idle')` |
> | `src/react/atoms/agent.d.ts:5-7` | 声明文件同步（或重新生成）|
> | `src/react/hooks/useProgressEvents.ts:104-105` | `store.set(executionStateAtom, 'thinking')` → `store.set(executionStateAtom, 'responding')` |
>
> **为什么是低风险**（已验证）：
> - 读取 `executionStateAtom` 的地方**全代码库只有 1 处**：`MessageList.tsx:131`（用户上滑时的提示栏）。其 `:278` 的 `=== 'approving'` 是单值比较，responding 走 fallthrough 显示"生成中"——**语义合理，非必须改**。
> - **无 exhaustive switch、无 typeof 收窄、无 CSS class 基于状态名切换**——加新值不触发 TS 编译错误。
> - **`isExecuting` 无需任何调整**：responding 期间必须保持 `true`。iteration 事件（含 responding）从不修改 `isExecutingAtom`，它只在 `execution_start` 设 true、`execution_end` 设 false。若误改为 false 会破坏 `MessageList.tsx` 多处渲染（PendingAssistant 提前显示、停止自动滚动等）。
> - **无闪烁时序**：`AgentEngine.ts:927` 的 responding 是 execute 主循环终止事件，紧接 return，不会再发 thinking；多次 execute 间有 `execution_end` 隔离。
> - **好消息**：`useProgressEvents.ts:185` 早已为 responding 预留了正确的 steps 处理逻辑（`return prev`），说明原作者就预期过这个状态。
>
> **可选加固（边角案例）**：`useProgressEvents.ts:296-298` 的 `approval_resolved` 仅在 `currentExecState === 'approving'` 时恢复 executing。若审批期间收到 responding 事件（理论概率低），responding 会覆盖 approving，导致 approval_resolved 时不再恢复。可改为 `if (currentExecState === 'approving' || currentExecState === 'responding')`。
>
> **ChatInput/Toolbar 改动量**：`ChatInputToolbar.tsx:142-176` 当前只读 `isExecuting`（二态切换），改成读 `executionStateAtom` 多分支约 30 行。placeholder 在 `ChatInput.tsx:309-311`。**注意同步改 `useInputKeyboard.ts`** 的 Enter 路由，否则键盘与按钮行为不一致。

### Phase 2：Responding 阶段 Queue 行为

**目标**：responding 阶段的用户输入不实时发送，而是排队

**改动点**：
- `useInputSend.ts`：添加 `executionPhase` 路由逻辑
  ```ts
  if (isExecuting && onSteer && text.trim()) {
    if (phase === 'executing') {
      onSteer(trimmed); // 当前行为不变
    } else {
      queuePendingUserMessage(trimmed); // 新行为
    }
    setText('');
    return;
  }
  ```
- `useSessionManager.ts`：新增 `handleQueuePending` 方法
- `ChatInput.tsx`：新增队列计数 badge 显示
- `useProgressEvents.ts`：`execution_end` 时检查 `pendingUserQueue`，自动发送

### Phase 3：Thinking 阶段 Interrupt + Restart

**目标**：thinking 阶段用户输入触发中断并重新推理

**改动点**：
- `AgentEngine.ts`：`cancelExecution()` 保存 partial text 为 assistant 消息
- `useProgressEvents.ts`：监听 `execution_end` 后检查 `pendingUserQueue`
- `sendMessage.ts`：`handleSteeringMessage` 增加 `interrupt` 类型
- `ChatInputToolbar.tsx`：thinking 阶段显示"重新思考"按钮而非 Stop

### Phase 4：Cancel 保存 Partial

**目标**：用户点击 Stop 时不丢失已生成的内容

**改动点**：
- `src/bridge/handlers/approval.ts`：
  ```ts
  export function handleCancelExecution(ctx: BridgeContext): void {
    // 保存 partial streaming text
    const state = ctx.getState();
    if (state.streamingContent?.trim()) {
      ctx.getApi()?.chat.addMessage(
        state.sessionId, state.soulId, 'assistant', state.streamingContent
      ).catch(() => {});
    }
    AgentEngine.cancelExecution();
    AgentEngine.clearAllPending();
    ctx.setState({ messageQueue: [], pendingUserQueue: [] });
  }
  ```
- `AgentEngine.ts`：取消前将 `streamingContent` 固化到 messages[]

> 🔴 **勘误（2026-07-15 代码验证）：上面的代码示例不可行**。`state.streamingContent` 在 `BridgeState` 中**根本不存在**。
>
> ```ts
> // BridgeContext.ts:10-18 —— 实际的 BridgeState 字段
> export interface BridgeState {
>   sessionId: string;
>   soulId: string;
>   sessionPersisted: boolean;
>   steeringQueue: string[];
>   activeResearchSessionId: string | null;
>   isSidebarMode: boolean;
>   // ❌ 没有 streamingContent 字段
> }
> ```
>
> `streamingContent` 只活在**前端 Jotai atom**（`chat.ts:88`），后端 BridgeState 完全不持有它。正常结束时 assistant 消息也**不是**从前端 streamingContent 固化，而是由 backend 的 `result.content` 写入（`sendMessage.ts:390-422`）。
>
> ---
>
> **正确方案：复用 Provider 层 abort 时已保留的 partial（几乎零改动）**
>
> 关键发现：`StreamingFetch.ts` 在 XHR abort 时 **resolve（不是 reject）** promise，把已累积的文本作为 `content` 返回：
> ```ts
> // StreamingFetch.ts:41, 104, 276-280
> let accumulated = "";                          // 持续累积所有 text delta
> // ...
> xhr.onprogress = () => {
>   if (signal?.aborted) { xhr.abort(); finish(); return; }   // abort 时调 finish()
> };
> const finish = () => {
>   // ...
>   resolve({ content: accumulated, toolCalls, usage });      // ★ 带着partial content resolve
> };
> ```
>
> 这意味着 **responding 阶段的 partial 其实已经能被取回**，路径是：
> `provider.execute()` resolve → `response.content`（partial）→ `AgentEngine.ts:928 finalContent` → `sendMessage.ts:393 saveContent` → `api.chat.addMessage(..., 'assistant', saveContent)` 写入 DB
>
> **修复 [Phase 0](#phase-0修复-cancel-路由最高优先级前置) 的 cancel 路由后，这条路径自动生效，responding 阶段 partial 无需额外改动。**
>
> ---
>
> **唯一需要补的：executing 阶段的兜底**
>
> `AgentEngine.ts:968-978` 的 cancelled 分支硬编码 `content: ""`——但这只在 **executing 阶段**（工具循环顶部 `:389` break 退出）触发。responding 阶段走 `:928` 路径，partial 不丢。
>
> ```ts
> // AgentEngine.ts:968-978 —— 当前
> if (this.cancelToken?.aborted) {
>   return { content: "", ..., cancelled: true };   // ← partial 被丢弃
> }
>
> // 改为：复用已累积的 thinkingSteps（:596 每轮把 response.content 推入）
> if (this.cancelToken?.aborted) {
>   const partialContent = thinkingSteps.length > 0
>     ? thinkingSteps[thinkingSteps.length - 1]
>     : "";
>   return { content: partialContent, ..., cancelled: true };
> }
> ```
>
> **可选**：`sendMessage.ts:393` 保存 cancel 的 partial 时追加 `[Cancelled]` / `[已停止]` 标记（与 §10.2 体验风险"固化时追加 `[已停止]` 标记"一致）。当前 `isCancelled` 不阻止 `saveContent` 保存（`:394` 的 `!isCancelled` 只阻止 tool-only 占位文案），所以保存逻辑本身无需改。
>
> ---
>
> **总结：Phase 4 的实际改动远比原文档小**
> 1. **【前置】Phase 0 修 cancel 路由** —— 修完后 responding 阶段 partial 自动保存
> 2. **【必改】`AgentEngine.ts:970`** —— executing 阶段兜底，`content: ""` → 复用 `thinkingSteps` 末尾
> 3. **【可选】`sendMessage.ts:393`** —— cancel 的 partial 加标记
>
> 原文档假设的"从 `state.streamingContent` 取"路径废弃，`approval.ts` 的 `handleCancelExecution` **不需要新增 addMessage 调用**（partial 由 sendMessage 的正常返回路径固化）。

### Phase 5：自动队列消费

**目标**：队列消息自动处理，无需用户额外操作

**改动点**：
- `useProgressEvents.ts`：`execution_end` 时自动触发 `flushPendingQueue()`
- `useSessionManager.ts`：`flushPendingQueue` 依次取出 pending 消息发送
- 防重入：使用 `isFlushingAtom` 防止并发

---

## 7. 前端状态流转

```
                     ┌──────────────────────────┐
                     │                          │
             用户按 Enter               用户按 Enter
              (有文字)                     (有文字)
                     │                          │
                     ▼                          ▼
            ┌──────────────┐          ┌──────────────┐
            │  检查阶段     │          │  检查阶段     │
            └──────┬───────┘          └──────┬───────┘
                   │                         │
     ┌─────────────┼─────────────┬───────────┼───────────┐
     ▼             ▼             ▼           ▼           ▼
  idle       thinking      executing   responding  approving
     │             │             │           │           │
     ▼             ▼             ▼           ▼           ▼
  Normal      Abort +      Steering     Queue        Queue
  Send       Restart       Inject      保存         保存
                                     │           │
                                     ▼           ▼
                              回合结束 → 自动发送
```

---

## 8. UI 设计变化

### 8.1 输入框状态

| 阶段 | 输入框 | 工具栏 | Placeholder |
|------|--------|--------|-------------|
| `idle` | 正常 | Send 按钮 | "输入消息..." |
| `thinking` | 正常 | **重新思考** 按钮 + Stop | "按 Enter 重新思考..." |
| `executing` | 正常 | Stop + **Steering** 按钮 | "输入转向指令..." |
| `responding` | 正常 | Stop + **队列发送** 按钮 (badge: N) | "回复中，输入将加入队列..." |
| `approving` | 正常 | 批准/拒绝 + **队列发送** 按钮 | "输入将加入队列..." |

### 8.2 工具栏按钮定义

| 按钮 | 条件 | 行为 |
|------|------|------|
| `Send` | `idle` + 有文字 | `onSend` |
| `Steer` | `executing` + 有文字 | `onSteer`（当前行为） |
| `Restart` | `thinking` + 有文字 | `handleInterruptAndRestart`（新） |
| `QueueSend` | `responding`/`approving` + 有文字 | `handleQueue`（新） |
| `Stop` | 任何 `isExecuting` 阶段 | `onCancel` |
| `FlushQueue` | 有 pending queue 项 | 立即发送队列（新） |

### 8.3 队列计数显示

```
┌─────────────────────────────────────────┐
│ 输入框                        [队列: 2] │
│                                         │
│ [Send] [Stop] [Steer]                   │
└─────────────────────────────────────────┘
```

队列计数 badge 用 design token `--color-accent-muted`，悬停显示队列内容 tooltip。

---

## 9. 与 Claude Code 的对齐点

| 能力 | Claude Code | Leadero 现状 | 需要实现 |
|------|-------------|--------------|----------|
| 执行中入队 | ✅ commandQueue | ❌ 无 | Phase 2/3 |
| Escape 保存 partial | ✅ streamingText → assistant | ❌ 取消即丢失 | Phase 4 |
| 可中断工具 | ✅ SleepTool + abort | ❌ 无 | Phase 3 |
| 队列自动消费 | ✅ useQueueProcessor | ❌ 无 | Phase 5 |
| 阶段感知 UI | ✅ REPL 状态机 | ⚠️ 有但不细分 | Phase 1 |

---

## 10. 风险和注意事项

### 10.1 技术风险

| 风险 | 影响 | 缓解 |
|------|------|------|
| abort 后 restart 的竞态 | 可能重复发送消息 | QueryGuard 风格的状态版本号 |
| partial text 固化时机 | 可能固化不完整片段 | 在 API 返回后、引擎重置前保存 |
| 跨 iframe 队列同步 | 侧边栏/iframe 状态不一致 | 队列数据存在后端（BridgeState），前端只读 |
| **cancel 路由打不到执行实例** | **cancel 按钮无效，执行继续到自然结束** | **见 [Phase 0](#phase-0修复-cancel-路由最高优先级前置)，改走 factory 实例** |

> 🔧 **勘误（2026-07-15 代码验证）**：上表"跨 iframe 队列同步"行的缓解措施——*"队列数据存在后端（BridgeState），前端只读"*——是**事实性误解**。
>
> **BridgeState 从来不是"后端单一真相"**，它是 **per-instance 内存态**：
> - `SidebarBridge.ts:34-41`：闭包级 `let state` 对象，每个 Zotero 主窗口一份
> - `ChatWindowBridge.ts:38-54`：类私有字段，每个 chat 窗口一份
> - SidebarBridge 和 ChatWindowBridge 是**两个独立实例**，各自的 `steeringQueue` **互不可见**
>
> **代码验证后的真实状况**：
>
> 1. **steeringQueue 跨实例同步接近"伪需求"**：steering 的发起端（`useInputSend → handleSteer → sendToBackend`）和执行端（`onSteering` 回调闭包绑定的 ctx）**必须落在同一个 bridge 实例**才有意义。加上 `ChatWindowManager` 强制 chat 窗口全局唯一（`findAnyOpenWindow` 去重），同一 session 的活跃执行通常只有一个落点。跨实例的 steering 消费在当前架构下没有自然的执行端。
>
> 2. **真正痛点是 notify 单窗口**：`ctx.notify('progress', event)` 用 `BridgeTransport.notify`（`BridgeTransport.ts:92-97`）的 `windowObj.dispatchEvent(CustomEvent)`——**CustomEvent 不跨窗口**；ChatWindowBridge 的 iframe 通知用 `iframeWin.postMessage`——只发给那一个 iframe。**后果**：窗口 A 执行的进度事件，窗口 B 的 React 完全收不到。这会导致用户在 sidebar 看不到 chat 窗口正在执行的进度，可能重复发起 sendMessage（T6 测试场景的真正含义）。
>
> 3. **唯一跨窗口共享的是 Jotai store**：`Zotero.__leaderoJotaiStore`（`store.ts:11-31`）确实是跨窗口共享的（`chat.ts:4-5` 注释明确："Shared via Zotero.__leaderoJotaiStore for cross-window consistency"）。窗口 A 写 atom，窗口 B 的 React 同步响应。
>
> 4. **agentEngineFactory 跨窗口共享是未知数**：`agentEngineFactory`（`AgentEngineFactory.ts:66`）和 `AgentEngine` 单例都是模块级单例，是否跨窗口共享取决于 Gecko 是否为各 chrome 窗口复用模块缓存。这决定了 `sendMessage.ts:165` 的 executing 状态检查能否跨窗口生效——**需实测验证**（两窗口打印 `agentEngineFactory.create(sid)` 的身份）。
>
> **务实方案排序**：
> - **方案 A（推荐）：DB 落盘 queue + 共享 Jotai atom 做跨窗口唤醒**。queue 走 DB（与原文档 §10.1 意图一致），用版本号 atom（如 `queueVersionAtom`）让写入触发其他窗口响应，绕过 notify 不跨窗口的限制。
> - **方案 B（补充 A 的唤醒缺口）**：用共享 jotai atom 的跨窗口订阅代替 notify 的跨窗口缺失。
> - **方案 C（BroadcastChannel）**：可行但过度设计，代码库零使用，不如复用共享 store。
>
> **如果不做跨窗口同步的具体问题**：Phase 5 的 `execution_end` 触发 `flushPendingQueue` 依赖 notify——若队列在窗口 A、执行在窗口 B，B 的 `execution_end` 到不了 A，A 的队列永远不会被 flush。

### 10.2 体验风险

| 风险 | 影响 | 缓解 |
|------|------|------|
| thinking 阶段 abort 过于激进 | 用户可能不希望中断 | 提供配置项：thinking 阶段策略（interrupt / queue） |
| responding 阶段队列行为隐蔽 | 用户可能不知道输入已排队 | 明确 UI 提示 + 队列计数 badge |
| Stop 后 partial 被误认为完整回复 | 用户困惑 | 固化时追加 `[已停止]` 标记 |

### 10.3 向后兼容

- `executionStateAtom` 保持现有类型，内部增加 `phase` 字段
- `steeringQueue` 保持 API 兼容，内部扩展为 `MessageQueueItem[]`
- 前端组件通过 `executionPhaseAtom` 渐进增强，旧版本回退到当前行为

---

## 11. 测试场景

### T1: Thinking 阶段输入

```
1. 用户发送消息 → AI 开始 thinking
2. 用户在 thinking 阶段输入新消息 + Enter
3. 预期：当前推理中断，partial 保存，新输入触发重新推理
4. 验证：对话历史中无 [interrupted] 标记（或可选标记）
```

### T2: Executing 阶段输入（Steering）

```
1. AI 进入工具调用循环
2. 用户输入转向指令 + Enter
3. 预期：当前工具继续执行，完成后下一轮带用户输入
4. 验证：工具结果正常，模型看到转向指令
```

### T3: Responding 阶段输入

```
1. AI 正在流式输出文本
2. 用户输入新消息 + Enter
3. 预期：当前文本自然结束，自动发送新消息
4. 验证：队列计数从 1 变为 0，新消息出现在对话中
```

### T4: 队列中再输入

```
1. AI responding → 用户输入 A（入队）
2. AI responding → 用户输入 B（入队）
3. AI 结束
4. 预期：A 和 B 依次发送（或合并为一次）
5. 验证：两条消息都出现在对话中
```

### T5: Cancel 保存 Partial

```
1. AI 正在流式输出长文本
2. 用户点击 Stop
3. 预期：partial 文本作为 assistant 消息保存
4. 验证：对话历史中可见 partial 内容
```

### T6: 跨窗口一致性

```
1. 执行在 iframe 中 → sidebar 显示执行中
2. 用户在 sidebar 输入消息
3. 预期：sidebar 的 steering/queue 行为与 iframe 一致
4. 验证：Jotai atom 跨窗口同步
```

---

## 12. 待讨论问题

1. **thinking 阶段中断是否默认开启？** 还是做成可配置？
2. **队列消息是逐条发送还是合并为一次？** Claude Code 对 prompt 命令是批量 drain，Leadero 可能需要逐条以保持对话结构
3. **responding 阶段的 "队列发送" 是自动还是手动？** 自动更流畅，手动更可控
4. **abort 后是否插入 [interrupted] 标记？** Claude Code 的 `INTERRUPT_MESSAGE` 在 interrupt 场景下被跳过，Leadero 参考哪个行为？
5. **阶段区分是否暴露给前端 Prompt/方法论系统？** 方法论注入可能根据阶段调整行为

### 🔧 新增（2026-07-15 代码验证）

6. **🔴 cancel 路由 bug 是否优先单独修复？** 这个 bug 与本设计的分阶段路由无直接耦合——即使不推进整体设计，cancel 按钮对正在执行的 chat 基本无效也是现存缺陷。建议作为独立 hotfix 先修（见 [Phase 0](#phase-0修复-cancel-路由最高优先级前置)），不依赖整体设计推进。决策点：是打包进本设计，还是单独提 PR？
7. **跨窗口 progress 可见性是否纳入本设计范围？** [§10.1 勘误](#101-技术风险) 显示真正痛点不是 queue 跨实例同步（接近伪需求），而是 notify 单窗口导致 progress 事件不跨窗口。这会让 T6 测试场景（sidebar 看不到 chat 窗口执行进度）失败。决策点：本设计是否顺带解决跨窗口 progress 广播，还是单独立项？若纳入，倾向方案 A（DB 落盘 + 共享 Jotai atom 唤醒）还是 B（纯共享 atom 版本号）？
8. **queue 是否落 DB？** 现有 `steeringQueue` 是纯内存态（BridgeState 字段），cancel/destroy 即丢失。[§10.1 勘误](#101-技术风险) 指出若要跨窗口一致，queue 需落 DB。决策点：新的 `pendingUserQueue`（responding 阶段用）是否也落 DB 以与 steeringQueue 对齐？还是保持纯前端 Jotai atom（接受单实例局限）？这直接影响 Phase 2/5 的实现路径。
9. **agentEngineFactory 跨窗口共享需先实测验证**。在决定跨窗口方案前，需先确认 sidebar（主窗口 chrome realm）与 chat 窗口的 bridge handler 是否共享同一个 `agentEngineFactory` 实例。这决定了 `sendMessage.ts:165` 的 executing 状态检查能否跨窗口挡住重复执行。建议做一个身份验证实验（两窗口打印 `agentEngineFactory.create(sid)` 的引用是否相等）。
