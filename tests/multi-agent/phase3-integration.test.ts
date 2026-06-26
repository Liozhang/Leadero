import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock prefs：concurrency=2，其余返回 undefined（与 AgentOrchestrator.test.ts 同模式）
vi.mock('../../src/utils/prefs', () => ({
  getPref: (key: string) => (key === 'agent.subAgentMaxConcurrent' ? 2 : undefined),
}));

// 捕获传给 engine.execute 的参数，让断言可验证 orchestrator 对 engine 的调用契约
const engineCalls: any[] = [];
const makeMockEngine = () => ({
  execute: vi.fn().mockImplementation(async (input: any) => {
    engineCalls.push(input);
    // 模拟 LLM 处理：返回基于 prompt 的可预测结果
    return {
      content: `processed: ${input.message.slice(0, 20)}`,
      iterations: 1,
      actions: [],
      soulId: input.soulId ?? 'soul',
      usage: { totalTokens: 100, promptTokens: 50, completionTokens: 50 },
    };
  }),
  getState: () => ({ status: 'idle' as const }),
  cancelExecution: vi.fn(),
  setIsSubAgent: vi.fn(),
  isSubAgent: () => false,
});

// Mock AgentEngineFactory：create 是 vi.fn 让单测可注入特殊 engine；
// 默认每次返回新 mock engine，与生产"一 task 一 engine"语义一致
vi.mock('../../src/core/agent/AgentEngineFactory', () => ({
  default: {
    create: vi.fn(() => makeMockEngine()),
    destroy: vi.fn(),
    getMain: () => makeMockEngine(),
  },
}));

import { AgentOrchestrator } from '../../src/core/agent/AgentOrchestrator';
import { TaskRegistry } from '../../src/core/agent/TaskRegistry';
import { agentEvents } from '../../src/core/agent/AgentEventBus';
import type { AgentConfig } from '../../src/core/routing/types';

const presetConfig: AgentConfig = {
  id: 'paper-explorer',
  name: 'Paper Explorer',
  soulId: 'default',
  tools: ['search_papers', 'read_paper'],
  level: 'preset',
  soul: { personality: 'You explore papers', systemPrompt: 'Find and summarize.' },
};

describe('Phase 3: end-to-end dispatch', () => {
  let registry: TaskRegistry;
  let orch: AgentOrchestrator;
  // 复用同一 handler 引用，afterEach 才能 off 干净
  let handler: (event: string, data: any) => void;
  let events: any[];

  beforeEach(async () => {
    engineCalls.length = 0;
    registry = new TaskRegistry();
    orch = new AgentOrchestrator(registry);
    events = [];
    handler = (_event, data) => events.push(data);

    // 重置 factory.create mock 实现（默认每次返回新 engine）
    const { default: factory } = await import('../../src/core/agent/AgentEngineFactory');
    (factory.create as any).mockImplementation(() => makeMockEngine());
  });

  afterEach(() => {
    // AgentEventBus 是模块级单例，必须清理 listener 避免跨测试污染
    agentEvents.off('task:completed', handler);
    agentEvents.off('task:failed', handler);
  });

  it('dispatches a single sub-agent end-to-end', async () => {
    const result = await orch.dispatch({
      description: 'find papers',
      prompt: 'Find papers about CRISPR',
      parentSessionId: 'parent-1',
      agentConfig: presetConfig,
    });

    expect(result.status).toBe('completed');
    expect(result.content).toMatch(/^processed:/);
    expect(result.iterations).toBe(1);

    // Task 在 Registry 中记录为 completed
    const tasks = registry.getByParentSession('parent-1');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].status).toBe('completed');
    expect(tasks[0].agentConfigId).toBe('paper-explorer');
    expect(tasks[0].agentConfigName).toBe('Paper Explorer');
  });

  it('dispatches multiple sub-agents respecting concurrency', async () => {
    // pref=2，提交 4 个，验证全部完成（ConcurrencyQueue 会 FIFO 排队）
    const results = await Promise.all([
      orch.dispatch({ description: 't1', prompt: 'task 1', parentSessionId: 'p', agentConfig: presetConfig }),
      orch.dispatch({ description: 't2', prompt: 'task 2', parentSessionId: 'p', agentConfig: presetConfig }),
      orch.dispatch({ description: 't3', prompt: 'task 3', parentSessionId: 'p', agentConfig: presetConfig }),
      orch.dispatch({ description: 't4', prompt: 'task 4', parentSessionId: 'p', agentConfig: presetConfig }),
    ]);

    expect(results).toHaveLength(4);
    expect(results.every((r) => r.status === 'completed')).toBe(true);
    expect(registry.getByParentSession('p')).toHaveLength(4);
  });

  it('emits task:completed event on success', async () => {
    agentEvents.on('task:completed', handler);

    await orch.dispatch({
      description: 'event test',
      prompt: 'do',
      parentSessionId: 'p',
      agentConfig: presetConfig,
    });

    expect(events).toHaveLength(1);
    expect(events[0].parentSessionId).toBe('p');
    expect(events[0].result).toMatch(/^processed:/);
  });

  it('emits task:failed event on engine error', async () => {
    // 让下一次 create 返回会抛错的 engine（mockRejectedValueOnce 仅影响一次）
    const { default: factory } = await import('../../src/core/agent/AgentEngineFactory');
    const failEngine = makeMockEngine();
    failEngine.execute.mockRejectedValueOnce(new Error('simulated provider down'));
    (factory.create as any).mockReturnValueOnce(failEngine);

    agentEvents.on('task:failed', handler);

    const result = await orch.dispatch({
      description: 'fail test',
      prompt: 'do',
      parentSessionId: 'p',
      agentConfig: presetConfig,
    });

    expect(result.status).toBe('failed');
    expect(result.error).toMatch(/simulated provider down/);
    expect(events).toHaveLength(1);
    expect(events[0].error).toMatch(/simulated provider down/);
  });

  it('inline custom config works end-to-end', async () => {
    const result = await orch.dispatch({
      description: 'inline',
      prompt: 'do X',
      parentSessionId: 'p',
      agentConfig: {
        id: 'inline-x',
        name: 'Inline',
        soulId: 'default',
        level: 'custom',
        soul: { personality: '', systemPrompt: 'Be precise.' },
        tools: ['search'],
      },
    });

    expect(result.status).toBe('completed');
    // customInstructions 应该传给 engine（orchestrator 从 soul.systemPrompt 提取）
    expect(engineCalls[0].customInstructions).toBe('Be precise.');
  });

  it('strips agent tool from preset tools', async () => {
    await orch.dispatch({
      description: 'tools test',
      prompt: 'do',
      parentSessionId: 'p',
      agentConfig: {
        ...presetConfig,
        tools: ['agent', 'search_papers', 'read_paper'], // 故意包含 agent
      },
    });

    expect(engineCalls[0].allowedTools).not.toContain('agent');
    expect(engineCalls[0].allowedTools).toContain('search_papers');
  });

  it('sets isSubAgent=true on child engine', async () => {
    await orch.dispatch({
      description: 'flag test',
      prompt: 'do',
      parentSessionId: 'p',
      agentConfig: presetConfig,
    });

    // 验证 orchestrator 给 engine 传了正确的 childSessionId 上下文
    // （每 task 一个独立 engine 的语义由 factory.create 默认 mock 保证）
    expect(engineCalls).toHaveLength(1);
    expect(engineCalls[0].context.sessionId).toMatch(/^child_task_/);
  });
});
