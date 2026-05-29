/**
 * PostMessageBridge pure function tests
 *
 * Tests for replaceUndefined, restoreUndefined, and the UNDEFINED_SENTINEL
 * mechanism used to preserve undefined across structured clone.
 */

import { expect } from "chai";
import { restoreUndefined } from "../../src/bridge/PostMessageBridge";

// replaceUndefined is not exported — replicate the sentinel shape for direct testing
const UNDEFINED_SENTINEL = { __leadero_undefined__: true };

function replaceUndefined(obj: any): any {
  if (obj === undefined) return UNDEFINED_SENTINEL;
  if (obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(replaceUndefined);
  const out: any = {};
  for (const k of Object.keys(obj)) {
    out[k] = replaceUndefined(obj[k]);
  }
  return out;
}

// ─── replaceUndefined ────────────────────────────────────────────────

describe("replaceUndefined", () => {
  describe("primitive values", () => {
    it("should return UNDEFINED_SENTINEL for undefined", () => {
      const result = replaceUndefined(undefined);
      expect(result).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result.__leadero_undefined__).to.equal(true);
    });

    it("should return null as-is", () => {
      expect(replaceUndefined(null)).to.equal(null);
    });

    it("should return string as-is", () => {
      expect(replaceUndefined("hello")).to.equal("hello");
    });

    it("should return number as-is", () => {
      expect(replaceUndefined(42)).to.equal(42);
    });

    it("should return boolean as-is", () => {
      expect(replaceUndefined(true)).to.equal(true);
      expect(replaceUndefined(false)).to.equal(false);
    });

    it("should return 0 as-is (not falsy trap)", () => {
      expect(replaceUndefined(0)).to.equal(0);
    });

    it("should return empty string as-is (not falsy trap)", () => {
      expect(replaceUndefined("")).to.equal("");
    });
  });

  describe("nested objects", () => {
    it("should replace undefined value in flat object", () => {
      const obj = { a: 1, b: undefined, c: "hello" };
      const result = replaceUndefined(obj);
      expect(result.a).to.equal(1);
      expect(result.b).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result.c).to.equal("hello");
    });

    it("should replace undefined in deeply nested object", () => {
      const obj = {
        level1: {
          level2: {
            level3: undefined,
            value: "deep",
          },
        },
      };
      const result = replaceUndefined(obj);
      expect(result.level1.level2.level3).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result.level1.level2.value).to.equal("deep");
    });

    it("should handle object with all undefined values", () => {
      const obj = { a: undefined, b: undefined };
      const result = replaceUndefined(obj);
      expect(result.a).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result.b).to.deep.equal(UNDEFINED_SENTINEL);
    });

    it("should handle object with no undefined values", () => {
      const obj = { a: 1, b: "two", c: null };
      const result = replaceUndefined(obj);
      expect(result).to.deep.equal({ a: 1, b: "two", c: null });
    });

    it("should not mutate the original object", () => {
      const obj = { a: undefined, b: 2 };
      const result = replaceUndefined(obj);
      expect(obj.a).to.equal(undefined);
      expect(result.a).to.deep.equal(UNDEFINED_SENTINEL);
    });
  });

  describe("arrays", () => {
    it("should replace undefined elements in array", () => {
      const arr = [1, undefined, "three"];
      const result = replaceUndefined(arr);
      expect(result[0]).to.equal(1);
      expect(result[1]).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result[2]).to.equal("three");
    });

    it("should handle array of all undefined", () => {
      const arr = [undefined, undefined];
      const result = replaceUndefined(arr);
      expect(result[0]).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result[1]).to.deep.equal(UNDEFINED_SENTINEL);
    });

    it("should handle empty array", () => {
      const result = replaceUndefined([]);
      expect(result).to.deep.equal([]);
    });

    it("should handle array with null", () => {
      const arr = [null, undefined];
      const result = replaceUndefined(arr);
      expect(result[0]).to.equal(null);
      expect(result[1]).to.deep.equal(UNDEFINED_SENTINEL);
    });
  });

  describe("mixed structures", () => {
    it("should handle object containing array with undefined", () => {
      const obj = { items: [1, undefined, 3], name: "test" };
      const result = replaceUndefined(obj);
      expect(result.items[1]).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result.items[0]).to.equal(1);
      expect(result.name).to.equal("test");
    });

    it("should handle array of objects with undefined", () => {
      const arr = [{ a: undefined }, { b: 2 }];
      const result = replaceUndefined(arr);
      expect(result[0].a).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result[1].b).to.equal(2);
    });

    it("should handle deeply nested mixed structure", () => {
      const data = {
        users: [
          { name: "Alice", settings: { theme: undefined } },
          { name: "Bob", settings: { theme: "dark" } },
        ],
        meta: undefined,
      };
      const result = replaceUndefined(data);
      expect(result.users[0].settings.theme).to.deep.equal(UNDEFINED_SENTINEL);
      expect(result.users[1].settings.theme).to.equal("dark");
      expect(result.meta).to.deep.equal(UNDEFINED_SENTINEL);
    });
  });
});

