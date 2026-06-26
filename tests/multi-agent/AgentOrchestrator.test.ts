import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/utils/prefs', () => ({
  getPref: (key: string) => key === 'agent.subAgentMaxConcurrent' ? 3 : undefined,
}));

import { AgentOrchestrator, SUB_AGENT_DISALLOWED_TOOLS } from '../../src/core/agent/AgentOrchestrator';
import { TaskRegistry } from '../../src/core/agent/TaskRegistry';
import type { AgentConfig } from '../../src/core/routing/types';

// SUB_AGENT_DISALLOWED_TOOLS 现在从 subAgentConstants 导入（Task 3.5 重构后）
// 但 orchestrator 仍 re-export 它方便外部使用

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
  isSubAgent: () => false,
};
vi.mock('../../src/core/agent/AgentEngineFactory', () => ({
  AgentEngineFactory: class { static create() { return mockEngine; } },
  default: { create: () => mockEngine, destroy: vi.fn() },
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
        tools: ['agent', 'search_papers'],
      },
    });

    const callArgs = mockEngine.execute.mock.calls[0][0];
    expect(callArgs.allowedTools).not.toContain('agent');
    expect(callArgs.allowedTools).toContain('search_papers');
  });

  it('passes soul.systemPrompt as customInstructions', async () => {
    await orchestrator.dispatch({
      description: 'test',
      prompt: 'x',
      parentSessionId: 'p',
      agentConfig: {
        id: 'x', name: 'X', soulId: 's', level: 'preset',
        soul: { personality: '', systemPrompt: 'Be careful with citations' },
      },
    });

    const callArgs = mockEngine.execute.mock.calls[0][0];
    expect(callArgs.customInstructions).toBe('Be careful with citations');
  });

  it('handles engine execution error gracefully', async () => {
    mockEngine.execute.mockRejectedValueOnce(new Error('AI provider down'));

    const result = await orchestrator.dispatch({
      description: 'doomed',
      prompt: 'x',
      parentSessionId: 'p',
      agentConfig: { id: 'x', name: 'X', soulId: 's', level: 'preset' },
    });

    expect(result.status).toBe('failed');
    expect(result.error).toMatch(/AI provider down/);
  });

  it('handles output.error from engine', async () => {
    mockEngine.execute.mockResolvedValueOnce({
      content: '',
      iterations: 0,
      actions: [],
      soulId: 's',
      error: 'context limit exceeded',
    });

    const result = await orchestrator.dispatch({
      description: 'fail',
      prompt: 'x',
      parentSessionId: 'p',
      agentConfig: { id: 'x', name: 'X', soulId: 's', level: 'preset' },
    });

    expect(result.status).toBe('failed');
    expect(result.error).toMatch(/context limit/);
  });

  it('truncates result to MAX_TASK_RESULT_CHARS', async () => {
    const longResult = 'A'.repeat(20_000);
    mockEngine.execute.mockResolvedValueOnce({
      content: longResult,
      iterations: 1,
      actions: [],
      soulId: 's',
    });

    const result = await orchestrator.dispatch({
      description: 'long',
      prompt: 'x',
      parentSessionId: 'p',
      agentConfig: { id: 'x', name: 'X', soulId: 's', level: 'preset' },
    });

    expect(result.content.length).toBeLessThanOrEqual(12_000);
  });

  it('re-exports SUB_AGENT_DISALLOWED_TOOLS', () => {
    expect(SUB_AGENT_DISALLOWED_TOOLS).toBeDefined();
    expect(SUB_AGENT_DISALLOWED_TOOLS.has('agent')).toBe(true);
  });
});
