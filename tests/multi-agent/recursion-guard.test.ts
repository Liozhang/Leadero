import { describe, it, expect, vi } from 'vitest';
import { SUB_AGENT_DISALLOWED_TOOLS } from '../../src/core/agent/subAgentConstants';

// __buildVersion__, _globalThis, addon and Zotero are normally injected by
// webpack (zotero-plugin.config.ts) or by the Zotero bootstrap runtime. Define
// minimal stubs for vitest so transitive imports (utils/httpHeaders,
// AIProviderRegistry, utils/locale.getString -> addon.data.locale, and various
// Zotero.debug references) don't throw ReferenceError when the test pulls in
// the full AgentEngine dependency chain.
(globalThis as any).__buildVersion__ = (globalThis as any).__buildVersion__ ?? 'test';
(globalThis as any)._globalThis = (globalThis as any)._globalThis ?? globalThis;
if (!(globalThis as any).addon) {
  (globalThis as any).addon = { data: {} };
}
// Zotero is a deep runtime object — a Proxy that returns no-op functions for
// any property access avoids per-field stubbing.
if (!(globalThis as any).Zotero) {
  (globalThis as any).Zotero = new Proxy({}, {
    get: () => new Proxy(function () {}, {
      apply: () => undefined,
      get: () => undefined,
      construct: () => ({}),
    }),
  });
}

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
  }, 20000); // AgentEngine 构造拉起整条依赖链，vitest 默认 5s 不够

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
