import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock prefs：与 phase3-integration.test.ts 同模式（concurrency 默认读取 pref）
vi.mock('../../src/utils/prefs', () => ({
  getPref: () => undefined,
}));

// 捕获 factory.create 调用，让失败用例可注入 reject engine
const makeMockEngine = () => ({
  execute: vi.fn().mockImplementation(async (input: any) => ({
    content: `processed: ${input.message.slice(0, 10)}`,
    iterations: 1,
    actions: [],
    soulId: input.soulId ?? 'soul',
    usage: { totalTokens: 50 },
  })),
  getState: () => ({ status: 'idle' as const }),
  cancelExecution: vi.fn(),
  setIsSubAgent: vi.fn(),
  isSubAgent: () => false,
});

// Mock AgentEngineFactory：create 必须是 vi.fn 让 mockReturnValueOnce 可用
vi.mock('../../src/core/agent/AgentEngineFactory', () => ({
  default: {
    create: vi.fn(() => makeMockEngine()),
    destroy: vi.fn(),
    getMain: () => makeMockEngine(),
  },
}));

import taskRegistry from '../../src/core/agent/TaskRegistry';
import { AgentOrchestrator } from '../../src/core/agent/AgentOrchestrator';
import { subscribeTaskRegistryToBridge } from '../../src/bridge/handlers/tasks';
import type { BridgeContext } from '../../src/bridge/handlers/BridgeContext';
import type { AgentConfig } from '../../src/core/routing/types';

/**
 * Phase 4: end-to-end data flow integration.
 *
 * 验证契约：Orchestrator.dispatch → TaskRegistry 更新 → Bridge forward
 *   (progress channel, tasks_update events)。
 *
 * 关键约束（与 tasksBridge.test.ts 一致）：
 * - subscribeTaskRegistryToBridge 订阅全局 taskRegistry 单例，所以
 *   AgentOrchestrator 必须用同一个单例构造，否则 events 不会被 forward。
 * - notify 用 setTimeout(0) 包裹（CLAUDE.md bridge async handler 不变量），
 *   因此测试用 vi.useFakeTimers + vi.advanceTimersByTimeAsync(0) 确定性推进，
 *   而非 50ms 等待（与项目既有测试模式一致）。
 * - payload 形如 { type: 'tasks_update', event: { type, taskId, task } }，
 *   每个事件携带单个 task（不是 tasks 数组）。
 */

const config: AgentConfig = {
  id: 'paper-explorer',
  name: 'Paper Explorer',
  soulId: 'default',
  tools: ['search_papers'],
  level: 'preset',
  soul: { personality: 'explore', systemPrompt: 'Find papers.' },
};

function makeMockCtx(notifyCalls: Array<{ channel: string; payload: any }>): BridgeContext {
  return {
    getApi: () => null,
    notify: (channel: string, payload: any) => {
      notifyCalls.push({ channel, payload });
    },
    getState: () => ({
      sessionId: '',
      soulId: '',
      sessionPersisted: false,
      steeringQueue: [],
      activeResearchSessionId: null,
      isSidebarMode: false,
    }),
    setState: () => {},
    ensureSessionPersisted: async () => {},
    addSystemMessage: async () => {},
    isSidebarMode: () => false,
    recommendCancelFn: null,
  };
}

