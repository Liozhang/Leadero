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
    const startedAt: Record<string, number> = {};
    const slow = () => new Promise<string>(r => setTimeout(() => r('slow'), 50));

    // pref=2，提交 3 个任务 → t3 必须等 t1 或 t2 完成才能开始
    const t1 = queue.enqueue('t1', async () => { startedAt['t1'] = Date.now(); return slow(); });
    const t2 = queue.enqueue('t2', async () => { startedAt['t2'] = Date.now(); return slow(); });
    const t3 = queue.enqueue('t3', async () => { startedAt['t3'] = Date.now(); return 'r3'; });

    const results = await Promise.all([t1, t2, t3]);
    expect(results).toEqual(['slow', 'slow', 'r3']);
    // FIFO：t1/t2 立即开始（同步帧内），t3 必须等到 50ms 后才被调度
    expect(startedAt['t3']).toBeGreaterThan(startedAt['t1'] + 40);
    expect(startedAt['t3']).toBeGreaterThan(startedAt['t2'] + 40);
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

  it('rejects on error (does not crash queue)', async () => {
    queue.enqueue('t1', async () => { throw new Error('boom'); }).catch(e => {
      expect(String(e)).toMatch(/boom/);
    });
    // t2 应该正常运行（t1 失败不影响队列）
    const r2 = await queue.enqueue('t2', async () => 'r2');
    expect(r2).toBe('r2');
  });

  it('drains pending tasks FIFO when running tasks complete', async () => {
    const completed: string[] = [];
    const makeSlow = (id: string, ms: number) => async () => {
      await new Promise<void>(r => setTimeout(r, ms));
      completed.push(id);
      return id;
    };

    // pref=2，提交 4 个，验证完成顺序（FIFO 排队）
    const ps = [
      queue.enqueue('a', makeSlow('a', 30)),
      queue.enqueue('b', makeSlow('b', 30)),
      queue.enqueue('c', makeSlow('c', 10)),
      queue.enqueue('d', makeSlow('d', 10)),
    ];
    await Promise.all(ps);
    expect(completed).toHaveLength(4);
    // a 和 b 先完成（同时），c 和 d 后完成（同时）
    expect(completed.slice(0, 2).sort()).toEqual(['a', 'b']);
    expect(completed.slice(2).sort()).toEqual(['c', 'd']);
  });
});
