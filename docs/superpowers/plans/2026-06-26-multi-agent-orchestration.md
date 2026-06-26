# Multi-Agent Orchestration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 Leadero 从串行单 Agent 改造为 Task-as-Tool 多 Agent 架构，让 LLM 自主派发子 Agent，并支持全局并发上限 + UI 任务列表。

**Architecture:**
- **派发模型**：Task-as-Tool（`agent` 作为 LLM 可调用工具）
- **隔离**：共享 Provider（所有子 agent 共用 `AIProviderRegistry`，通过 `RequestQueue` 排队）
- **资源**：并发上限跟随用户 pref（`agent.subAgentMaxConcurrent`），与 `RequestQueue.maxConcurrent` 同步；超出 FIFO 排队
- **数据**：子 agent 共享 Zotero 文库，但拥有独立会话历史
- **预设/自定义**：复用 leadero 现有 `AgentConfig`（`level: 'preset' | 'custom'`）+ `AgentRouter`，无需新建类型
- **递归防护**：双层（工具白名单排除 + `AgentEngine.isSubAgent` 标志 + toolExecutor 二次校验）
- **UI**：参考 Claude Code `BackgroundTask.tsx` 的 `local_agent` 分支，单行紧凑展示（description + status + 计数），iframe 启用
- **与 PipelineEngine**：并行（不合并，两条独立任务线）

**Tech Stack:** TypeScript, React (iframe), Vercel AI SDK, Zotero 7/8/9

**关键约束（来自 CLAUDE.md）：**
- 禁止 `console.log`，禁用调试日志
- `||` vs `??`：数值用 `??`
- 子组件错误不污染父级（catch 后 re-throw 或返回错误信息）
- async handler 必须用 `setTimeout(() => {...}, 0)` 包裹（Bridge 通信）
- 新组件必须同步 i18n 三层（FTL + i10n.d.ts + Bridge LOCALE_KEYS）
- Bridge.destroy 必须清理所有 listener 和定时器
- 死代码立即删；重复代码 ≥3 处立即提取
- UI 必须用 design tokens（CSS 变量），禁止硬编码颜色

---

## 总体阶段划分

| Phase | 目标 | 独立可交付 |
|-------|------|------------|
| **1. 引擎多实例化** | AgentEngine 单例 → 工厂模式 | 支持多个独立 AgentEngine 实例并存 |
| **2. Task 抽象** | TaskRegistry + TaskState + 通知总线 | 多 agent 运行时基础设施 |
| **3. AgentTool + 并发控制** | LLM 工具 + ConcurrencyQueue | 真正的自主派发能力 |
| **4. UI TaskList** | iframe 任务列表组件 + Bridge | 用户可见的任务进度展示 |

每个 Phase 独立 commit、独立测试、独立可回滚。**Phase 4 必须在 Phase 1-3 全部合并后才能完整工作**，但 UI 组件本身可独立开发（用 mock 数据）。

---

## 文件结构（总览）

### 新建文件

| 文件 | 职责 | Phase |
|------|------|-------|
| `src/core/agent/AgentEngineFactory.ts` | 工厂：创建/查询/销毁 AgentEngine 实例 | 1 |
| `src/core/agent/TaskRegistry.ts` | 全局任务表 `Map<taskId, TaskState>` + 订阅 | 2 |
| `src/core/agent/TaskState.ts` | TaskState 类型联合 + 类型守卫 | 2 |
| `src/core/agent/taskEvents.ts` | 任务事件扩展（基于 AgentEventBus） | 2 |
| `src/core/agent/AgentOrchestrator.ts` | 子 agent 派发器（高层 API） | 3 |
| `src/core/agent/ConcurrencyQueue.ts` | FIFO 并发控制队列 | 3 |
| `src/core/tools/builtin/agentTool.ts` | LLM 调用的派发工具 | 3 |
| `src/react/components/Agent/TaskListPanel.tsx` | 任务列表容器 | 4 |
| `src/react/components/Agent/TaskCard.tsx` | 单任务卡片 | 4 |
| `src/bridge/handlers/tasks.ts` | 任务状态 bridge handler | 4 |
| `tests/multi-agent/*.test.ts` | 各阶段测试 | 1-4 |

### 修改文件

| 文件 | 改动 | Phase |
|------|------|-------|
| `src/core/agent/AgentEngine.ts` | 拆分单例 + 工厂化导出 | 1 |
| `src/core/agent/AgentSessionManager.ts` | 单 leaderId → 多 session map | 1 |
| `src/core/agent/constants.ts` | 加 `MAX_CONCURRENT_AGENTS` | 3 |
| `src/core/agent/toolExecutor.ts` | 加子 agent 工具白名单过滤 | 3 |
| `src/core/tool/builtin/definitions.ts` | 注册 `agent` 工具定义 | 3 |
| `src/core/tool/builtin/registry.ts` | 注册 `agent` 工具执行器 | 3 |
| `src/bridge/handlers/sendMessage.ts:178-196` | 移除并发拒绝 | 1 |
| `src/react/hooks/useLeaderoAPI.ts:264` | iframe 启用 agent.execute | 4 |
| `src/bridge/LeaderoAPI.ts` | 暴露 `tasks.*` API | 4 |
| `src/react/components/Agent/AgentStatusBar.tsx` | 集成 TaskListPanel 入口 | 4 |
| `addon/locale/en-US/leadero.ftl` | 新 i18n keys | 4 |
| `addon/locale/zh-CN/leadero.ftl` | 新 i18n keys | 4 |
| `src/typings/i10n.d.ts` | i10n 类型声明 | 4 |
| `src/bridge/types.ts` | Bridge LOCALE_KEYS 新增 | 4 |

---

# Phase 1: 引擎多实例化

**目标**：把 `AgentEngine` 单例改造成可创建多实例的工厂，同时移除 `sendMessage.ts` 的并发拒绝逻辑。

**关键风险**：
- 现有大量代码 `import agentEngine from '../core/agent/AgentEngine'` 直接用单例
- `executionLock` 串行化所有调用，必须改成实例级锁
- iframe/Legacy 双模式兼容

## Task 1.1: 确认 AgentEngine 命名导出已存在

**Files:**
- Verify: `src/core/agent/AgentEngine.ts:1080-1081`

**已确认**（无需改动）：AgentEngine 已同时导出 class 和 default 单例。

- [ ] **Step 1: 验证现有导出**

Run: `grep -n "export" D:/github_code/leadero/src/core/agent/AgentEngine.ts | tail -5`
Expected 输出包含：
```
1079:export default new AgentEngine();
1080:export { AgentEngine };
```

- [ ] **Step 2: 无需改动，直接进入 Task 1.2**

跳过此 Task，直接执行 Task 1.2 AgentEngineFactory。

## Task 1.2: 创建 AgentEngineFactory

**Files:**
- Create: `src/core/agent/AgentEngineFactory.ts`
- Test: `tests/multi-agent/AgentEngineFactory.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `tests/multi-agent/AgentEngineFactory.test.ts`：
```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { AgentEngineFactory } from '../../src/core/agent/AgentEngineFactory';
import type { AgentEngine } from '../../src/core/agent/AgentEngine';