describe('Phase 4: end-to-end data flow', () => {
  let orch: AgentOrchestrator;
  let notifyCalls: Array<{ channel: string; payload: any }>;
  let mockCtx: BridgeContext;
  let unsubscribe: (() => void) | null;

  beforeEach(() => {
    // 全局单例必须重置，避免跨测试污染（subscribeTaskRegistryToBridge
    // 订阅单例，前面测试残留的 task/subscriber 会干扰断言）
    taskRegistry.resetForTest();

    // Orchestrator 必须用同一个单例构造，bridge 才能 forward 它的更新
    orch = new AgentOrchestrator(taskRegistry);

    notifyCalls = [];
    mockCtx = makeMockCtx(notifyCalls);

    vi.useFakeTimers();
    unsubscribe = subscribeTaskRegistryToBridge(mockCtx);
  });

  afterEach(() => {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
    taskRegistry.resetForTest();
    vi.useRealTimers();
  });

  it('Orchestrator dispatch → Registry update → Bridge notify', async () => {
    await orch.dispatch({
      description: 'phase 4 test',
      prompt: 'find papers',
      parentSessionId: 'p4-session',
      agentConfig: config,
    });

    // Bridge forward 用 setTimeout(0) 包裹；推进 fake timer 让 notify 落地
    await vi.advanceTimersByTimeAsync(0);

    // progress channel 应该收到 tasks_update 事件
    const tasksUpdates = notifyCalls.filter(
      c => c.channel === 'progress' && c.payload?.type === 'tasks_update',
    );
    expect(tasksUpdates.length).toBeGreaterThan(0);

    // Registry 中应存在已完成的 task
    const tasks = taskRegistry.getByParentSession('p4-session');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].status).toBe('completed');

    // 应该存在一条 event.task.status === 'completed' 的 forward
    const completedUpdates = tasksUpdates.filter(
      c => c.payload.event?.task?.status === 'completed',
    );
    expect(completedUpdates.length).toBe(1);
    expect(completedUpdates[0].payload.event.taskId).toBe(tasks[0].id);
  });

  it('failed task propagates through Bridge', async () => {
    // 注入会 reject 的 engine（仅影响下一次 create）
    const factory = (await import('../../src/core/agent/AgentEngineFactory')).default;
    const failEngine = makeMockEngine();
    failEngine.execute.mockRejectedValueOnce(new Error('simulated failure'));
    (factory.create as any).mockReturnValueOnce(failEngine);

    const result = await orch.dispatch({
      description: 'fail test',
      prompt: 'doom',
      parentSessionId: 'p4-fail',
      agentConfig: config,
    });

    await vi.advanceTimersByTimeAsync(0);

    expect(result.status).toBe('failed');
    expect(result.error).toMatch(/simulated failure/);

    const tasksUpdates = notifyCalls.filter(
      c => c.channel === 'progress' && c.payload?.type === 'tasks_update',
    );
    expect(tasksUpdates.length).toBeGreaterThan(0);

    // 最后一次状态为 failed 的 forward 应对应 p4-fail
    const failedUpdates = tasksUpdates.filter(
      c => c.payload.event?.task?.status === 'failed',
    );
    expect(failedUpdates.length).toBe(1);
    const failedTask = failedUpdates[0].payload.event.task;
    expect(failedTask.parentSessionId).toBe('p4-fail');
    expect(failedTask.error).toMatch(/simulated failure/);
  });

  it('listAll returns tasks from multiple sessions', async () => {
    await orch.dispatch({
      description: 'session A',
      prompt: 'do A',
      parentSessionId: 'session-a',
      agentConfig: config,
    });
    await vi.advanceTimersByTimeAsync(0);

    await orch.dispatch({
      description: 'session B',
      prompt: 'do B',
      parentSessionId: 'session-b',
      agentConfig: config,
    });
    await vi.advanceTimersByTimeAsync(0);

    const all = taskRegistry.listAll();
    expect(all).toHaveLength(2);
    expect(all.map(t => t.parentSessionId).sort()).toEqual(['session-a', 'session-b']);
  });

  it('unsubscribe stops Bridge notifications', async () => {
    expect(unsubscribe).toBeTruthy();
    unsubscribe!();
    unsubscribe = null;

    notifyCalls.length = 0;

    await orch.dispatch({
      description: 'after unsub',
      prompt: 'do',
      parentSessionId: 'p4-after',
      agentConfig: config,
    });

    await vi.advanceTimersByTimeAsync(0);

    const tasksUpdates = notifyCalls.filter(c => c.payload?.type === 'tasks_update');
    expect(tasksUpdates).toHaveLength(0);

    // Registry 仍然收到更新（unsubscribe 只切断 bridge forward，不影响 registry 本身）
    expect(taskRegistry.getByParentSession('p4-after')).toHaveLength(1);
  });

  it('multiple dispatches produce ordered updates', async () => {
    // 串行派发 3 个任务，验证 createdAt 单调递增
    for (let i = 0; i < 3; i++) {
      await orch.dispatch({
        description: `task ${i}`,
        prompt: `do ${i}`,
        parentSessionId: 'p4-ordered',
        agentConfig: config,
      });
      await vi.advanceTimersByTimeAsync(0);
    }

    const all = taskRegistry.listAll();
    expect(all).toHaveLength(3);

    // 按 createdAt 排序后描述有序
    const sorted = [...all].sort((a, b) => a.createdAt - b.createdAt);
    expect(sorted.map(t => t.description)).toEqual(['task 0', 'task 1', 'task 2']);

    // Bridge 收到的 completed 事件按派发顺序到达
    const completedInOrder = notifyCalls
      .filter(
        c =>
          c.channel === 'progress' &&
          c.payload?.type === 'tasks_update' &&
          c.payload.event?.task?.status === 'completed',
      )
      .map(c => c.payload.event.task.description);
    expect(completedInOrder).toEqual(['task 0', 'task 1', 'task 2']);
  });
});
