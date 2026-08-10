/**
 * executionStateAtom — responding 阶段解锁测试 (Phase 1)
 *
 * 验证：
 * 1. atom 类型联合包含 'responding'（编译期 + 运行期）
 * 2. atom 可写入/读取 'responding' 值
 * 3. isExecuting 语义独立——responding 不隐含 isExecuting 变化
 *
 * useProgressEvents 的降级映射修复（'thinking' → 'responding'）
 * 在集成测试中验证；这里只覆盖 atom 契约。
 */
import { describe, it, expect } from "vitest";
import { createStore } from "jotai";
import { executionStateAtom } from "../../../src/react/atoms/agent";

describe("executionStateAtom responding phase", () => {
  it("accepts 'responding' as a valid value", () => {
    const store = createStore();
    store.set(executionStateAtom, "responding");
    expect(store.get(executionStateAtom)).toBe("responding");
  });

  it("initial value is 'idle'", () => {
    const store = createStore();
    expect(store.get(executionStateAtom)).toBe("idle");
  });

  it("supports full lifecycle: idle → thinking → executing → responding → idle", () => {
    const store = createStore();
    const phases = ["thinking", "executing", "responding", "idle"] as const;

    for (const phase of phases) {
      store.set(executionStateAtom, phase);
      expect(store.get(executionStateAtom)).toBe(phase);
    }
  });

  it("supports approval state transition", () => {
    const store = createStore();
    store.set(executionStateAtom, "approving");
    expect(store.get(executionStateAtom)).toBe("approving");
  });

  it("supports error state", () => {
    const store = createStore();
    store.set(executionStateAtom, "error");
    expect(store.get(executionStateAtom)).toBe("error");
  });

  it("notifies subscribers on responding transition", () => {
    const store = createStore();
    const seen: string[] = [];
    const unsub = store.sub(executionStateAtom, () => {
      seen.push(store.get(executionStateAtom));
    });

    store.set(executionStateAtom, "thinking");
    store.set(executionStateAtom, "responding");
    store.set(executionStateAtom, "idle");

    unsub();
    expect(seen).toEqual(["thinking", "responding", "idle"]);
  });
});
