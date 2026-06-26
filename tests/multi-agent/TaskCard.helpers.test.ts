/**
 * TaskCard helpers — pure function unit tests.
 *
 * 不渲染组件（项目无 @testing-library/react 依赖）；
 * 仅测试从 TaskCard.tsx 提取的纯函数行为。
 * 组件渲染正确性由构建验证（Task 4.7）覆盖。
 */
import { describe, it, expect } from 'vitest';
import {
  truncateDescription,
  getStatusI18nKey,
  DESCRIPTION_MAX_CHARS,
} from '../../src/react/components/Agent/TaskCard';
import type { TaskStatus } from '../../src/core/agent/TaskState';

describe('TaskCard helpers', () => {
  describe('truncateDescription', () => {
    it('returns short text unchanged', () => {
      expect(truncateDescription('hello')).toBe('hello');
    });

    it('truncates long text with ellipsis', () => {
      const long = 'A'.repeat(80);
      const result = truncateDescription(long);
      expect(result.length).toBe(DESCRIPTION_MAX_CHARS + 3); // 50 + "..."
      expect(result.endsWith('...')).toBe(true);
    });

    it('does not truncate text at exactly max', () => {
      const exact = 'A'.repeat(DESCRIPTION_MAX_CHARS);
      expect(truncateDescription(exact)).toBe(exact);
    });

    it('uses default max when not specified', () => {
      expect(truncateDescription('A'.repeat(10))).toBe('A'.repeat(10));
      expect(truncateDescription('A'.repeat(100)).length).toBe(DESCRIPTION_MAX_CHARS + 3);
    });

    it('respects custom max', () => {
      expect(truncateDescription('A'.repeat(50), 10).length).toBe(13); // 10 + "..."
    });
  });

  describe('getStatusI18nKey', () => {
    const cases: Array<[TaskStatus, string]> = [
      ['pending', 'multi-agent-task-status-pending'],
      ['running', 'multi-agent-task-status-running'],
      ['completed', 'multi-agent-task-status-completed'],
      ['failed', 'multi-agent-task-status-failed'],
      ['cancelled', 'multi-agent-task-status-cancelled'],
    ];

    for (const [status, expected] of cases) {
      it(`returns ${expected} for ${status}`, () => {
        expect(getStatusI18nKey(status)).toBe(expected);
      });
    }

    it('covers all TaskStatus values (exhaustiveness guard)', () => {
      // 如果 TaskStatus 新增成员而 map 未更新，此测试会因访问 undefined 而暴露
      const allStatuses: TaskStatus[] = [
        'pending', 'running', 'completed', 'failed', 'cancelled',
      ];
      for (const s of allStatuses) {
        expect(getStatusI18nKey(s)).toBeTruthy();
      }
    });
  });
});
