import { describe, it, expect, vi } from 'vitest';

// Mock AgentEngine 模块避免拉起完整依赖链（与 AgentEngineFactory.test.ts 同模式）。
vi.mock('../../src/core/agent/AgentEngine', () => ({
  AgentEngine: class MockAgentEngine {
    private _isSubAgent = false;
    setIsSubAgent(v: boolean) { this._isSubAgent = v; }
    isSubAgent() { return this._isSubAgent; }
  },
}));

// Mock AgentEngineFactory 防止 AgentOrchestrator 加载链触发副作用
vi.mock('../../src/core/agent/AgentEngineFactory', () => ({
  default: {
    create: () => ({
      setIsSubAgent: () => {},
      isSubAgent: () => false,
      execute: () => Promise.resolve({ content: '', iterations: 0, actions: [], soulId: '' }),
      getState: () => ({ status: 'idle' }),
    }),
    destroy: () => {},
    getMain: () => ({}),
  },
  AgentEngineFactory: { create: () => ({}) },
}));

// __buildVersion__, _globalThis, addon and Zotero are normally injected by webpack
// or by the Zotero bootstrap runtime. Define minimal stubs so transitive imports
// (utils/httpHeaders, AIProviderRegistry, utils/locale.getString -> addon.data.locale)
// don't throw ReferenceError when toolExecutor pulls in its dependency chain.
(globalThis as any).__buildVersion__ = (globalThis as any).__buildVersion__ ?? 'test';
(globalThis as any)._globalThis = (globalThis as any)._globalThis ?? globalThis;
if (!(globalThis as any).addon) {
  (globalThis as any).addon = { data: {} };
}
if (!(globalThis as any).Zotero) {
  (globalThis as any).Zotero = new Proxy({}, {
    get: () => new Proxy(function () {}, {
      apply: () => undefined,
      get: () => undefined,
      construct: () => ({}),
    }),
  });
}

import { SUB_AGENT_DISALLOWED_TOOLS } from '../../src/core/agent/subAgentConstants';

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
    // toolExecutor 模块加载触发完整依赖链，vitest 并行运行时首次加载较慢，加 timeout 防 flaky
  }, 30000);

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
  }, 30000);
});
