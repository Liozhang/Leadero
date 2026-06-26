import { describe, it, expect, beforeEach, vi } from 'vitest';

// vi.mock factories are hoisted above imports, so the mock callback cannot
// reference consts declared at module scope. Use vi.hoisted to share mock
// function identity between the test file and the hoisted mock factories.
const { mockDispatch, mockGetAgent } = vi.hoisted(() => ({
  mockDispatch: vi.fn(),
  mockGetAgent: vi.fn(),
}));

// Mock prefs to avoid pulling live preference storage into the test.
vi.mock('../../src/utils/prefs', () => ({
  getPref: () => undefined,
  getPrefDynamic: () => undefined,
}));

// Mock orchestrator — capture dispatch calls without spinning up the engine.
vi.mock('../../src/core/agent/AgentOrchestrator', () => ({
  getDefaultOrchestrator: () => ({
    dispatch: mockDispatch,
    // executeAgentTool reads pendingCount via bracket access on the orchestrator
    // to surface queue depth to the caller.
    queue: { pendingCount: () => 0 },
  }),
  SUB_AGENT_DISALLOWED_TOOLS: new Set(['agent']),
}));

// Mock TaskRegistry default export (executeAgentTool passes it to getDefaultOrchestrator).
vi.mock('../../src/core/agent/TaskRegistry', () => ({
  default: { __test: true },
}));

// Mock AgentRouter — default export is the singleton consumed by agentTool.
vi.mock('../../src/core/routing/AgentRouter', () => ({
  default: { getAgent: mockGetAgent },
}));

import { executeAgentTool } from '../../src/core/tool/builtin/handlers/agent';

describe('executeAgentTool', () => {
  beforeEach(() => {
    mockDispatch.mockReset();
    mockGetAgent.mockReset();
  });

  it('rejects missing prompt', async () => {
    const result = await executeAgentTool({ description: 'x' } as any, {});
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/prompt/);
  });

  it('rejects subagent_type + system_prompt both present', async () => {
    const result = await executeAgentTool(
      {
        description: 'x',
        prompt: 'do',
        subagent_type: 'preset',
        system_prompt: 'inline',
      },
      {},
    );
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/subagent_type.*OR.*system_prompt|either.*subagent_type.*OR/i);
  });

  it('uses preset config when subagent_type given', async () => {
    mockGetAgent.mockReturnValue({
      id: 'preset-x',
      name: 'Preset X',
      soulId: 's',
      level: 'preset',
    });
    mockDispatch.mockResolvedValue({ status: 'completed', content: 'done', iterations: 1 });

    const result = await executeAgentTool(
      {
        description: 'test',
        prompt: 'do',
        subagent_type: 'preset-x',
      },
      { sessionId: 's1' },
    );

    expect(result.success).toBe(true);
    expect(result.data).toBe('done');
    expect(mockGetAgent).toHaveBeenCalledWith('preset-x');
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        agentConfig: expect.objectContaining({ id: 'preset-x' }),
        parentSessionId: 's1',
      }),
    );
  });

  it('errors when preset not found', async () => {
    mockGetAgent.mockReturnValue(undefined);

    const result = await executeAgentTool(
      {
        description: 'x',
        prompt: 'do',
        subagent_type: 'non-existent',
      },
      {},
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Unknown subagent_type/);
  });

  it('builds inline AgentConfig from system_prompt', async () => {
    mockDispatch.mockResolvedValue({ status: 'completed', content: 'ok', iterations: 1 });

    const result = await executeAgentTool(
      {
        description: 'custom',
        prompt: 'do',
        system_prompt: 'Be precise',
        tools: ['search'],
        temperature: 0.5,
      },
      { soulId: 'mysoul' },
    );

    expect(result.success).toBe(true);
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        agentConfig: expect.objectContaining({
          level: 'custom',
          soul: expect.objectContaining({ systemPrompt: 'Be precise' }),
          soulId: 'mysoul',
          tools: ['search'],
          temperature: 0.5,
        }),
      }),
    );
  });

  it('errors when neither subagent_type nor system_prompt given', async () => {
    const result = await executeAgentTool(
      {
        description: 'x',
        prompt: 'do',
      },
      {},
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Either subagent_type or system_prompt/);
  });

  it('handles orchestrator failure', async () => {
    mockDispatch.mockResolvedValue({
      status: 'failed',
      content: '',
      iterations: 0,
      error: 'AI down',
    });

    const result = await executeAgentTool(
      {
        description: 'x',
        prompt: 'do',
        system_prompt: 'Be careful',
      },
      {},
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/AI down/);
  });

  it('defaults parentSessionId to __main__', async () => {
    mockDispatch.mockResolvedValue({ status: 'completed', content: 'ok', iterations: 1 });

    await executeAgentTool(
      {
        description: 'x',
        prompt: 'do',
        system_prompt: 'X',
      },
      {}, // no sessionId
    );

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        parentSessionId: '__main__',
      }),
    );
  });

  it('passes description override when description omitted', async () => {
    mockDispatch.mockResolvedValue({ status: 'completed', content: 'ok', iterations: 1 });

    await executeAgentTool(
      {
        // no description
        prompt: 'do',
        system_prompt: 'X',
      } as any,
      {},
    );

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'sub-agent task' }),
    );
  });

  it('surfaces cancellation as failure', async () => {
    mockDispatch.mockResolvedValue({
      status: 'cancelled',
      content: '',
      iterations: 2,
    });

    const result = await executeAgentTool(
      { description: 'x', prompt: 'do', system_prompt: 'X' },
      {},
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cancelled/);
  });
});