// ─── restoreUndefined ────────────────────────────────────────────────

describe("restoreUndefined", () => {
  describe("primitive values", () => {
    it("should pass through string unchanged", () => {
      expect(restoreUndefined("hello")).to.equal("hello");
    });

    it("should pass through number unchanged", () => {
      expect(restoreUndefined(42)).to.equal(42);
    });

    it("should pass through null unchanged", () => {
      expect(restoreUndefined(null)).to.equal(null);
    });

    it("should pass through boolean unchanged", () => {
      expect(restoreUndefined(true)).to.equal(true);
    });
  });

  describe("sentinel restoration", () => {
    it("should restore bare UNDEFINED_SENTINEL to undefined", () => {
      const result = restoreUndefined(UNDEFINED_SENTINEL);
      expect(result).to.equal(undefined);
    });

    it("should restore sentinel in flat object", () => {
      const obj = { a: 1, b: UNDEFINED_SENTINEL };
      const result = restoreUndefined(obj);
      expect(result.a).to.equal(1);
      expect(result.b).to.equal(undefined);
    });

    it("should restore sentinel in nested object", () => {
      const obj = {
        level1: {
          level2: UNDEFINED_SENTINEL,
          value: "kept",
        },
      };
      const result = restoreUndefined(obj);
      expect(result.level1.level2).to.equal(undefined);
      expect(result.level1.value).to.equal("kept");
    });

    it("should restore sentinel in array", () => {
      const arr = [1, UNDEFINED_SENTINEL, 3];
      const result = restoreUndefined(arr);
      expect(result[0]).to.equal(1);
      expect(result[1]).to.equal(undefined);
      expect(result[2]).to.equal(3);
    });

    it("should not treat object with extra keys as sentinel", () => {
      const fake = { __leadero_undefined__: true, extra: "data" };
      const result = restoreUndefined(fake);
      // Object.keys(obj).length === 1 check fails, so it passes through
      expect(result).to.deep.equal(fake);
    });

    it("should not treat object with wrong value as sentinel", () => {
      const fake = { __leadero_undefined__: false };
      const result = restoreUndefined(fake);
      expect(result).to.deep.equal({ __leadero_undefined__: false });
    });
  });

  describe("round-trip with replaceUndefined", () => {
    it("should round-trip undefined", () => {
      const result = restoreUndefined(replaceUndefined(undefined));
      expect(result).to.equal(undefined);
    });

    it("should round-trip null unchanged", () => {
      const result = restoreUndefined(replaceUndefined(null));
      expect(result).to.equal(null);
    });

    it("should round-trip string unchanged", () => {
      const result = restoreUndefined(replaceUndefined("hello"));
      expect(result).to.equal("hello");
    });

    it("should round-trip number unchanged", () => {
      const result = restoreUndefined(replaceUndefined(42));
      expect(result).to.equal(42);
    });

    it("should round-trip object with undefined values", () => {
      const original = { a: 1, b: undefined, c: "hello" };
      const result = restoreUndefined(replaceUndefined(original));
      expect(result.a).to.equal(1);
      expect(result.b).to.equal(undefined);
      expect(result.c).to.equal("hello");
    });

    it("should round-trip nested object with undefined", () => {
      const original = {
        outer: {
          inner: undefined,
          value: "kept",
        },
        top: undefined,
      };
      const result = restoreUndefined(replaceUndefined(original));
      expect(result.outer.inner).to.equal(undefined);
      expect(result.outer.value).to.equal("kept");
      expect(result.top).to.equal(undefined);
    });

    it("should round-trip array with undefined elements", () => {
      const original = [1, undefined, "three", undefined];
      const result = restoreUndefined(replaceUndefined(original));
      expect(result[0]).to.equal(1);
      expect(result[1]).to.equal(undefined);
      expect(result[2]).to.equal("three");
      expect(result[3]).to.equal(undefined);
    });

    it("should round-trip complex mixed structure", () => {
      const original = {
        users: [
          { name: "Alice", age: undefined },
          { name: undefined, age: 30 },
        ],
        count: undefined,
        page: 1,
      };
      const result = restoreUndefined(replaceUndefined(original));
      expect(result.users[0].name).to.equal("Alice");
      expect(result.users[0].age).to.equal(undefined);
      expect(result.users[1].name).to.equal(undefined);
      expect(result.users[1].age).to.equal(30);
      expect(result.count).to.equal(undefined);
      expect(result.page).to.equal(1);
    });

    it("should round-trip empty object", () => {
      const result = restoreUndefined(replaceUndefined({}));
      expect(result).to.deep.equal({});
    });

    it("should round-trip empty array", () => {
      const result = restoreUndefined(replaceUndefined([]));
      expect(result).to.deep.equal([]);
    });
  });
});
