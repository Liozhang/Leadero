/**
 * 图谱/Brain 多选筛选的「直接采用」契约锁定（2026-08-25 审计 P0 回归防线）。
 *
 * 背景：@base-ui/react ToggleGroup（multiple）的 onValueChange 传入的是
 * **完整新选中数组**（node_modules/@base-ui/react/toggle-group/ToggleGroup.js：
 * `newGroupValue = groupValue.slice()` 后 push/splice），而非增量事件。
 *
 * 历史 P0：GraphFilterDisplayGroup / GraphFilterScopeGroup / BrainConceptsTab
 * 曾把该数组当增量，对旧状态逐项 toggle 重算——「取消任一项」「清空最后一项」
 * 均产出错误结果或状态卡死。修复后 handler 一律直接采用回调数组作为新真值。
 *
 * 本文件用镜像自 Base UI 源码的发射序列模拟器锁定该语义：任何再引入
 * 「逐项重算」的重构都应先读懂这里的三步推演。
 */
import { describe, it, expect } from "vitest";

/** 镜像 Base UI ToggleGroup multiple 模式的发射行为（仅语义，非实现拷贝）。 */
function emitGroupValue(
  current: string[],
  clicked: string,
  pressed: boolean,
): string[] {
  const next = [...current];
  if (pressed) next.push(clicked);
  else next.splice(next.indexOf(clicked), 1);
  return next;
}

/** 修复后的 handler 形态：直接采用新数组（与三个组件内的单行实现一致）。 */
const adopt = (v: string[]) => v;

/** 被废弃的旧实现形态：对新数组逐项 toggle 重算（保留在此仅作对照演示）。 */
const legacyRecompute = (current: string[], v: string[]) =>
  v.reduce<string[]>((a, val) => {
    return a.includes(val) ? a.filter((x) => x !== val) : [...a, val];
  }, [...current]);

describe("ToggleGroup multiple 发射语义 → 直接采用契约", () => {
  it("加选第二项：完整数组直接可用；逐项重算会丢掉第一项", () => {
    const emitted = emitGroupValue(["method"], "theory", true);
    expect(emitted).toEqual(["method", "theory"]);
    expect(adopt(emitted)).toEqual(["method", "theory"]);
    // 对照：旧实现的错误结果（最后写入胜出，基于过期闭包）
    expect(legacyRecompute(["method"], emitted)).toEqual(["theory"]);
  });

  it("取消一项：直接采用即正确；逐项重算产出错误集合", () => {
    const emitted = emitGroupValue(["a", "b", "c"], "b", false);
    expect(emitted).toEqual(["a", "c"]);
    expect(adopt(emitted)).toEqual(["a", "c"]);
    // 对照：旧实现对剩余项逐项重算的漂移结果（链式 reduce 变体；DisplayGroup
    // 的过期闭包 forEach 变体则产出 ["a","b"]——两种形态都错）
    expect(legacyRecompute(["a", "b", "c"], emitted)).toEqual(["b"]);
  });

  it("清空最后一项：Base UI 发射空数组，直接采用才能清零（旧实现零次迭代卡死）", () => {
    const emitted = emitGroupValue(["method"], "method", false);
    expect(emitted).toEqual([]);
    expect(adopt(emitted)).toEqual([]);
  });
});

describe("GraphFilterScopeGroup.toggleCollection 的 id 映射", () => {
  it("字符串 id 数组经 map(Number) 落为数字数组（collections: number[] 契约）", () => {
    const ids = ["1", "2"];
    expect(ids.map(Number)).toEqual([1, 2]);
  });
});
