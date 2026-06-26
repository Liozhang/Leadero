/**
 * TaskListPanel helpers — pure function unit tests.
 *
 * 不渲染组件（项目无 @testing-library/react 依赖）；
 * 仅测试从 TaskListPanel.tsx 提取的纯函数 sort/filter。
 * 组件渲染正确性由构建验证（Task 4.7）覆盖。
 */
import { describe, it, expect } from 'vitest';
import {
  sortTasksByCreatedAt,
  filterTasksBySession,
} from '../../src/react/components/Agent/TaskListPanel';
import type { SubAgentTaskState } from '../../src/core/agent/TaskState';

function makeTask(
  id: string,
  createdAt: number,
  parentSessionId: string = 'p',
): SubAgentTaskState {
  return {
    id,
    type: 'sub_agent',
    status: 'running',
    description: id,
    prompt: 'x',
    parentSessionId,
    childSessionId: 'c',
    agentConfigId: 'cfg',
    agentConfigName: 'C',
    createdAt,
    updatedAt: createdAt,
  };
}

describe('TaskListPanel helpers', () => {
  describe('sortTasksByCreatedAt', () => {
    it('sorts ascending by createdAt', () => {
      const tasks = [
        makeTask('t3', 300),
        makeTask('t1', 100),
        makeTask('t2', 200),
      ];
      const sorted = sortTasksByCreatedAt(tasks);
      expect(sorted.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    });

    it('does not mutate input', () => {
      const tasks = [makeTask('t2', 200), makeTask('t1', 100)];
      const original = [...tasks];
      sortTasksByCreatedAt(tasks);
      expect(tasks.map((t) => t.id)).toEqual(original.map((t) => t.id));
    });

    it('handles empty array', () => {
      expect(sortTasksByCreatedAt([])).toEqual([]);
    });

    it('preserves relative order for equal createdAt (stable)', () => {
      const tasks = [makeTask('a', 100), makeTask('b', 100), makeTask('c', 100)];
      const sorted = sortTasksByCreatedAt(tasks);
      expect(sorted.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    });
  });

  describe('filterTasksBySession', () => {
    it('filters by parentSessionId', () => {
      const tasks = [
        makeTask('t1', 100, 's1'),
        makeTask('t2', 200, 's2'),
        makeTask('t3', 300, 's1'),
      ];
      const filtered = filterTasksBySession(tasks, 's1');
      expect(filtered.map((t) => t.id)).toEqual(['t1', 't3']);
    });

    it('returns all when sessionId is null', () => {
      const tasks = [
        makeTask('t1', 100, 's1'),
        makeTask('t2', 200, 's2'),
      ];
      expect(filterTasksBySession(tasks, null)).toHaveLength(2);
    });

    it('returns empty when no match', () => {
      const tasks = [makeTask('t1', 100, 's1')];
      expect(filterTasksBySession(tasks, 'never')).toEqual([]);
    });

    it('handles empty array', () => {
      expect(filterTasksBySession([], 's1')).toEqual([]);
      expect(filterTasksBySession([], null)).toEqual([]);
    });
  });
});