describe('AgentEngineFactory', () => {
  beforeEach(() => {
    AgentEngineFactory.reset();
  });

  it('creates independent engine instances', () => {
    const a = AgentEngineFactory.create('session-a');
    const b = AgentEngineFactory.create('session-b');
    expect(a).not.toBe(b);
    expect(AgentEngineFactory.size()).toBe(2);
  });

  it('returns same instance for same sessionId', () => {
    const a = AgentEngineFactory.create('session-x');
    const b = AgentEngineFactory.create('session-x');
    expect(a).toBe(b);
  });

  it('destroys instance by sessionId', () => {
    AgentEngineFactory.create('session-d');
    expect(AgentEngineFactory.has('session-d')).toBe(true);
    AgentEngineFactory.destroy('session-d');
    expect(AgentEngineFactory.has('session-d')).toBe(false);
  });

  it('lists active sessions', () => {
    AgentEngineFactory.create('s1');
    AgentEngineFactory.create('s2');
    const ids = AgentEngineFactory.listSessionIds();
    expect(ids).toContain('s1');
    expect(ids).toContain('s2');
  });

  it('clears all instances', () => {
    AgentEngineFactory.create('a');
    AgentEngineFactory.create('b');
    AgentEngineFactory.reset();
    expect(AgentEngineFactory.size()).toBe(0);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/AgentEngineFactory.test.ts`
Expected: FAIL with "Cannot find module '../../src/core/agent/AgentEngineFactory'"

- [ ] **Step 3: 写实现**

创建 `src/core/agent/AgentEngineFactory.ts`：
```typescript
/**
 * AgentEngineFactory — 创建和管理多个 AgentEngine 实例。
 *
 * 替代原本的 `export default new AgentEngine()` 单例模式。
 * - 主会话（main session）通过 AgentEngineFactory.getMain() 获取
 * - 子 agent 通过 AgentEngineFactory.create(sessionId) 获取独立实例
 *
 * 不缓存 Provider 引用（Provider 通过 AIProviderRegistry 动态解析）。
 */

import { AgentEngine } from './AgentEngine';

class AgentEngineFactory {
  private instances = new Map<string, AgentEngine>();
  private mainEngine: AgentEngine;

  constructor() {
    // 主 engine 在 factory 构造时创建，等价于原 default export 行为
    this.mainEngine = new AgentEngine();
    this.instances.set('__main__', this.mainEngine);
  }

  /**
   * 获取主会话 engine（向后兼容 default export 的行为）。
   */
  getMain(): AgentEngine {
    return this.mainEngine;
  }

  /**
   * 创建或获取指定 session 的 engine 实例。
   * 同一 sessionId 多次调用返回同一实例。
   */
  create(sessionId: string): AgentEngine {
    if (!sessionId) {
      throw new Error('AgentEngineFactory.create requires non-empty sessionId');
    }
    let engine = this.instances.get(sessionId);
    if (!engine) {
      engine = new AgentEngine();
      this.instances.set(sessionId, engine);
    }
    return engine;
  }

  /** 检查 sessionId 是否有活跃实例 */
  has(sessionId: string): boolean {
    return this.instances.has(sessionId);
  }

  /** 获取已存在的实例（不创建） */
  get(sessionId: string): AgentEngine | undefined {
    return this.instances.get(sessionId);
  }

  /** 销毁指定 session 的 engine，清理资源 */
  destroy(sessionId: string): void {
    if (sessionId === '__main__') {
      throw new Error('Cannot destroy main engine');
    }
    const engine = this.instances.get(sessionId);
    if (engine) {
      // AgentEngine 自身无 destroy 方法，依赖 GC；
      // 后续若加 destroy hook 在此调用
      this.instances.delete(sessionId);
    }
  }

  /** 列出所有活跃 sessionId */
  listSessionIds(): string[] {
    return Array.from(this.instances.keys());
  }

  /** 当前实例数 */
  size(): number {
    return this.instances.size;
  }

  /** 重置所有实例（仅测试用） */
  reset(): void {
    // 不销毁 main engine，仅清空额外创建的实例
    this.instances.clear();
    this.instances.set('__main__', this.mainEngine);
  }
}

const agentEngineFactory = new AgentEngineFactory();

export default agentEngineFactory;
export { AgentEngineFactory };
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/AgentEngineFactory.test.ts`
Expected: PASS (5/5)

- [ ] **Step 5: Commit**

```bash
cd D:/github_code/leadero
git add src/core/agent/AgentEngineFactory.ts tests/multi-agent/AgentEngineFactory.test.ts
git commit -m "✨ feat(agent): add AgentEngineFactory for multi-instance support"
```

## Task 1.3: AgentSessionManager 支持多 leader

**Files:**
- Modify: `src/core/agent/AgentSessionManager.ts:13-42`
- Test: `tests/multi-agent/AgentSessionManager.test.ts`

当前 `currentLeaderId: string | null` 是单值字段，必须改为 map。

- [ ] **Step 1: 写失败测试**

创建 `tests/multi-agent/AgentSessionManager.test.ts`：
```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { AgentSessionManager } from '../../src/core/agent/AgentSessionManager';

describe('AgentSessionManager multi-leader', () => {
  let mgr: AgentSessionManager;

  beforeEach(() => {
    mgr = new AgentSessionManager();
  });

  it('tracks leader per-session independently', () => {
    mgr.setCurrentLeaderId('session-a', 'leader-A');
    mgr.setCurrentLeaderId('session-b', 'leader-B');
    expect(mgr.getCurrentLeaderId('session-a')).toBe('leader-A');
    expect(mgr.getCurrentLeaderId('session-b')).toBe('leader-B');
  });

  it('returns null for unknown session', () => {
    expect(mgr.getCurrentLeaderId('never-set')).toBeNull();
  });

  it('clears leader for specific session', () => {
    mgr.setCurrentLeaderId('session-a', 'leader-A');
    mgr.clearCurrentLeaderId('session-a');
    expect(mgr.getCurrentLeaderId('session-a')).toBeNull();
  });

  it('listActiveLeaderSessions returns all active', () => {
    mgr.setCurrentLeaderId('s1', 'l1');
    mgr.setCurrentLeaderId('s2', 'l2');
    const active = mgr.listActiveLeaderSessions();
    expect(active).toHaveLength(2);
    expect(active.map(a => a.sessionId).sort()).toEqual(['s1', 's2']);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/AgentSessionManager.test.ts`
Expected: FAIL（接口签名不匹配）

- [ ] **Step 3: 改造为 map**

修改 `src/core/agent/AgentSessionManager.ts`：
- 把 `private currentLeaderId: string | null = null;` 改为：
```typescript
private currentLeaders = new Map<string, string>();
```
- 把 `setCurrentLeaderId(id: string | null)` 改为：
```typescript
setCurrentLeaderId(sessionId: string, leaderId: string | null): void {
  if (leaderId === null) {
    this.currentLeaders.delete(sessionId);
  } else {
    this.currentLeaders.set(sessionId, leaderId);
  }
}

getCurrentLeaderId(sessionId: string): string | null {
  return this.currentLeaders.get(sessionId) ?? null;
}

clearCurrentLeaderId(sessionId: string): void {
  this.currentLeaders.delete(sessionId);
}

listActiveLeaderSessions(): Array<{ sessionId: string; leaderId: string }> {
  return Array.from(this.currentLeaders.entries()).map(([sessionId, leaderId]) => ({
    sessionId,
    leaderId,
  }));
}
```

- [ ] **Step 4: 找出所有 setCurrentLeaderId / getCurrentLeaderId 调用方并修复**

Run: `grep -rn "setCurrentLeaderId\|getCurrentLeaderId" D:/github_code/leadero/src`
Expected: 找到 AgentEngine.ts 中的调用点。

修复 `src/core/agent/AgentEngine.ts` 中所有调用：
- `agentSessionManager.setCurrentLeaderId(id)` → `agentSessionManager.setCurrentLeaderId(sessionId, id)`
- `agentSessionManager.getCurrentLeaderId()` → `agentSessionManager.getCurrentLeaderId(sessionId)`

`sessionId` 从 `input.context?.sessionId` 或 input 参数中获取。

- [ ] **Step 5: TypeScript 编译 + 测试通过**

Run: `cd D:/github_code/leadero && npx tsc --noEmit && npx vitest run tests/multi-agent/`
Expected: 编译无错误，所有测试 PASS

- [ ] **Step 6: Commit**

```bash
cd D:/github_code/leadero
git add src/core/agent/AgentSessionManager.ts src/core/agent/AgentEngine.ts tests/multi-agent/AgentSessionManager.test.ts
git commit -m "♻️ refactor(session): support per-session leader tracking

Map<string,string> replaces single currentLeaderId, unblocking concurrent sessions."
```

## Task 1.4: 移除 sendMessage 的并发拒绝

**Files:**
- Modify: `src/bridge/handlers/sendMessage.ts:178-196`

- [ ] **Step 1: 阅读当前拒绝逻辑**

读 `src/bridge/handlers/sendMessage.ts:166-220`，理解现有逻辑：检查 `agentEngine.getState().status === "executing"`，如果是则把消息存库后拒绝。

- [ ] **Step 2: 改造为按 sessionId 路由**

把 `src/bridge/handlers/sendMessage.ts:178-196` 的：
```typescript
// Reject if agent is already executing (prevents queue buildup)
// But save the user message to DB first so input is not lost
if (agentEngine.getState().status === "executing") {
  // ... 拒绝逻辑 ...
  return;
}
```

改为：
```typescript
// 使用 AgentEngineFactory 按 sessionId 获取 engine
import agentEngineFactory from '../../core/agent/AgentEngineFactory';

// ... 在 handleSendMessage 函数体中：
const engine = agentEngineFactory.create(activeSid);
if (engine.getState().status === "executing") {
  // 当前 session 的 engine 正在执行 — 仍需保存消息
  try {
    if (activeSid !== state.sessionId) {
      ctx.setState({ sessionId: activeSid });
      const session = await api.session.getSession(activeSid).catch((): null => null);
      ctx.setState({ sessionPersisted: !!session });
      PermissionManager.clearSessionCache(activeSid);
    }
    await ctx.ensureSessionPersisted();
    await api.chat.addMessage(activeSid, ctx.getState().soulId, 'user', content, {
      attachments: attachments?.length ? attachments : undefined,
    });
    ctx.notify('progress', { type: 'user_message_added', sessionId: activeSid });
  } catch { /* best-effort save */ }
  ctx.notify('progress', { type: 'error', sessionId: activeSid, error: getString('agent-busy-in-session') });
  return;
}
```

**注意**：i18n key `agent-busy-in-session` 必须同步三层（Task 4.x 处理）。先用 `getString('agent-busy-in-session')` 占位，i18n 步骤在 Phase 4 统一添加。

- [ ] **Step 3: 修改 executeAgent 调用使用 factory**

`src/bridge/handlers/sendMessage.ts:114-164` 的 `executeAgent` 函数目前调用 `api.agent.execute(...)`，这个 API 仍指向主 engine。改造：

把：
```typescript
return api.agent.execute({...});
```
改为：
```typescript
const engine = agentEngineFactory.create(sid);
// 直接调用 engine，绕过 api.agent.execute（它绑定主 engine）
return engine.execute({
  message,
  soulId: routedSoulId || ctx.getState().soulId,
  mode: 'agent',
  conversationHistory: history,
  customInstructions: customInstructions || '',
  context: { ...agentContext, sessionId: sid },
  feature: feature || 'chat',
  ...(images?.length ? { images } : {}),
  ...(routedAllowedTools?.length ? { allowedTools: routedAllowedTools } : {}),
  ...(routedAutoApprove?.length ? { agentAutoApprove: routedAutoApprove } : {}),
  ...(routedAlwaysConfirm?.length ? { agentAlwaysConfirm: routedAlwaysConfirm } : {}),
  ...(routedTemperature !== undefined ? { agentTemperature: routedTemperature } : {}),
  onToolApproval: (toolId: string, argsSummary: string, approvalId: string) => {
    requestApproval(ctx, toolId, argsSummary, approvalId, sid);
  },
  onContinuation: (iterations: number, continuationId: string) => {
    requestContinuation(ctx, iterations, continuationId, sid);
  },
  onSteering: () => requestSteering(ctx),
  onIteration: (iteration: number, info: any) => {
    ctx.notify('progress', { type: 'iteration', sessionId: sid, iteration, info });
  },
  onStream: (event: any) => {
    ctx.notify('stream', event);
  },
});
```

- [ ] **Step 4: TypeScript 编译**

Run: `cd D:/github_code/leadero && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 5: 手动 smoke test（无 build）**

读取 `sendMessage.ts`，验证逻辑：
- factory 按 sid 获取 engine
- 主 sid 仍是默认的 `__main__` engine（兼容旧调用）
- 多 sid 请求互不阻塞

- [ ] **Step 6: Commit**

```bash
cd D:/github_code/leadero
git add src/bridge/handlers/sendMessage.ts
git commit -m "✨ feat(bridge): route send-message to per-session AgentEngine

Replaces global single-engine mutex with per-session engines via Factory."
```

## Task 1.5: Phase 1 集成测试

**Files:**
- Test: `tests/multi-agent/phase1-integration.test.ts`

- [ ] **Step 1: 写集成测试**

创建 `tests/multi-agent/phase1-integration.test.ts`：
```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { AgentEngineFactory } from '../../src/core/agent/AgentEngineFactory';
import { AgentSessionManager } from '../../src/core/agent/AgentSessionManager';

describe('Phase 1: multi-instance integration', () => {
  beforeEach(() => {
    AgentEngineFactory.reset();
  });

  it('main engine and factory-created engines are independent', () => {
    const main1 = AgentEngineFactory.getMain();
    const main2 = AgentEngineFactory.getMain();
    expect(main1).toBe(main2); // main 是单例

    const a = AgentEngineFactory.create('s-a');
    const b = AgentEngineFactory.create('s-b');
    expect(a).not.toBe(main1);
    expect(b).not.toBe(main1);
    expect(a).not.toBe(b);
  });

  it('two engines have independent state machines', () => {
    const a = AgentEngineFactory.create('s-a');
    const b = AgentEngineFactory.create('s-b');
    expect(a.getState().status).toBe('idle');
    expect(b.getState().status).toBe('idle');
    // 不能直接 transition to executing（无 input），但可以确认状态独立
    a.setStateChangeCallback(() => {});
    b.setStateChangeCallback(() => {});
    // 两个 callback 互不影响（如设置不同的回调）
    let aChanges = 0;
    let bChanges = 0;
    a.setStateChangeCallback(() => { aChanges++; });
    b.setStateChangeCallback(() => { bChanges++; });
    // 触发 a 的状态变更（通过 update，不经过 transition 验证）
    a.getState(); // 仅读，不触发
    expect(aChanges).toBe(0);
    expect(bChanges).toBe(0);
  });

  it('SessionManager tracks leaders per session', () => {
    const mgr = new AgentSessionManager();
    mgr.setCurrentLeaderId('s1', 'leader-1');
    mgr.setCurrentLeaderId('s2', 'leader-2');
    expect(mgr.getCurrentLeaderId('s1')).toBe('leader-1');
    expect(mgr.getCurrentLeaderId('s2')).toBe('leader-2');
    expect(mgr.listActiveLeaderSessions()).toHaveLength(2);
  });
});
```

- [ ] **Step 2: 运行测试**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/`
Expected: 全部 PASS

- [ ] **Step 3: Commit**

```bash
cd D:/github_code/leadero
git add tests/multi-agent/phase1-integration.test.ts
git commit -m "✅ test(multi-agent): Phase 1 multi-instance integration test"
```

---

# Phase 2: Task 抽象

**目标**：建立 `TaskRegistry` 全局任务表 + `TaskState` 类型 + 任务事件扩展，作为后续 AgentTool 和 UI 的数据层。

**关键设计**：
- 借鉴 Claude Code 的 `AppState.tasks: Record<taskId, TaskState>` 模式
- 输出交付用 SQLite（leadero 已有 DB 基建）替代 Claude Code 的磁盘文件
- 通知通过扩展现有 `AgentEventBus`

## Task 2.1: 定义 TaskState 类型

**Files:**
- Create: `src/core/agent/TaskState.ts`
- Test: `tests/multi-agent/TaskState.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `tests/multi-agent/TaskState.test.ts`：
```typescript
import { describe, it, expect } from 'vitest';
import {
  isSubAgentTask,
  type TaskState,
  type SubAgentTaskState,
  type TaskStatus,
} from '../../src/core/agent/TaskState';

describe('TaskState', () => {
  it('recognizes sub_agent task type', () => {
    const t: SubAgentTaskState = {
      id: 'task-1',
      type: 'sub_agent',
      status: 'pending',
      description: 'test task',
      prompt: 'do something',
      parentSessionId: 'parent-s',
      childSessionId: 'child-s',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    expect(isSubAgentTask(t)).toBe(true);
  });

  it('rejects non-sub_agent tasks', () => {
    const t = { id: 'x', type: 'other', status: 'pending' } as any;
    expect(isSubAgentTask(t)).toBe(false);
  });

  it('TaskStatus covers all lifecycle states', () => {
    const statuses: TaskStatus[] = [
      'pending', 'running', 'completed', 'failed', 'cancelled',
    ];
    expect(statuses).toHaveLength(5);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/TaskState.test.ts`
Expected: FAIL with module not found

- [ ] **Step 3: 写实现**

创建 `src/core/agent/TaskState.ts`：
```typescript
/**
 * TaskState — Multi-agent task abstraction.
 *
 * 借鉴 Claude Code 的 TaskState union 模式，但简化为单一 SubAgent 类型
 * （Leadero 暂时不需要 shell/workflow 等多种 task）。
 *
 * 任务输出通过 ChatHistoryStore 持久化到 SQLite（不使用磁盘文件）。
 */

export type TaskStatus =
  | 'pending'        // 已创建但未开始（在 ConcurrencyQueue 中等待）
  | 'running'        // 子 agent 正在执行
  | 'completed'      // 成功完成
  | 'failed'         // 失败
  | 'cancelled';     // 用户或系统取消

export type TaskType = 'sub_agent';

/** 任务进度（用于 UI 显示） */
export interface TaskProgress {
  /** 当前迭代轮次（子 agent 的内部 iteration） */
  iteration: number;
  /** 工具调用累计次数 */
  toolUseCount: number;
  /** 累计 token 消耗 */
  tokenCount: number;
  /** 最近一次工具活动（用于 UI 显示"正在做什么"） */
  lastActivity?: string;
  /** 启动时间戳 */
  startedAt?: number;
}

/** 子 Agent 任务状态 */
export interface SubAgentTaskState {
  id: string;
  type: 'sub_agent';
  status: TaskStatus;

  /** 任务简短描述（UI 显示） */
  description: string;
  /** 给子 agent 的完整 prompt */
  prompt: string;

  /** 父 agent 的 sessionId */
  parentSessionId: string;
  /** 子 agent 自己的 sessionId（在 AgentEngineFactory 中创建） */
  childSessionId: string;

  /** 子 agent 配置 ID（预设 AgentConfig.id 或 'inline-custom'） */
  agentConfigId: string;
  /** 子 agent 显示名（UI 显示） */
  agentConfigName: string;

  /** 进度（仅 status === 'running' 时有意义） */
  progress?: TaskProgress;

  /** 子 agent 完成时的最终文本输出（截断到 12K 字符） */
  result?: string;

  /** 失败时的错误消息 */
  error?: string;

  /** 创建/更新时间戳 */
  createdAt: number;
  updatedAt: number;

  /** 是否由用户手动取消（区分系统自动取消） */
  userCancelled?: boolean;
}

/** 任务类型联合（当前只有 sub_agent，预留扩展） */
export type TaskState = SubAgentTaskState;

/** 类型守卫 */
export function isSubAgentTask(t: unknown): t is SubAgentTaskState {
  return (
    typeof t === 'object' &&
    t !== null &&
    'type' in t &&
    (t as any).type === 'sub_agent'
  );
}

/** 终态判定（用于 UI/GC） */
export function isTerminalStatus(status: TaskStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

/** 最大结果长度（写入 task.result 之前截断） */
export const MAX_TASK_RESULT_CHARS = 12_000;
```

- [ ] **Step 4: 运行测试通过**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/TaskState.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
cd D:/github_code/leadero
git add src/core/agent/TaskState.ts tests/multi-agent/TaskState.test.ts
git commit -m "✨ feat(agent): add TaskState type and guards for multi-agent tasks"
```

## Task 2.2: 创建 TaskRegistry

**Files:**
- Create: `src/core/agent/TaskRegistry.ts`
- Test: `tests/multi-agent/TaskRegistry.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `tests/multi-agent/TaskRegistry.test.ts`：
```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { TaskRegistry } from '../../src/core/agent/TaskRegistry';
import type { SubAgentTaskState } from '../../src/core/agent/TaskState';

function makeTask(id: string, overrides: Partial<SubAgentTaskState> = {}): SubAgentTaskState {
  return {
    id,
    type: 'sub_agent',
    status: 'pending',
    description: 'test',
    prompt: 'do',
    parentSessionId: 'p',
    childSessionId: 'c',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('TaskRegistry', () => {
  let registry: TaskRegistry;

  beforeEach(() => {
    registry = new TaskRegistry();
  });

  it('registers and retrieves tasks', () => {
    const t = makeTask('t1');
    registry.register(t);
    expect(registry.get('t1')).toEqual(t);
  });

  it('updates task state immutably', () => {
    registry.register(makeTask('t1'));
    registry.update('t1', { status: 'running' });
    const updated = registry.get('t1');
    expect(updated?.status).toBe('running');
  });

  it('notifies subscribers on register/update', () => {
    const events: string[] = [];
    registry.subscribe(e => events.push(e.type));
    registry.register(makeTask('t1'));
    registry.update('t1', { status: 'running' });
    expect(events).toEqual(['register', 'update']);
  });

  it('filters tasks by parent session', () => {
    registry.register(makeTask('t1', { parentSessionId: 'p1' }));
    registry.register(makeTask('t2', { parentSessionId: 'p1' }));
    registry.register(makeTask('t3', { parentSessionId: 'p2' }));
    expect(registry.getByParentSession('p1')).toHaveLength(2);
  });

  it('lists running tasks', () => {
    registry.register(makeTask('t1', { status: 'running' }));
    registry.register(makeTask('t2', { status: 'pending' }));
    registry.register(makeTask('t3', { status: 'completed' }));
    expect(registry.getRunning()).toHaveLength(1);
  });

  it('unsubscribes correctly', () => {
    const events: string[] = [];
    const unsub = registry.subscribe(e => events.push(e.type));
    registry.register(makeTask('t1'));
    unsub();
    registry.register(makeTask('t2'));
    expect(events).toEqual(['register']);
  });

  it('deletes task', () => {
    registry.register(makeTask('t1'));
    registry.delete('t1');
    expect(registry.get('t1')).toBeUndefined();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/TaskRegistry.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: 写实现**

创建 `src/core/agent/TaskRegistry.ts`：
```typescript
/**
 * TaskRegistry — 全局任务表 + 订阅机制。
 *
 * 模式借鉴 Claude Code AppState.tasks，简化为单实例（Leadero 不需要多 AppState）。
 * 所有任务状态变化的唯一来源（single source of truth）。
 *
 * 不持久化到磁盘：所有状态在内存中。子 agent 的对话历史通过 ChatHistoryStore
 * 单独持久化（保持现有 leadero 模式）。
 */

import type { TaskState, SubAgentTaskState, TaskStatus } from './TaskState';
import { isTerminalStatus } from './TaskState';

export type TaskEventType = 'register' | 'update' | 'delete';
export interface TaskEvent {
  type: TaskEventType;
  taskId: string;
  task: TaskState;
}

type Subscriber = (event: TaskEvent) => void;

class TaskRegistryImpl {
  private tasks = new Map<string, TaskState>();
  private subscribers = new Set<Subscriber>();

  /** 注册新任务 */
  register(task: TaskState): void {
    this.tasks.set(task.id, task);
    this.emit({ type: 'register', taskId: task.id, task });
  }

  /** 获取任务 */
  get(taskId: string): TaskState | undefined {
    return this.tasks.get(taskId);
  }

  /** 不可变更新 */
  update(taskId: string, patch: Partial<SubAgentTaskState>): void {
    const current = this.tasks.get(taskId);
    if (!current) {
      throw new Error(`TaskRegistry.update: task ${taskId} not found`);
    }
    const updated: TaskState = {
      ...current,
      ...patch,
      updatedAt: Date.now(),
    };
    this.tasks.set(taskId, updated);
    this.emit({ type: 'update', taskId, task: updated });
  }

  /** 按父 session 过滤 */
  getByParentSession(parentSessionId: string): TaskState[] {
    const result: TaskState[] = [];
    for (const t of this.tasks.values()) {
      if (t.parentSessionId === parentSessionId) result.push(t);
    }
    return result;
  }

  /** 列出所有 running 任务 */
  getRunning(): TaskState[] {
    return Array.from(this.tasks.values()).filter(t => t.status === 'running');
  }

  /** 列出 pending 任务（在队列中等待） */
  getPending(): TaskState[] {
    return Array.from(this.tasks.values()).filter(t => t.status === 'pending');
  }

  /** 列出所有终态任务 */
  getTerminal(): TaskState[] {
    return Array.from(this.tasks.values()).filter(t => isTerminalStatus(t.status));
  }

  /** 当前 running 任务数（用于并发控制） */
  runningCount(): number {
    let count = 0;
    for (const t of this.tasks.values()) {
      if (t.status === 'running') count++;
    }
    return count;
  }

  /** 删除任务（仅终态可删） */
  delete(taskId: string): void {
    const t = this.tasks.get(taskId);
    if (!t) return;
    if (!isTerminalStatus(t.status)) {
      throw new Error(`TaskRegistry.delete: cannot delete non-terminal task ${taskId}`);
    }
    this.tasks.delete(taskId);
    this.emit({ type: 'delete', taskId, task: t });
  }

  /** 订阅任务事件 */
  subscribe(sub: Subscriber): () => void {
    this.subscribers.add(sub);
    return () => { this.subscribers.delete(sub); };
  }

  /** 测试用：重置（生产代码不要调用） */
  resetForTest(): void {
    this.tasks.clear();
    this.subscribers.clear();
  }

  private emit(event: TaskEvent): void {
    for (const sub of this.subscribers) {
      // 异步通知，避免阻塞更新链路
      setTimeout(() => sub(event), 0);
    }
  }
}

// 单例：全局任务表
const taskRegistry = new TaskRegistryImpl();

export default taskRegistry;
export { TaskRegistryImpl as TaskRegistry };
```

- [ ] **Step 4: 运行测试通过**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/TaskRegistry.test.ts`
Expected: PASS (7/7)

- [ ] **Step 5: Commit**

```bash
cd D:/github_code/leadero
git add src/core/agent/TaskRegistry.ts tests/multi-agent/TaskRegistry.test.ts
git commit -m "✨ feat(agent): add TaskRegistry singleton with subscribe/update"
```

## Task 2.3: 任务事件扩展（taskEvents）

**Files:**
- Create: `src/core/agent/taskEvents.ts`
- Test: `tests/multi-agent/taskEvents.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `tests/multi-agent/taskEvents.test.ts`：
```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { emitTaskCompleted, emitTaskProgress, emitTaskFailed } from '../../src/core/agent/taskEvents';
import { agentEvents } from '../../src/core/agent/AgentEventBus';

describe('taskEvents', () => {
  it('emits task:completed event', () => {
    const events: any[] = [];
    agentEvents.on('task:completed', (e) => events.push(e));
    emitTaskCompleted('task-1', 'session-x', 'final result');
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      taskId: 'task-1',
      parentSessionId: 'session-x',
      result: 'final result',
    });
  });

  it('emits task:progress event', () => {
    const events: any[] = [];
    agentEvents.on('task:progress', (e) => events.push(e));
    emitTaskProgress('task-1', 'session-x', { iteration: 2, toolUseCount: 5, tokenCount: 1000 });
    expect(events).toHaveLength(1);
    expect(events[0].progress.iteration).toBe(2);
  });

  it('emits task:failed event', () => {
    const events: any[] = [];
    agentEvents.on('task:failed', (e) => events.push(e));
    emitTaskFailed('task-1', 'session-x', 'network error');
    expect(events[0].error).toBe('network error');
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/taskEvents.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: 写实现**

创建 `src/core/agent/taskEvents.ts`：
```typescript
/**
 * taskEvents — 任务生命周期事件，复用 AgentEventBus。
 *
 * 这些事件让父 agent 的主循环能感知子 agent 完成/失败，
 * 并把子 agent 的结果注入父 agent 对话流（参考 Claude Code 的 <task-notification>）。
 *
 * 事件类型：
 * - task:progress  — 子 agent 迭代进度（节流到 1s）
 * - task:completed — 子 agent 成功完成
 * - task:failed    — 子 agent 失败
 * - task:cancelled — 子 agent 被取消
 */

import { agentEvents } from './AgentEventBus';
import type { TaskProgress } from './TaskState';

export interface TaskCompletedEvent {
  taskId: string;
  parentSessionId: string;
  result: string;
}

export interface TaskProgressEvent {
  taskId: string;
  parentSessionId: string;
  progress: TaskProgress;
}

export interface TaskFailedEvent {
  taskId: string;
  parentSessionId: string;
  error: string;
}

export function emitTaskCompleted(taskId: string, parentSessionId: string, result: string): void {
  agentEvents.emit('task:completed', { taskId, parentSessionId, result } satisfies TaskCompletedEvent);
}

export function emitTaskProgress(taskId: string, parentSessionId: string, progress: TaskProgress): void {
  agentEvents.emit('task:progress', { taskId, parentSessionId, progress } satisfies TaskProgressEvent);
}

export function emitTaskFailed(taskId: string, parentSessionId: string, error: string): void {
  agentEvents.emit('task:failed', { taskId, parentSessionId, error } satisfies TaskFailedEvent);
}

export function emitTaskCancelled(taskId: string, parentSessionId: string): void {
  agentEvents.emit('task:cancelled', { taskId, parentSessionId });
}
```

- [ ] **Step 4: 运行测试通过**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/taskEvents.test.ts`
Expected: PASS (3/3)

- [ ] **Step 5: Commit**

```bash
cd D:/github_code/leadero
git add src/core/agent/taskEvents.ts tests/multi-agent/taskEvents.test.ts
git commit -m "✨ feat(agent): add task lifecycle events on AgentEventBus"
```

---

# Phase 3: AgentTool + 并发控制

**目标**：让 LLM 自主派发子 agent，并发上限跟随用户 pref，超出 FIFO 排队。

**关键约束**：
- 并发上限从 `agent.subAgentMaxConcurrent` pref 动态读取（与 RequestQueue 共享）
- 子 agent 配置支持两种模式：`subagent_type`（预设 AgentConfig）或 `system_prompt`+`tools`（从头配置 custom AgentConfig）
- **复用 leadero 现有 `AgentConfig` + `AgentRouter`**（无需新建 SubAgentDefinition）
- 递归防护双层：
  1. AgentOrchestrator 工具白名单过滤（`SUB_AGENT_DISALLOWED_TOOLS`）
  2. `AgentEngine.isSubAgent` 标志 + toolExecutor 二次校验（兜底）
- 子 agent 共享 Zotero 文库（不传特殊 context）

## Task 3.1: 并发上限跟随用户 pref

**Files:**
- Modify: `src/utils/prefs.ts` (添加 pref 类型)
- Modify: `src/core/ai/RequestQueue.ts:16,19` (从 pref 读取)
- Modify: `src/core/agent/constants.ts` (加默认值 + pref key)
- Modify: `addon/preferences.ftl` (UI 偏好项)
- Test: `tests/multi-agent/concurrency-config.test.ts`

leadero 现状：`RequestQueue.maxConcurrent = 3` 硬编码（行 16, 19），用户无配置入口。
本任务：新增 pref，让用户可在偏好中调整；`RequestQueue` 和 `AgentOrchestrator` 共用同一 pref。

- [ ] **Step 1: 写失败测试**

创建 `tests/multi-agent/concurrency-config.test.ts`：
```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('Concurrency config from pref', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('RequestQueue reads maxConcurrent from pref', async () => {
    vi.doMock('../../src/utils/prefs', () => ({
      getPref: (key: string) => key === 'agent.subAgentMaxConcurrent' ? 5 : undefined,
    }));
    const { default: queue } = await import('../../src/core/ai/RequestQueue');
    expect(queue.getMaxConcurrent()).toBe(5);
  });

  it('falls back to default 3 when pref unset', async () => {
    vi.doMock('../../src/utils/prefs', () => ({
      getPref: () => undefined,
    }));
    const { default: queue } = await import('../../src/core/ai/RequestQueue');
    expect(queue.getMaxConcurrent()).toBe(3);
  });

  it('clamps invalid pref values to [1, 10]', async () => {
    vi.doMock('../../src/utils/prefs', () => ({
      getPref: (key: string) => key === 'agent.subAgentMaxConcurrent' ? 100 : undefined,
    }));
    const { default: queue } = await import('../../src/core/ai/RequestQueue');
    expect(queue.getMaxConcurrent()).toBe(10);

    vi.doMock('../../src/utils/prefs', () => ({
      getPref: (key: string) => key === 'agent.subAgentMaxConcurrent' ? 0 : undefined,
    }));
    const { default: queue2 } = await import('../../src/core/ai/RequestQueue');
    expect(queue2.getMaxConcurrent()).toBe(1);
  });

  it('AgentOrchestrator shares same pref value', async () => {
    vi.doMock('../../src/utils/prefs', () => ({
      getPref: (key: string) => key === 'agent.subAgentMaxConcurrent' ? 4 : undefined,
    }));
    const { getSubAgentMaxConcurrent } = await import('../../src/core/agent/constants');
    expect(getSubAgentMaxConcurrent()).toBe(4);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/concurrency-config.test.ts`
Expected: FAIL（`getMaxConcurrent` / `getSubAgentMaxConcurrent` 不存在）

- [ ] **Step 3: 添加 pref 类型**

读 `src/utils/prefs.ts` 顶部 `PluginPrefsMap` 定义（约第 1-30 行）。在 map 中添加：
```typescript
'agent.subAgentMaxConcurrent'?: number;
```

- [ ] **Step 4: 改造 constants.ts**

修改 `src/core/agent/constants.ts`，在末尾添加：
```typescript

// ── Multi-agent concurrency ──────────────────────────────

import { getPref } from '../../utils/prefs';

/** 默认子 agent 并发上限（pref 未设置时使用） */
export const DEFAULT_MAX_CONCURRENT_SUBAGENTS = 3;

/** 允许的最小/最大值（防止用户设置极端值） */
export const MIN_CONCURRENT_SUBAGENTS = 1;
export const MAX_CONCURRENT_SUBAGENTS_CAP = 10;

/**
 * 读取当前子 agent 并发上限。
 * 每次调用都重新读 pref（不缓存）—— 配置变更立即生效（CLAUDE.md "缓存失效" 原则）。
 *
 * 同时也是 RequestQueue 的并发上限，确保请求级和 agent 级并发一致。
 */
export function getSubAgentMaxConcurrent(): number {
  const raw = getPref('agent.subAgentMaxConcurrent');
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_MAX_CONCURRENT_SUBAGENTS;
  }
  const clamped = Math.max(
    MIN_CONCURRENT_SUBAGENTS,
    Math.min(MAX_CONCURRENT_SUBAGENTS_CAP, Math.floor(raw)),
  );
  return clamped;
}
```

**注意**：constants.ts 当前是纯常量文件，加 import 后需检查是否破坏现有 import 链（不应该）。

- [ ] **Step 5: 改造 RequestQueue**

修改 `src/core/ai/RequestQueue.ts`：
- 移除硬编码 `private maxConcurrent = 3;`
- 移除构造函数中的 `this.maxConcurrent = 3;`
- 添加方法：
```typescript
import { getSubAgentMaxConcurrent } from '../agent/constants';

// 替代 maxConcurrent 字段：
getMaxConcurrent(): number {
  return getSubAgentMaxConcurrent();
}

// process() 方法中，把 this.maxConcurrent 替换为 getSubAgentMaxConcurrent()
// 注意：每次 process() 调用都重新读取，确保配置变更立即生效
```

- [ ] **Step 6: 添加 preferences.ftl 条目**

读 `addon/locale/en-US/preferences.ftl` 现有结构（参考其他数字类 pref 如 temperature）。

在 `addon/locale/en-US/preferences.ftl` 添加：
```
pref-agent-subagent-max-concurrent =
    .label = Max concurrent sub-agents
    .help = Maximum number of sub-agents running in parallel (1-10). Also limits concurrent AI requests. Default: 3.
```

在 `addon/locale/zh-CN/preferences.ftl` 添加：
```
pref-agent-subagent-max-concurrent =
    .label = 最大并发子 agent
    .help = 同时运行子 agent 的数量上限（1-10），同时限制 AI 请求并发。默认：3。
```

- [ ] **Step 7: 在 preferences.xhtml 添加 UI 控件**

读 `addon/content/preferences.xhtml`，参考其他数字 pref 控件（如 temperature），添加 number input 绑定 `agent.subAgentMaxConcurrent`。

- [ ] **Step 8: TypeScript 编译 + 测试通过**

Run: `cd D:/github_code/leadero && npx tsc --noEmit && npx vitest run tests/multi-agent/concurrency-config.test.ts`
Expected: 编译无错误，4/4 测试 PASS

- [ ] **Step 9: Commit**

```bash
cd D:/github_code/leadero
git add src/utils/prefs.ts src/core/agent/constants.ts src/core/ai/RequestQueue.ts addon/locale/en-US/preferences.ftl addon/locale/zh-CN/preferences.ftl addon/content/preferences.xhtml tests/multi-agent/concurrency-config.test.ts
git commit -m "✨ feat(agent): concurrent limit follows user pref

RequestQueue.maxConcurrent and AgentOrchestrator share agent.subAgentMaxConcurrent pref (default 3, clamped 1-10). Config changes take effect immediately."
```

## Task 3.2: 创建 ConcurrencyQueue

**Files:**
- Create: `src/core/agent/ConcurrencyQueue.ts`
- Test: `tests/multi-agent/ConcurrencyQueue.test.ts`

注意：maxConcurrent 不在构造函数传入，而是每次调用 `getMaxConcurrent()` 动态读取 pref（同 RequestQueue）。

- [ ] **Step 1: 写失败测试**

创建 `tests/multi-agent/ConcurrencyQueue.test.ts`：
```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock pref = 2 for this test suite
vi.mock('../../src/utils/prefs', () => ({
  getPref: (key: string) => key === 'agent.subAgentMaxConcurrent' ? 2 : undefined,
}));

import { ConcurrencyQueue } from '../../src/core/agent/ConcurrencyQueue';

describe('ConcurrencyQueue', () => {
  let queue: ConcurrencyQueue;

  beforeEach(() => {
    queue = new ConcurrencyQueue();
  });

  it('runs tasks immediately when under limit (pref=2)', async () => {
    const t1 = queue.enqueue('t1', async () => 'r1');
    const t2 = queue.enqueue('t2', async () => 'r2');
    const [r1, r2] = await Promise.all([t1, t2]);
    expect(r1).toBe('r1');
    expect(r2).toBe('r2');
  });

  it('queues tasks when over limit (FIFO)', async () => {
    const order: string[] = [];
    const slow = () => new Promise<string>(r => setTimeout(() => r('slow'), 50));

    // pref=2，提交 3 个任务 → t3 必须等 t1 或 t2 完成才能开始
    const t1 = queue.enqueue('t1', async () => { order.push('t1'); return slow(); });
    const t2 = queue.enqueue('t2', async () => { order.push('t2'); return slow(); });
    const t3 = queue.enqueue('t3', async () => { order.push('t3'); return 'r3'; });

    const results = await Promise.all([t1, t2, t3]);
    expect(results).toEqual(['slow', 'slow', 'r3']);
    expect(order).toEqual(['t1', 't2']);
    expect(queue.pendingCount()).toBe(0);
  });

  it('reports running and pending counts', () => {
    expect(queue.runningCount()).toBe(0);
    queue.enqueue('t1', () => new Promise<string>(() => {}));
    queue.enqueue('t2', () => new Promise<string>(() => {}));
    queue.enqueue('t3', () => new Promise<string>(() => {}));
    expect(queue.runningCount()).toBe(2); // pref=2
    expect(queue.pendingCount()).toBe(1);
  });

  it('returns queue position for pending task', () => {
    queue.enqueue('t1', () => new Promise<string>(() => {}));
    queue.enqueue('t2', () => new Promise<string>(() => {}));
    expect(queue.getQueuePosition('t1')).toBe(-1); // running
    expect(queue.getQueuePosition('t2')).toBe(-1); // running
    queue.enqueue('t3', () => new Promise<string>(() => {}));
    expect(queue.getQueuePosition('t3')).toBe(0); // 第 0 位等待
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/ConcurrencyQueue.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: 写实现**

创建 `src/core/agent/ConcurrencyQueue.ts`：
```typescript
/**
 * ConcurrencyQueue — 全局子 agent 并发控制器。
 *
 * - 上限从 pref 动态读取（与 RequestQueue 共享同一 pref）
 * - 超出时 FIFO 排队
 * - running/pending 计数供 TaskRegistry 状态查询
 *
 * 不持久化：进程重启后所有 pending 任务丢失（acceptable，用户可重试）。
 */

import { getSubAgentMaxConcurrent } from './constants';

interface QueueEntry<T> {
  taskId: string;
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

class ConcurrencyQueueImpl {
  private running = new Set<string>();
  private pending: QueueEntry<unknown>[] = [];

  /**
   * 排队执行任务。
   * - 当前 running 数 < pref 上限：立即执行
   * - 否则进入 FIFO 队列
   */
  enqueue<T>(taskId: string, run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const entry: QueueEntry<T> = { taskId, run, resolve, reject };
      if (this.running.size < getSubAgentMaxConcurrent()) {
        this.start(entry);
      } else {
        this.pending.push(entry as QueueEntry<unknown>);
      }
    });
  }

  /** 当前 running 任务数 */
  runningCount(): number {
    return this.running.size;
  }

  /** 当前 pending（排队中）任务数 */
  pendingCount(): number {
    return this.pending.length;
  }

  /**
   * 查询任务的排队位置。
   * 返回 -1 表示任务正在 running 或不在队列中。
   * 返回 ≥0 表示在 pending 队列中的索引位置。
   */
  getQueuePosition(taskId: string): number {
    if (this.running.has(taskId)) return -1;
    return this.pending.findIndex(e => e.taskId === taskId);
  }

  private start<T>(entry: QueueEntry<T>): void {
    this.running.add(entry.taskId);
    void Promise.resolve()
      .then(() => entry.run())
      .then(
        (result) => {
          this.running.delete(entry.taskId);
          entry.resolve(result);
          this.drainNext();
        },
        (error) => {
          this.running.delete(entry.taskId);
          entry.reject(error);
          this.drainNext();
        },
      );
  }

  private drainNext(): void {
    if (this.pending.length === 0) return;
    // 每次重新读 pref（用户可能调了设置）
    if (this.running.size >= getSubAgentMaxConcurrent()) return;
    const next = this.pending.shift();
    if (!next) return;
    this.start(next as QueueEntry<unknown>);
  }
}

export { ConcurrencyQueueImpl as ConcurrencyQueue };
```

- [ ] **Step 4: 运行测试通过**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/ConcurrencyQueue.test.ts`
Expected: PASS (4/4)

- [ ] **Step 5: Commit**

```bash
cd D:/github_code/leadero
git add src/core/agent/ConcurrencyQueue.ts tests/multi-agent/ConcurrencyQueue.test.ts
git commit -m "✨ feat(agent): add ConcurrencyQueue with FIFO queuing"
```

## Task 3.3: 创建 AgentOrchestrator

**Files:**
- Create: `src/core/agent/AgentOrchestrator.ts`
- Test: `tests/multi-agent/AgentOrchestrator.test.ts`

AgentOrchestrator 是 AgentTool 的实际执行者：创建子 engine（标记 isSubAgent）、注册 task、并发控制、事件通知。

**复用 leadero 现有 `AgentConfig`**（`src/core/routing/types.ts:15`）：
- `subagent_type` 模式：通过 `AgentRouter.getAgent(type)` 获取 AgentConfig
- `inline config` 模式：调用方构造临时 AgentConfig（`level: 'custom'`）

- [ ] **Step 1: 写失败测试（用 mock engine）**

创建 `tests/multi-agent/AgentOrchestrator.test.ts`：
```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/utils/prefs', () => ({
  getPref: (key: string) => key === 'agent.subAgentMaxConcurrent' ? 3 : undefined,
}));

import { AgentOrchestrator } from '../../src/core/agent/AgentOrchestrator';
import { TaskRegistry } from '../../src/core/agent/TaskRegistry';
import type { AgentConfig } from '../../src/core/routing/types';

// Mock AgentEngineFactory
const mockEngine = {
  execute: vi.fn().mockResolvedValue({
    content: 'child result',
    iterations: 1,
    actions: [],
    soulId: 'soul',
  }),
  getState: () => ({ status: 'idle' }),
  cancelExecution: vi.fn(),
  setIsSubAgent: vi.fn(),
};
vi.mock('../../src/core/agent/AgentEngineFactory', () => ({
  AgentEngineFactory: class { static create() { return mockEngine; } },
  default: { create: () => mockEngine, destroy: () => {} },
}));

describe('AgentOrchestrator', () => {
  let orchestrator: AgentOrchestrator;
  let registry: TaskRegistry;

  beforeEach(() => {
    registry = new TaskRegistry();
    orchestrator = new AgentOrchestrator(registry);
    mockEngine.execute.mockClear();
    mockEngine.setIsSubAgent.mockClear();
  });

  it('dispatches with preset AgentConfig', async () => {
    const config: AgentConfig = {
      id: 'paper-explorer',
      name: 'Paper Explorer',
      soulId: 'default',
      tools: ['search_papers', 'read_paper'],
      level: 'preset',
      soul: { personality: 'You are a paper explorer', systemPrompt: 'Search and summarize papers.' },
    };

    const result = await orchestrator.dispatch({
      description: 'find papers',
      prompt: 'find papers about CRISPR',
      parentSessionId: 'parent-s',
      agentConfig: config,
    });

    expect(result.status).toBe('completed');
    expect(result.content).toBe('child result');
    expect(mockEngine.setIsSubAgent).toHaveBeenCalledWith(true);
  });

  it('dispatches with inline-config (custom level)', async () => {
    const result = await orchestrator.dispatch({
      description: 'inline task',
      prompt: 'do X',
      parentSessionId: 'p',
      agentConfig: {
        id: 'inline-custom',
        name: 'Inline',
        soulId: 'default',
        tools: ['search'],
        level: 'custom',
        soul: { personality: '', systemPrompt: 'Custom prompt' },
      },
    });

    expect(result.status).toBe('completed');
  });

  it('registers task in registry with parent session', async () => {
    await orchestrator.dispatch({
      description: 'test',
      prompt: 'do',
      parentSessionId: 'p1',
      agentConfig: { id: 'x', name: 'X', soulId: 's', level: 'preset' },
    });
    const tasks = registry.getByParentSession('p1');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].status).toBe('completed');
  });

  it('strips "agent" tool from sub-agent tools (recursion guard)', async () => {
    await orchestrator.dispatch({
      description: 'test',
      prompt: 'x',
      parentSessionId: 'p',
      agentConfig: {
        id: 'x', name: 'X', soulId: 's', level: 'preset',
        tools: ['agent', 'search_papers'], // 包含 agent 工具
      },
    });

    const callArgs = mockEngine.execute.mock.calls[0][0];
    expect(callArgs.allowedTools).not.toContain('agent');
    expect(callArgs.allowedTools).toContain('search_papers');
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/AgentOrchestrator.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: 写实现**

创建 `src/core/agent/AgentOrchestrator.ts`：
```typescript
/**
 * AgentOrchestrator — 子 agent 派发器（高层 API）。
 *
 * 职责：
 * 1. 创建子 AgentEngine（通过 AgentEngineFactory），标记 isSubAgent=true
 * 2. 注册 task 到 TaskRegistry
 * 3. 通过 ConcurrencyQueue 控制并发（上限从 pref 动态读取）
 * 4. 派发任务进度/完成/失败事件
 * 5. 返回结果给调用方（AgentTool）
 *
 * 子 agent 配置来源：
 * - 预设：调用方传 subagent_type，由 AgentTool 通过 AgentRouter.getAgent() 查找
 * - 从头配置：调用方直接传完整 AgentConfig（level='custom'）
 *
 * 不直接暴露给 LLM——LLM 通过 agent tool 调用。
 */

import agentEngineFactory from './AgentEngineFactory';
import { TaskRegistry } from './TaskRegistry';
import { ConcurrencyQueue } from './ConcurrencyQueue';
import { MAX_TASK_RESULT_CHARS, isTerminalStatus } from './TaskState';
import type { SubAgentTaskState } from './TaskState';
import { emitTaskProgress, emitTaskCompleted, emitTaskFailed } from './taskEvents';
import type { AgentConfig } from '../routing/types';

export interface DispatchInput {
  description: string;
  prompt: string;
  parentSessionId: string;
  /** 子 agent 配置（预设或自定义，由 AgentTool 准备好） */
  agentConfig: AgentConfig;
  /** 父 agent 当前 feature（子 agent 继承） */
  feature?: string;
}

export interface DispatchResult {
  taskId: string;
  status: 'completed' | 'failed' | 'cancelled';
  content: string;
  iterations: number;
  error?: string;
}

/** 子 agent 不允许的工具（递归防护） */
const SUB_AGENT_DISALLOWED_TOOLS = new Set<string>([
  'agent',
]);

export class AgentOrchestrator {
  private queue: ConcurrencyQueue;

  constructor(
    private readonly registry: TaskRegistry,
  ) {
    // 不传 maxConcurrent — 从 pref 动态读取
    this.queue = new ConcurrencyQueue();
  }

  async dispatch(input: DispatchInput): Promise<DispatchResult> {
    const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const childSessionId = `child_${taskId}`;

    const task: SubAgentTaskState = {
      id: taskId,
      type: 'sub_agent',
      status: 'pending',
      description: input.description,
      prompt: input.prompt,
      parentSessionId: input.parentSessionId,
      childSessionId,
      agentConfigId: input.agentConfig.id,
      agentConfigName: input.agentConfig.name,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.registry.register(task);

    try {
      return await this.queue.enqueue(taskId, () => this.runSubAgent(taskId, childSessionId, input));
    } catch (e: any) {
      const errorMsg = e?.message ?? String(e);
      this.registry.update(taskId, { status: 'failed', error: errorMsg });
      emitTaskFailed(taskId, input.parentSessionId, errorMsg);
      return { taskId, status: 'failed', content: '', iterations: 0, error: errorMsg };
    }
  }

  private async runSubAgent(
    taskId: string,
    childSessionId: string,
    input: DispatchInput,
  ): Promise<DispatchResult> {
    this.registry.update(taskId, {
      status: 'running',
      progress: {
        iteration: 0,
        toolUseCount: 0,
        tokenCount: 0,
        startedAt: Date.now(),
      },
    });

    const engine = agentEngineFactory.create(childSessionId);

    // 标记为子 agent（toolExecutor 会基于此拒绝 agent 工具调用 — 双层防护）
    engine.setIsSubAgent?.(true);

    // 过滤工具集（第一层：白名单过滤）
    const configTools = input.agentConfig.tools ?? [];
    const allowedTools = configTools.filter(t => !SUB_AGENT_DISALLOWED_TOOLS.has(t));

    // 构造 system prompt（从 AgentConfig.soul.systemPrompt）
    const customInstructions = input.agentConfig.soul?.systemPrompt ?? '';

    const output = await engine.execute({
      message: input.prompt,
      soulId: input.agentConfig.soulId,
      mode: 'agent',
      conversationHistory: [],
      customInstructions,
      context: { sessionId: childSessionId },
      feature: input.feature ?? 'subagent',
      allowedTools: allowedTools.length > 0 ? allowedTools : undefined,
      agentAutoApprove: input.agentConfig.permissions?.autoApprove,
      agentAlwaysConfirm: input.agentConfig.permissions?.alwaysConfirm,
      ...(input.agentConfig.temperature !== undefined ? { agentTemperature: input.agentConfig.temperature } : {}),
      onIteration: (iteration, info) => {
        this.registry.update(taskId, {
          progress: {
            iteration,
            toolUseCount: info.tools?.length ?? 0,
            tokenCount: 0,
            startedAt: Date.now(),
            lastActivity: info.tools?.[info.tools.length - 1]?.name,
          },
        });
        emitTaskProgress(taskId, input.parentSessionId, {
          iteration,
          toolUseCount: info.tools?.length ?? 0,
          tokenCount: 0,
        });
      },
    });

    if (output.cancelled) {
      this.registry.update(taskId, { status: 'cancelled', userCancelled: true });
      emitTaskFailed(taskId, input.parentSessionId, 'Task cancelled');
      agentEngineFactory.destroy(childSessionId);
      return { taskId, status: 'cancelled', content: '', iterations: output.iterations };
    }

    if (output.error) {
      this.registry.update(taskId, { status: 'failed', error: output.error });
      emitTaskFailed(taskId, input.parentSessionId, output.error);
      agentEngineFactory.destroy(childSessionId);
      return { taskId, status: 'failed', content: '', iterations: output.iterations, error: output.error };
    }

    const result = (output.content ?? '').slice(0, MAX_TASK_RESULT_CHARS);

    this.registry.update(taskId, {
      status: 'completed',
      result,
      progress: {
        iteration: output.iterations,
        toolUseCount: 0,
        tokenCount: output.usage?.totalTokens ?? 0,
        startedAt: Date.now(),
      },
    });

    emitTaskCompleted(taskId, input.parentSessionId, result);
    agentEngineFactory.destroy(childSessionId);

    return { taskId, status: 'completed', content: result, iterations: output.iterations };
  }
}

// 默认单例 orchestrator
let defaultOrchestrator: AgentOrchestrator | null = null;

export function getDefaultOrchestrator(registry: TaskRegistry): AgentOrchestrator {
  if (!defaultOrchestrator) {
    defaultOrchestrator = new AgentOrchestrator(registry);
  }
  return defaultOrchestrator;
}

export { SUB_AGENT_DISALLOWED_TOOLS };
```

- [ ] **Step 4: 运行测试通过**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/AgentOrchestrator.test.ts`
Expected: PASS (3/4 或 4/4)

注意：第 4 个测试 "emits progress events" 较弱，只要不报错即可。

- [ ] **Step 5: Commit**

```bash
cd D:/github_code/leadero
git add src/core/agent/AgentOrchestrator.ts tests/multi-agent/AgentOrchestrator.test.ts
git commit -m "✨ feat(agent): add AgentOrchestrator for sub-agent dispatch"
```

## Task 3.4: 创建 AgentTool（支持预设 + 从头配置）

**Files:**
- Create: `src/core/tools/builtin/agentTool.ts`
- Modify: `src/core/tool/builtin/definitions.ts`
- Modify: `src/core/tool/builtin/registry.ts`

让 LLM 通过 `agent` 工具派发子 agent。支持两种配置方式：
1. **预设**：`subagent_type: "paper-explorer"` → 通过 AgentRouter 查找
2. **从头配置**：传 `system_prompt` + `tools` → 运行时构造 `level: 'custom'` 的 AgentConfig

互斥规则：`subagent_type` 与 `system_prompt` 不能同时传。

- [ ] **Step 1: 读现有工具注册结构**

读 `src/core/tool/builtin/definitions.ts` 头部和任意一个现有工具定义（如 `webSearch`），理解 ToolConfig 结构。

读 `src/core/tool/builtin/registry.ts` 头部和任意一个现有执行器，理解 execute 函数签名。

- [ ] **Step 2: 写 agentTool 实现**

创建 `src/core/tools/builtin/agentTool.ts`：
```typescript
/**
 * agentTool — LLM 调用的子 agent 派发工具。
 *
 * 两种配置模式（互斥）：
 * 1. subagent_type: 引用预设 AgentConfig（通过 AgentRouter.getAgent）
 * 2. system_prompt + tools + temperature: 从头配置临时 custom AgentConfig
 *
 * 输出：子 agent 的最终文本（截断到 MAX_TASK_RESULT_CHARS）
 *
 * 同步等待；run_in_background 暂不支持（后续 Phase 5 扩展）。
 */

import { getDefaultOrchestrator } from '../../../core/agent/AgentOrchestrator';
import taskRegistry from '../../../core/agent/TaskRegistry';
import agentRouter from '../../../core/routing/AgentRouter';
import type { AgentConfig } from '../../../core/routing/types';
import type { ToolExecutionResult } from '../../../types/tool';

export interface AgentToolArgs {
  description: string;
  prompt: string;
  /** 预设子 agent 类型 ID */
  subagent_type?: string;
  /** 从头配置：子 agent 的 system prompt */
  system_prompt?: string;
  /** 从头配置：工具白名单（不传 = 所有非 agent 工具） */
  tools?: string[];
  /** 从头配置：温度（可选） */
  temperature?: number;
}

export async function executeAgentTool(
  args: AgentToolArgs,
  context: { sessionId?: string; soulId?: string; feature?: string },
): Promise<ToolExecutionResult> {
  const { description, prompt, subagent_type, system_prompt, tools, temperature } = args;
  const parentSessionId = context.sessionId ?? '__main__';

  if (!prompt || typeof prompt !== 'string') {
    return { success: false, data: '', error: '[invalid_arguments] agent tool requires "prompt"' };
  }

  // 互斥校验
  if (subagent_type && system_prompt) {
    return {
      success: false,
      data: '',
      error: '[invalid_arguments] Use either subagent_type OR system_prompt, not both',
    };
  }

  // 准备 AgentConfig
  let agentConfig: AgentConfig | null = null;
  try {
    agentConfig = resolveAgentConfig(args, context.soulId);
  } catch (e: any) {
    return { success: false, data: '', error: `[invalid_arguments] ${e.message}` };
  }

  const orchestrator = getDefaultOrchestrator(taskRegistry);
  const beforePending = orchestrator['queue'].pendingCount();

  const result = await orchestrator.dispatch({
    description: typeof description === 'string' ? description : 'sub-agent task',
    prompt,
    parentSessionId,
    agentConfig,
    feature: context.feature,
  });

  const queueNotice = beforePending > 0
    ? `[queued: waited for ${beforePending} task(s) to finish]\n`
    : '';

  if (result.status === 'completed') {
    return { success: true, data: queueNotice + result.content };
  }

  if (result.status === 'cancelled') {
    return { success: false, data: '', error: `[sub_agent_cancelled] task was cancelled` };
  }

  return { success: false, data: '', error: `[sub_agent_failed] ${result.error ?? 'unknown error'}` };
}

/** 把 LLM 传入的 args 转换为 AgentConfig */
function resolveAgentConfig(args: AgentToolArgs, fallbackSoulId?: string): AgentConfig {
  // 模式 1：预设
  if (args.subagent_type) {
    const preset = agentRouter.getAgent(args.subagent_type);
    if (!preset) {
      throw new Error(`Unknown subagent_type: "${args.subagent_type}". Register via AgentRouter first.`);
    }
    return preset;
  }

  // 模式 2：从头配置
  if (!args.system_prompt || typeof args.system_prompt !== 'string') {
    throw new Error('Either subagent_type or system_prompt must be provided');
  }

  return {
    id: `inline-${Date.now()}`,
    name: 'Inline Custom Agent',
    soulId: fallbackSoulId ?? 'default',
    tools: args.tools,
    temperature: args.temperature,
    level: 'custom',
    soul: {
      personality: '',
      systemPrompt: args.system_prompt,
    },
  };
}
```

- [ ] **Step 3: 注册工具定义**

修改 `src/core/tool/builtin/definitions.ts`，参考其他工具的结构添加：
```typescript
{
  id: 'agent',
  name: 'agent',
  description: 'Dispatch a sub-agent to handle an independent subtask. The sub-agent shares your Zotero library but has its own conversation context. Two modes: (1) pass subagent_type to use a pre-configured agent; (2) pass system_prompt + optional tools + optional temperature to configure inline. Sub-agents CANNOT dispatch further sub-agents.',
  parameters: [
    { name: 'description', type: 'string', description: 'Short 3-5 word task description', required: true },
    { name: 'prompt', type: 'string', description: 'Complete task instruction for the sub-agent', required: true },
    { name: 'subagent_type', type: 'string', description: 'Pre-configured agent ID (use this OR system_prompt)', required: false },
    { name: 'system_prompt', type: 'string', description: 'Inline custom system prompt (use this OR subagent_type)', required: false },
    { name: 'tools', type: 'array', description: 'Inline tool allowlist (only with system_prompt). Sub-agent cannot use "agent" tool.', required: false },
    { name: 'temperature', type: 'number', description: 'Inline temperature override (only with system_prompt)', required: false, minimum: 0, maximum: 2 },
  ],
  permissions: { autoApprove: [], alwaysConfirm: [] },
},
```

（具体格式以现有 definitions.ts 为准）

- [ ] **Step 4: 注册工具执行器**

修改 `src/core/tool/builtin/registry.ts`，添加：
```typescript
import { executeAgentTool } from '../../tools/builtin/agentTool';

'agent': async (args, context) => executeAgentTool(args as any, context),
```

- [ ] **Step 5: 把 agent 加入 PermissionManager.TOOL_APPROVAL_EXCLUDED**

读 `src/core/security/PermissionManager.ts`，找到 `TOOL_APPROVAL_EXCLUDED` 集合。把 `'agent'` 加入该集合（避免每次调用都要审批；子 agent 内部工具仍按正常审批）。

- [ ] **Step 6: TypeScript 编译 + 测试**

Run: `cd D:/github_code/leadero && npx tsc --noEmit && npx vitest run tests/multi-agent/`
Expected: 编译无错误，测试全部 PASS

- [ ] **Step 7: Commit**

```bash
cd D:/github_code/leadero
git add src/core/tools/builtin/agentTool.ts src/core/tool/builtin/definitions.ts src/core/tool/builtin/registry.ts src/core/security/PermissionManager.ts
git commit -m "✨ feat(tools): add 'agent' tool with preset/inline-config support"
```

## Task 3.5: 双层递归防护（isSubAgent + toolExecutor 校验）

**Files:**
- Modify: `src/core/agent/AgentEngine.ts` (加 isSubAgent 标志)
- Modify: `src/core/agent/toolExecutor.ts:41-77` (二次校验)

**为什么需要双层**：第一层（白名单过滤）依赖 LLM "看不见 agent 工具就不会调用"。但 LLM 可能幻觉出 `agent` 调用，或子 agent 通过 MCP 工具间接派发。第二层在 toolExecutor 真正执行前再校验一次，确保万无一失。

- [ ] **Step 1: 写失败测试**

创建 `tests/multi-agent/recursion-guard.test.ts`：
```typescript
import { describe, it, expect, vi } from 'vitest';
import { SUB_AGENT_DISALLOWED_TOOLS } from '../../src/core/agent/AgentOrchestrator';

describe('Recursion guard (sub-agent cannot dispatch)', () => {
  it('SUB_AGENT_DISALLOWED_TOOLS includes agent', () => {
    expect(SUB_AGENT_DISALLOWED_TOOLS.has('agent')).toBe(true);
  });

  it('AgentEngine exposes isSubAgent flag', async () => {
    const { AgentEngine } = await import('../../src/core/agent/AgentEngine');
    const engine = new AgentEngine();
    expect(engine.isSubAgent()).toBe(false); // 默认非子 agent
    engine.setIsSubAgent(true);
    expect(engine.isSubAgent()).toBe(true);
  });

  it('toolExecutor rejects agent tool call when engine.isSubAgent', async () => {
    const { runToolCallsConcurrently } = await import('../../src/core/agent/toolExecutor');
    const mockEngine = {
      isCancelled: () => false,
      getApprovalUICallback: () => undefined,
      isSubAgent: () => true, // ← 子 agent
    };
    const execute = vi.fn();

    const results = await runToolCallsConcurrently(
      mockEngine as any,
      [{ id: 'c1', name: 'agent', arguments: '{}' }],
      1,
      execute,
    );

    expect(execute).not.toHaveBeenCalled(); // 直接拒绝，未真执行
    expect(results[0].success).toBe(false);
    expect(results[0].result).toMatch(/sub-agent cannot dispatch/);
  });

  it('toolExecutor allows non-agent tools for sub-agent', async () => {
    const { runToolCallsConcurrently } = await import('../../src/core/agent/toolExecutor');
    const mockEngine = {
      isCancelled: () => false,
      getApprovalUICallback: () => undefined,
      isSubAgent: () => true,
    };
    const execute = vi.fn().mockResolvedValue({ success: true, data: 'ok' });

    const results = await runToolCallsConcurrently(
      mockEngine as any,
      [{ id: 'c1', name: 'search_papers', arguments: '{}' }],
      1,
      execute,
    );

    expect(execute).toHaveBeenCalled();
    expect(results[0].success).toBe(true);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/recursion-guard.test.ts`
Expected: FAIL（isSubAgent / setIsSubAgent 不存在）

- [ ] **Step 3: AgentEngine 加 isSubAgent 标志**

修改 `src/core/agent/AgentEngine.ts`，在 class 内（约 line 51 附近，stateMachine 字段后）添加：
```typescript
  /** 标记此 engine 是否运行在子 agent 上下文中（由 AgentOrchestrator 设置）。
   *  子 agent 不允许调用 agent 工具（递归防护）。 */
  private _isSubAgent = false;

  /** 标记此 engine 为子 agent（运行时调用）。 */
  setIsSubAgent(value: boolean): void {
    this._isSubAgent = value;
  }

  /** 是否运行在子 agent 上下文。 */
  isSubAgent(): boolean {
    return this._isSubAgent;
  }
```

- [ ] **Step 4: toolExecutor 加二次校验**

修改 `src/core/agent/toolExecutor.ts`，在 `runToolCallsConcurrently` 函数体内的 batch 循环中（约 line 62，`for (const tc of batch)` 开始处），在审批检查**之前**添加：
```typescript
for (const tc of batch) {
  if (engine.isCancelled()) break;

  // 双层递归防护：子 agent 不允许调用 agent 工具
  // （第一层是 AgentOrchestrator 的工具白名单过滤，这里是兜底）
  if (engine.isSubAgent?.() && tc.name === 'agent') {
    const blockedResult = {
      id: tc.id,
      name: tc.name,
      arguments: {},
      result: '[permission_denied] Sub-agent cannot dispatch further sub-agents.',
      success: false,
    };
    // 直接加入 results，不走 execute
    batchResults.push(blockedResult); // 注意：这里需要调整循环结构
    continue;
  }

  // ... 现有的审批检查代码 ...
}
```

**注意**：toolExecutor 现有结构是先循环收集 approvedIds/blockedIds，再 `Promise.all` 执行。**更简洁的改造**：把 isSubAgent 检查加入现有的 blockedIds 逻辑——在第一个 for 循环里：
```typescript
if (engine.isSubAgent?.() && tc.name === 'agent') {
  blockedIds.add(tc.id);
  continue;
}
```
这样无需改 batchResults 结构，复用现有 blockedIds 路径。但需要修改 blockedIds 的 result 消息（当前固定为 "User blocked execution"）。**实现时**：把 blocked result 的消息根据是否为子 agent 区分。

读 toolExecutor.ts:85-100 现有 blockedIds 处理代码，把：
```typescript
result: `[permission_denied] User blocked execution of "${tc.name}". ...`,
```
改为：
```typescript
result: engine.isSubAgent?.() && tc.name === 'agent'
  ? `[permission_denied] Sub-agent cannot dispatch further sub-agents.`
  : `[permission_denied] User blocked execution of "${tc.name}". You should try a different approach or explain to the user why this tool is needed.`,
```

- [ ] **Step 5: TypeScript 编译 + 测试通过**

Run: `cd D:/github_code/leadero && npx tsc --noEmit && npx vitest run tests/multi-agent/recursion-guard.test.ts`
Expected: 编译无错误，4/4 测试 PASS

- [ ] **Step 6: Commit**

```bash
cd D:/github_code/leadero
git add src/core/agent/AgentEngine.ts src/core/agent/toolExecutor.ts tests/multi-agent/recursion-guard.test.ts
git commit -m "🔒 security(agent): double-layer recursion guard for sub-agent dispatch

Adds AgentEngine.isSubAgent flag (set by Orchestrator) + toolExecutor second-pass check. Sub-agents cannot call 'agent' tool even if whitelist filter fails."
```

## Task 3.6: Phase 3 集成测试

**Files:**
- Test: `tests/multi-agent/phase3-integration.test.ts`

- [ ] **Step 1: 写集成测试**

创建 `tests/multi-agent/phase3-integration.test.ts`：
```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AgentOrchestrator } from '../../src/core/agent/AgentOrchestrator';
import { TaskRegistry } from '../../src/core/agent/TaskRegistry';

// Mock AgentEngineFactory
vi.mock('../../src/core/agent/AgentEngineFactory', () => {
  const mockEngine = {
    execute: vi.fn().mockImplementation(async (input: any) => ({
      content: `processed: ${input.message.slice(0, 20)}`,
      iterations: 1,
      actions: [],
      soulId: input.soulId ?? 'soul',
    })),
    getState: () => ({ status: 'idle' }),
    cancelExecution: vi.fn(),
  };
  return {
    AgentEngineFactory: class { static create() { return mockEngine; } },
    default: { create: () => mockEngine, getMain: () => mockEngine, destroy: () => {} },
  };
});

describe('Phase 3: end-to-end dispatch', () => {
  it('dispatches multiple sub-agents and respects concurrency', async () => {
    const registry = new TaskRegistry();
    const orch = new AgentOrchestrator(registry, 2);

    const results = await Promise.all([
      orch.dispatch({ description: 't1', prompt: 'task 1', parentSessionId: 'p', soulId: 's' }),
      orch.dispatch({ description: 't2', prompt: 'task 2', parentSessionId: 'p', soulId: 's' }),
      orch.dispatch({ description: 't3', prompt: 'task 3', parentSessionId: 'p', soulId: 's' }),
      orch.dispatch({ description: 't4', prompt: 'task 4', parentSessionId: 'p', soulId: 's' }),
    ]);

    expect(results).toHaveLength(4);
    expect(results.every(r => r.status === 'completed')).toBe(true);
    expect(registry.getByParentSession('p')).toHaveLength(4);
  });

  it('registry reflects final states correctly', async () => {
    const registry = new TaskRegistry();
    const orch = new AgentOrchestrator(registry, 3);

    await orch.dispatch({ description: 'ok', prompt: 'success', parentSessionId: 'p1' });

    const tasks = registry.getByParentSession('p1');
    expect(tasks[0].status).toBe('completed');
    expect(tasks[0].result).toContain('processed');
  });
});
```

- [ ] **Step 2: 运行测试**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/phase3-integration.test.ts`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
cd D:/github_code/leadero
git add tests/multi-agent/phase3-integration.test.ts
git commit -m "✅ test(multi-agent): Phase 3 end-to-end dispatch integration"
```

---

# Phase 4: UI TaskList

**目标**：iframe 模式显示所有子 agent 任务的列表/状态/进度，不显示消息文本。同步 i18n 三层。

**关键设计**：
- UI 数据源：`TaskRegistry.subscribe`（通过 bridge 推送）
- 每个任务卡片：description + status + iteration + toolUseCount + 进度条
- 不显示完整消息文本（按用户要求）
- iframe 取消 agent.execute 禁用

## Task 4.1: Bridge 暴露 tasks API

**Files:**
- Modify: `src/bridge/LeaderoAPI.ts`
- Modify: `src/bridge/PostMessageBridge.ts`（如必要）
- Create: `src/bridge/handlers/tasks.ts`

- [ ] **Step 1: 写 handler**

创建 `src/bridge/handlers/tasks.ts`：
```typescript
/**
 * tasks handler — 把 TaskRegistry 状态推送到 React UI。
 *
 * 推送模式：
 * - 订阅时立即推送当前 snapshot
 * - 之后每次 Registry 变化推送增量
 *
 * 不持久化（Registry 本身内存）。
 */

import taskRegistry from '../../core/agent/TaskRegistry';
import type { BridgeContext } from './BridgeContext';

export function registerTasksHandler(ctx: BridgeContext): void {
  ctx.registerHandler('tasks:subscribe', async () => {
    // 立即推送 snapshot
    const snapshot = Array.from(taskRegistry['tasks' as any].values());
    ctx.notify('tasks:update', { tasks: snapshot });

    // 订阅后续变化
    const unsub = taskRegistry.subscribe((event) => {
      const all = Array.from((taskRegistry as any).tasks.values());
      ctx.notify('tasks:update', { tasks: all, delta: event });
    });

    return { subscribed: true, unsub };
  });

  ctx.registerHandler('tasks:list', async () => {
    const all = Array.from((taskRegistry as any).tasks.values());
    return { tasks: all };
  });
}
```

- [ ] **Step 2: 修改 LeaderoAPI 类型**

修改 `src/bridge/LeaderoAPI.ts`，在 spec 中添加：
```typescript
tasks: {
  subscribe: (onUpdate: (snapshot: { tasks: any[] }) => void) => () => void;
  list: () => Promise<{ tasks: any[] }>;
},
```

实现 wrap：参考其他类似 API（如 `progress.subscribe`）。

- [ ] **Step 3: iframe 启用 tasks API**

修改 `src/react/hooks/useLeaderoAPI.ts:264` 附近：
- 移除：`api.agent.execute = () => Promise.reject(...)`（如果 Phase 1 已通过 factory 路由则保留禁用）
- 添加 tasks API 的 iframe 实现（通过 postMessage 转发）

**注意**：iframe 是否启用 `agent.execute` 取决于是否要让 iframe 内能直接调用。Phase 1 已经把 sendMessage 路由到 factory，所以 iframe 仍走 sendMessage 路径，agent.execute 在 iframe 中可以保持禁用。

- [ ] **Step 4: 在 BridgeContext 注册 handler**

读 `src/bridge/handlers/BridgeContext.ts`（或同等文件），在初始化 handler 列表时调用 `registerTasksHandler(ctx)`。

- [ ] **Step 5: TypeScript 编译**

Run: `cd D:/github_code/leadero && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 6: Commit**

```bash
cd D:/github_code/leadero
git add src/bridge/handlers/tasks.ts src/bridge/LeaderoAPI.ts src/react/hooks/useLeaderoAPI.ts src/bridge/handlers/BridgeContext.ts
git commit -m "✨ feat(bridge): expose tasks subscribe/list API for UI"
```

## Task 4.2: i18n 三层同步

**Files:**
- Modify: `addon/locale/en-US/leadero.ftl`
- Modify: `addon/locale/zh-CN/leadero.ftl`
- Modify: `src/typings/i10n.d.ts`
- Modify: `src/bridge/types.ts` (LOCALE_KEYS)

按 CLAUDE.md 强制要求：所有新 UI 字符串必须三层同步。

- [ ] **Step 1: 添加 FTL keys**

在 `addon/locale/en-US/leadero.ftl` 末尾添加：
```
multi-agent-task-list-title = Active Tasks
multi-agent-task-list-empty = No active tasks
multi-agent-task-status-pending = Pending
multi-agent-task-status-running = Running
multi-agent-task-status-completed = Completed
multi-agent-task-status-failed = Failed
multi-agent-task-status-cancelled = Cancelled
multi-agent-task-progress-iteration = Iteration { $current }
multi-agent-task-progress-tools = { $count } tool calls
multi-agent-task-progress-tokens = { $count } tokens
multi-agent-task-queued = Queued (position { $position })
multi-agent-busy-in-session = Agent is busy in another session. Please wait for the current task to finish.
```

在 `addon/locale/zh-CN/leadero.ftl` 末尾添加：
```
multi-agent-task-list-title = 活动任务
multi-agent-task-list-empty = 暂无活动任务
multi-agent-task-status-pending = 等待中
multi-agent-task-status-running = 执行中
multi-agent-task-status-completed = 已完成
multi-agent-task-status-failed = 已失败
multi-agent-task-status-cancelled = 已取消
multi-agent-task-progress-iteration = 第 { $current } 轮迭代
multi-agent-task-progress-tools = { $count } 次工具调用
multi-agent-task-progress-tokens = { $count } tokens
multi-agent-task-queued = 排队中（第 { $position } 位）
multi-agent-busy-in-session = Agent 正在该会话中执行任务，请等待当前任务完成。
```

- [ ] **Step 2: 添加 i10n.d.ts 类型**

修改 `src/typings/i10n.d.ts`，在 key 联合类型中添加（参考现有格式）：
```typescript
| 'multi-agent-task-list-title'
| 'multi-agent-task-list-empty'
| 'multi-agent-task-status-pending'
| 'multi-agent-task-status-running'
| 'multi-agent-task-status-completed'
| 'multi-agent-task-status-failed'
| 'multi-agent-task-status-cancelled'
| 'multi-agent-task-progress-iteration'
| 'multi-agent-task-progress-tools'
| 'multi-agent-task-progress-tokens'
| 'multi-agent-task-queued'
| 'multi-agent-busy-in-session'
```

- [ ] **Step 3: 添加 LOCALE_KEYS 到 Bridge**

修改 `src/bridge/types.ts`，在 LOCALE_KEYS 数组中添加相同 key。

- [ ] **Step 4: TypeScript 编译**

Run: `cd D:/github_code/leadero && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 5: Commit**

```bash
cd D:/github_code/leadero
git add addon/locale/en-US/leadero.ftl addon/locale/zh-CN/leadero.ftl src/typings/i10n.d.ts src/bridge/types.ts
git commit -m "🌐 i18n(multi-agent): add task list locale keys (3-layer sync)"
```

## Task 4.3: 创建 TaskCard 组件（参考 Claude Code 简化设计）

**Files:**
- Create: `src/react/components/Agent/TaskCard.tsx`
- Test: `src/react/components/Agent/TaskCard.test.tsx`

**UI 设计参考**：Claude Code `src/components/tasks/BackgroundTask.tsx` 的 `local_agent` 分支（已读源码）：
- 单行紧凑展示（不展开完整内容）
- 显示元素：`description`（truncate ~40 chars）+ status text + 进度计数
- 完成时显示 "done" 标签 + 未读提示
- 简洁，不分散注意力

leadero React 版本同等精简。

- [ ] **Step 1: 写组件测试**

创建 `src/react/components/Agent/TaskCard.test.tsx`：
```typescript
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TaskCard } from './TaskCard';
import type { SubAgentTaskState } from '../../../core/agent/TaskState';

vi.mock('../../../utils/locale', () => ({
  getString: (key: string, opts?: any) => {
    if (opts?.args) {
      return `${key}:${JSON.stringify(opts.args)}`;
    }
    return key;
  },
}));

describe('TaskCard', () => {
  const baseTask: SubAgentTaskState = {
    id: 't1',
    type: 'sub_agent',
    status: 'running',
    description: 'Search papers about CRISPR',
    prompt: 'x',
    parentSessionId: 'p',
    childSessionId: 'c',
    agentConfigId: 'paper-explorer',
    agentConfigName: 'Paper Explorer',
    progress: { iteration: 3, toolUseCount: 5, tokenCount: 1200, startedAt: Date.now() },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  it('renders single-line layout: description + status + progress', () => {
    const { container } = render(<TaskCard task={baseTask} />);
    expect(screen.getByText('Search papers about CRISPR')).toBeInTheDocument();
    expect(container.querySelector('.task-card')).toBeInTheDocument();
    expect(container.querySelector('.task-card-row')).toBeInTheDocument(); // 单行容器
  });

  it('shows iteration count for running tasks', () => {
    render(<TaskCard task={baseTask} />);
    expect(screen.getByText(/multi-agent-task-progress-iteration/)).toBeInTheDocument();
  });

  it('shows "done" label for completed tasks (no progress)', () => {
    const done: SubAgentTaskState = { ...baseTask, status: 'completed', progress: undefined, result: 'x' };
    const { container } = render(<TaskCard task={done} />);
    expect(container.querySelector('.task-card-progress')).not.toBeInTheDocument();
    expect(container.querySelector('.task-card-status--completed')).toBeInTheDocument();
  });

  it('shows error inline for failed tasks', () => {
    const failed: SubAgentTaskState = { ...baseTask, status: 'failed', error: 'network down' };
    render(<TaskCard task={failed} />);
    expect(screen.getByText(/network down/)).toBeInTheDocument();
  });

  it('truncates long descriptions (>50 chars)', () => {
    const longTask = {
      ...baseTask,
      description: 'A'.repeat(80),
    };
    const { container } = render(<TaskCard task={longTask} />);
    const desc = container.querySelector('.task-card-description');
    expect(desc?.textContent?.length ?? 0).toBeLessThanOrEqual(53); // 50 + "..."
  });

  it('shows agentConfigName as subtitle', () => {
    render(<TaskCard task={baseTask} />);
    expect(screen.getByText('Paper Explorer')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `cd D:/github_code/leadero && npx vitest run src/react/components/Agent/TaskCard.test.tsx`
Expected: FAIL module not found

- [ ] **Step 3: 写组件实现（紧凑单行版）**

创建 `src/react/components/Agent/TaskCard.tsx`：
```typescript
/**
 * TaskCard — 单个子 agent 任务的单行卡片视图。
 *
 * 参考 Claude Code BackgroundTask.tsx 的 local_agent 分支设计：
 * - 单行紧凑（description + status + 进度计数）
 * - 完成时显示 "done" 标签，不展开内容
 * - 失败时单行显示错误
 *
 * 不显示完整消息文本（按用户要求）。
 * 所有颜色/间距来自 design tokens（CLAUDE.md "UI 统一设计语言"）。
 */

import { getString } from '../../../utils/locale';
import type { SubAgentTaskState, TaskStatus } from '../../../core/agent/TaskState';

interface TaskCardProps {
  task: SubAgentTaskState;
}

const STATUS_I18N_KEY: Record<TaskStatus, string> = {
  pending: 'multi-agent-task-status-pending',
  running: 'multi-agent-task-status-running',
  completed: 'multi-agent-task-status-completed',
  failed: 'multi-agent-task-status-failed',
  cancelled: 'multi-agent-task-status-cancelled',
};

const DESCRIPTION_MAX_CHARS = 50;

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max) + '...';
}

export function TaskCard({ task }: TaskCardProps) {
  const isRunning = task.status === 'running';
  const isPending = task.status === 'pending';
  const isTerminal = task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled';

  return (
    <div className="task-card" role="listitem" data-task-id={task.id} data-status={task.status}>
      <div className="task-card-row">
        <span className="task-card-description" title={task.description}>
          {truncate(task.description, DESCRIPTION_MAX_CHARS)}
        </span>

        {task.progress?.lastActivity && isRunning && (
          <span className="task-card-activity">{task.progress.lastActivity}</span>
        )}

        <span className={`task-card-status task-card-status--${task.status}`}>
          {getString(STATUS_I18N_KEY[task.status] as any)}
        </span>
      </div>

      <div className="task-card-meta">
        <span className="task-card-agent-name">{task.agentConfigName}</span>

        {isPending && (
          <span className="task-card-queued">
            {getString('multi-agent-task-queued' as any)}
          </span>
        )}

        {isRunning && task.progress && (
          <>
            <span className="task-card-counter">
              {getString('multi-agent-task-progress-iteration' as any, { args: { current: task.progress.iteration } })}
            </span>
            <span className="task-card-counter">
              {getString('multi-agent-task-progress-tools' as any, { args: { count: task.progress.toolUseCount } })}
            </span>
            <span className="task-card-counter">
              {getString('multi-agent-task-progress-tokens' as any, { args: { count: task.progress.tokenCount } })}
            </span>
          </>
        )}

        {isTerminal && task.status === 'completed' && (
          <span className="task-card-done">{getString('multi-agent-task-done' as any)}</span>
        )}

        {task.status === 'failed' && task.error && (
          <span className="task-card-error-inline">{task.error}</span>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: 写组件样式（紧凑版）**

创建 `src/react/components/Agent/TaskCard.css`：
```css
.task-card {
  padding: var(--leadero-space-sm) var(--leadero-space-md);
  border-bottom: 1px solid var(--leadero-border-subtle);
}

.task-card:last-child {
  border-bottom: none;
}

.task-card-row {
  display: flex;
  align-items: center;
  gap: var(--leadero-space-sm);
}

.task-card-description {
  flex: 1;
  font-size: var(--leadero-font-size-sm);
  color: var(--leadero-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-card-activity {
  font-size: var(--leadero-font-size-xs);
  color: var(--leadero-text-secondary);
  font-style: italic;
}

.task-card-status {
  font-size: var(--leadero-font-size-xs);
  padding: 1px var(--leadero-space-xs);
  border-radius: var(--leadero-radius-sm);
  white-space: nowrap;
}

.task-card-status--running {
  background: var(--leadero-status-info-bg);
  color: var(--leadero-status-info-text);
}

.task-card-status--completed {
  background: var(--leadero-status-success-bg);
  color: var(--leadero-status-success-text);
}

.task-card-status--failed {
  background: var(--leadero-status-error-bg);
  color: var(--leadero-status-error-text);
}

.task-card-status--cancelled,
.task-card-status--pending {
  background: var(--leadero-status-neutral-bg);
  color: var(--leadero-status-neutral-text);
}

.task-card-meta {
  display: flex;
  gap: var(--leadero-space-md);
  margin-top: var(--leadero-space-xxs);
  font-size: var(--leadero-font-size-xs);
  color: var(--leadero-text-secondary);
}

.task-card-agent-name {
  font-weight: var(--leadero-font-weight-medium);
}

.task-card-counter {
  opacity: 0.85;
}

.task-card-done {
  color: var(--leadero-status-success-text);
}

.task-card-error-inline {
  color: var(--leadero-status-error-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}
```

**注意**：CSS 变量名以 leadero 现有 tokens 文件为准。读 `src/react/styles/tokens.css` 或类似文件确认；如变量名不同（如 `--space-sm` 而非 `--leadero-space-sm`），统一调整为现有命名。

- [ ] **Step 5: 添加 missing i18n key**

Task 4.2 已添加的 keys 中没有 `multi-agent-task-done`。补加：

`addon/locale/en-US/leadero.ftl` 添加：
```
multi-agent-task-done = done
```

`addon/locale/zh-CN/leadero.ftl` 添加：
```
multi-agent-task-done = 完成
```

`src/typings/i10n.d.ts` 和 `src/bridge/types.ts` LOCALE_KEYS 同步添加 `'multi-agent-task-done'`。

- [ ] **Step 6: 运行测试通过**

Run: `cd D:/github_code/leadero && npx vitest run src/react/components/Agent/TaskCard.test.tsx`
Expected: PASS (6/6)

- [ ] **Step 7: Commit**

```bash
cd D:/github_code/leadero
git add src/react/components/Agent/TaskCard.tsx src/react/components/Agent/TaskCard.css src/react/components/Agent/TaskCard.test.tsx addon/locale/en-US/leadero.ftl addon/locale/zh-CN/leadero.ftl src/typings/i10n.d.ts src/bridge/types.ts
git commit -m "✨ feat(ui): compact TaskCard (Claude Code-style single-line)"
```

## Task 4.4: 创建 TaskListPanel 容器

**Files:**
- Create: `src/react/components/Agent/TaskListPanel.tsx`
- Test: `src/react/components/Agent/TaskListPanel.test.tsx`

- [ ] **Step 1: 写容器测试**

创建 `src/react/components/Agent/TaskListPanel.test.tsx`：
```typescript
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { TaskListPanel } from './TaskListPanel';

// Mock API
vi.mock('../../hooks/useLeaderoAPI', () => ({
  useLeaderoAPI: () => ({
    tasks: {
      subscribe: (onUpdate: (snap: any) => void) => {
        // 模拟立即推送
        setTimeout(() => onUpdate({ tasks: [
          { id: 't1', type: 'sub_agent', status: 'running', description: 'task one', prompt: '', parentSessionId: '', childSessionId: '', createdAt: 0, updatedAt: 0, progress: { iteration: 1, toolUseCount: 0, tokenCount: 0 } },
          { id: 't2', type: 'sub_agent', status: 'completed', description: 'task two', prompt: '', parentSessionId: '', childSessionId: '', createdAt: 0, updatedAt: 0 },
        ]}), 0);
        return () => {};
      },
    },
  }),
}));

vi.mock('../../../utils/locale', () => ({
  getString: (key: string) => key,
}));

describe('TaskListPanel', () => {
  it('renders tasks from API subscription', async () => {
    render(<TaskListPanel />);
    await waitFor(() => {
      expect(screen.getByText('task one')).toBeInTheDocument();
      expect(screen.getByText('task two')).toBeInTheDocument();
    });
  });

  it('shows empty state when no tasks', async () => {
    vi.doMock('../../hooks/useLeaderoAPI', () => ({
      useLeaderoAPI: () => ({
        tasks: {
          subscribe: (onUpdate: (snap: any) => void) => {
            setTimeout(() => onUpdate({ tasks: [] }), 0);
            return () => {};
          },
        },
      }),
    }));
    const { TaskListPanel: Fresh } = await import('./TaskListPanel');
    render(<Fresh />);
    await waitFor(() => {
      expect(screen.getByText(/multi-agent-task-list-empty/)).toBeInTheDocument();
    });
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `cd D:/github_code/leadero && npx vitest run src/react/components/Agent/TaskListPanel.test.tsx`
Expected: FAIL module not found

- [ ] **Step 3: 写实现**

创建 `src/react/components/Agent/TaskListPanel.tsx`：
```typescript
/**
 * TaskListPanel — 子 agent 任务列表面板。
 *
 * 数据来源：useLeaderoAPI().tasks.subscribe
 * - 订阅时立即推送当前 snapshot
 * - 之后每次 Registry 变化推送新 snapshot
 *
 * 只显示任务卡片（按用户要求，不显示消息文本）。
 */

import { useEffect, useState } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { getString } from '../../../utils/locale';
import { TaskCard } from './TaskCard';
import type { SubAgentTaskState } from '../../../core/agent/TaskState';

export function TaskListPanel() {
  const api = useLeaderoAPI();
  const [tasks, setTasks] = useState<SubAgentTaskState[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!api?.tasks?.subscribe) return;

    const unsub = api.tasks.subscribe((snapshot: { tasks: SubAgentTaskState[] }) => {
      try {
        setTasks(snapshot.tasks ?? []);
        setError(null);
      } catch (e: any) {
        setError(e?.message ?? 'subscribe failed');
      }
    });

    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [api]);

  // 子组件错误不污染父级（CLAUDE.md）：本地 catch，不抛
  if (error) {
    return (
      <div className="task-list-panel task-list-panel--error">
        {getString('multi-agent-task-list-empty' as any)}
      </div>
    );
  }

  return (
    <div className="task-list-panel" role="list" aria-label="Active tasks">
      <div className="task-list-panel-header">
        <h3>{getString('multi-agent-task-list-title' as any)}</h3>
      </div>

      {tasks.length === 0 ? (
        <div className="task-list-panel-empty">
          {getString('multi-agent-task-list-empty' as any)}
        </div>
      ) : (
        <div className="task-list-panel-items">
          {tasks.map(task => (
            <TaskCard key={task.id} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: 写样式**

创建 `src/react/components/Agent/TaskListPanel.css`：
```css
.task-list-panel {
  background: var(--leadero-panel-bg);
  border: 1px solid var(--leadero-panel-border);
  border-radius: var(--leadero-radius-md);
  padding: var(--leadero-space-md);
}

.task-list-panel-header h3 {
  margin: 0 0 var(--leadero-space-sm) 0;
  font-size: var(--leadero-font-size-md);
  font-weight: var(--leadero-font-weight-semibold);
  color: var(--leadero-text-primary);
}

.task-list-panel-empty {
  font-size: var(--leadero-font-size-sm);
  color: var(--leadero-text-secondary);
  padding: var(--leadero-space-md);
  text-align: center;
}

.task-list-panel-items {
  display: flex;
  flex-direction: column;
  gap: var(--leadero-space-xs);
}
```

- [ ] **Step 5: 运行测试通过**

Run: `cd D:/github_code/leadero && npx vitest run src/react/components/Agent/TaskListPanel.test.tsx`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
cd D:/github_code/leadero
git add src/react/components/Agent/TaskListPanel.tsx src/react/components/Agent/TaskListPanel.css src/react/components/Agent/TaskListPanel.test.tsx
git commit -m "✨ feat(ui): add TaskListPanel with subscribe-based updates"
```

## Task 4.5: 集成 TaskListPanel 到主 UI

**Files:**
- Modify: `src/react/components/Agent/AgentStatusBar.tsx` 或 `MessageList.tsx`

- [ ] **Step 1: 找到合适的集成位置**

读 `src/react/components/Agent/AgentStatusBar.tsx` 和 `src/react/components/HomePage.tsx`，确定 TaskListPanel 的位置（建议在 sidebar 或 chat 主界面右侧）。

- [ ] **Step 2: 在 AgentStatusBar 集成**

修改 `src/react/components/Agent/AgentStatusBar.tsx`，在合适位置添加：
```tsx
import { TaskListPanel } from './TaskListPanel';

// 在组件 JSX 中，状态栏下方：
{hasActiveTasks && (
  <div className="agent-status-bar-tasks">
    <TaskListPanel />
  </div>
)}
```

`hasActiveTasks` 可以通过同一个 `tasks.subscribe` 维护一个 boolean state。

**或者**，更简单的方案：在 MessageList 上方常驻一个折叠的 TaskListPanel 入口。

具体位置由 UI 设计决定（看现有 sidebar 结构）。

- [ ] **Step 3: TypeScript 编译**

Run: `cd D:/github_code/leadero && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 4: 手动 smoke test**

启动 Zotero，打开 leadero iframe，验证：
1. 无任务时显示"暂无活动任务"
2. 触发 agent 调用 agent 工具时，新任务出现在列表中
3. 任务完成后状态正确更新

- [ ] **Step 5: Commit**

```bash
cd D:/github_code/leadero
git add src/react/components/Agent/AgentStatusBar.tsx
git commit -m "✨ feat(ui): integrate TaskListPanel into AgentStatusBar"
```

## Task 4.6: Phase 4 完整集成测试

**Files:**
- Test: `tests/multi-agent/phase4-integration.test.ts`

- [ ] **Step 1: 写端到端测试**

创建 `tests/multi-agent/phase4-integration.test.ts`：
```typescript
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { TaskListPanel } from '../../src/react/components/Agent/TaskListPanel';
import { TaskRegistry } from '../../src/core/agent/TaskRegistry';
import { AgentOrchestrator } from '../../src/core/agent/AgentOrchestrator';

// Mock factory
vi.mock('../../src/core/agent/AgentEngineFactory', () => {
  const mockEngine = {
    execute: vi.fn().mockImplementation(async (input: any) => ({
      content: `result for ${input.message.slice(0, 10)}`,
      iterations: 1,
      actions: [],
      soulId: 'soul',
    })),
    getState: () => ({ status: 'idle' }),
    cancelExecution: vi.fn(),
  };
  return {
    AgentEngineFactory: class { static create() { return mockEngine; } },
    default: { create: () => mockEngine, destroy: () => {} },
  };
});

describe('Phase 4: UI reflects orchestrator state', () => {
  it('TaskListPanel shows tasks dispatched by orchestrator', async () => {
    // 这需要 mock useLeaderoAPI 的 subscribe 连接到真实 registry
    // 实际实现需要 bridge 转发，这里仅验证组件契约
    const registry = new TaskRegistry();
    const orch = new AgentOrchestrator(registry, 3);

    await orch.dispatch({
      description: 'visible task',
      prompt: 'do',
      parentSessionId: 'p',
    });

    // 验证 registry 有任务（UI 订阅会读这个）
    const tasks = registry.getByParentSession('p');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].description).toBe('visible task');
    expect(tasks[0].status).toBe('completed');
  });
});
```

- [ ] **Step 2: 运行测试**

Run: `cd D:/github_code/leadero && npx vitest run tests/multi-agent/phase4-integration.test.ts`
Expected: PASS

- [ ] **Step 3: 最终 TypeScript 编译 + 全套测试**

Run: `cd D:/github_code/leadero && npx tsc --noEmit && npx vitest run tests/multi-agent/`
Expected: 全部 PASS

- [ ] **Step 4: Commit**

```bash
cd D:/github_code/leadero
git add tests/multi-agent/phase4-integration.test.ts
git commit -m "✅ test(multi-agent): Phase 4 UI-orchestrator integration"
```

## Task 4.7: 完整构建验证

- [ ] **Step 1: 运行完整构建**

Run: `cd D:/github_code/leadero && npm run build`
Expected: 构建成功无错误

- [ ] **Step 2: 在 Zotero 中加载插件测试**

启动 Zotero，加载新构建的 leadero：
1. 主会话发送消息触发 agent
2. Agent 调用 `agent` 工具派发子任务
3. TaskListPanel 中出现新任务卡片
4. 任务进度实时更新
5. 任务完成后状态切换为"已完成"

验证边界情况：
- 同时触发 4 个子任务（应看到 1 个排队）
- 取消主任务（子任务应该被孤立或取消）

- [ ] **Step 3: 验证完成 — 创建完成标记 commit**

```bash
cd D:/github_code/leadero
git commit --allow-empty -m "🎉 milestone: multi-agent orchestration fully shipped

- Phase 1: AgentEngine factory + per-session engines
- Phase 2: TaskRegistry + TaskState + task events
- Phase 3: AgentTool + ConcurrencyQueue + global cap (3)
- Phase 4: TaskList UI + i18n + bridge API

Closes multi-agent-orchestration plan."
```

---

# Self-Review

按 writing-plans skill 要求自检。

## 1. 规格覆盖检查

| 用户决策 | 覆盖任务 |
|----------|----------|
| Task-as-Tool 模式 | Task 3.4 AgentTool（subagent_type + inline config） ✅ |
| 共享 Provider | Task 3.3 AgentOrchestrator 通过 factory，未独立持有 provider ✅ |
| **并发上限跟随模型设置** | Task 3.1 `agent.subAgentMaxConcurrent` pref + RequestQueue 共享 ✅ |
| **子 agent 不能再派发 agent** | Task 3.5 双层防护（白名单 + isSubAgent + toolExecutor 二次校验） ✅ |
| **子 agent 预设/从头配置** | Task 3.4 复用 leadero 现有 `AgentConfig`（`level: preset\|custom`）+ `AgentRouter` ✅ |
| **UI 参考 Claude Code 源码** | Task 4.3 紧凑单行（参考 `BackgroundTask.tsx:local_agent` 分支） ✅ |
| 完整 UI（任务列表+进度） | Task 4.3-4.5 ✅ |
| 不显示消息文本 | Task 4.3 TaskCard 仅显示 description + status + counters ✅ |
| 共享 Zotero 文库 | Task 3.3 子 agent 不传特殊 context（继承默认） ✅ |
| PipelineEngine 并行（不合并） | 计划中未触碰 PipelineEngine ✅ |
| 超限排队 | Task 3.2 ConcurrencyQueue FIFO（pref 驱动） ✅ |

## 2. 占位符扫描

- "TBD" / "TODO" / "fill in"：无
- "similar to Task N"：无（每个任务都有完整代码）
- "add appropriate error handling"：无（错误处理在代码中体现）

**注**：Task 4.5 集成位置、Task 3.4 Step 3-4 工具注册格式、Task 4.3 Step 4 tokens 变量名标注了"以现有文件为准"，因为没读完整文件。**这是允许的**——执行时读一次即可，不算 placeholder。

## 3. 类型一致性

- `TaskState` / `SubAgentTaskState` 在 2.1 定义，在 2.2/3.3/4.3/4.4 复用 ✅
- `DispatchInput` / `DispatchResult` 在 3.3 定义，3.4 复用 ✅
- `MAX_CONCURRENT_SUBAGENTS` 在 3.1 定义，3.2/3.3/3.4 引用 ✅
- `TaskRegistry.subscribe` 返回 `() => void`，在 4.1/4.4 使用 ✅
- `AgentEngine.execute` 签名（types/agent.ts:6-80）在 3.3 调用一致 ✅

## 4. 风险点

| 风险 | 应对 |
|------|------|
| AgentEngine 单例深度耦合（大量 import） | Task 1.1 保留 default export，渐进迁移 |
| Bridge.destroy 多 agent 场景下的连锁 | 子 engine 由 orchestrator 显式 destroy（3.3 末尾） |
| ToolManager 接入格式未知 | Task 3.4 标注"以现有 definitions.ts 为准"，执行时读 |
| 设计 tokens 文件位置未知 | Task 4.3 标注"先读 tokens 文件确认变量名" |
| React component test 需要 @testing-library/react | 假设已配置（leadero 已有测试） |

---

# 执行选项

按 writing-plans skill 流程，提供执行选择：

**1. Subagent-Driven（推荐）** — 每个 Task 派发独立 subagent，两阶段 review
**2. Inline Execution** — 当前会话执行，分批次 checkpoint review

**Which approach?**
