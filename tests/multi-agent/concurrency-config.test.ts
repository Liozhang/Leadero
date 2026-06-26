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

    vi.resetModules();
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
