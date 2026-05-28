/**
 * UndoStore — unit tests.
 *
 * Pure in-memory data structure. Zero external dependencies.
 */

import { expect } from "chai";
import undoStore from "../../src/core/agent/UndoStore";

function makeEntry(id: string, desc: string) {
  return {
    toolCallId: id,
    toolName: "test-tool",
    description: desc,
    timestamp: Date.now(),
    undoAction: async () => {},
  };
}

describe("UndoStore", () => {
  afterEach(() => {
    // Clean up all test sessions
    undoStore.clear("s1");
    undoStore.clear("s2");
    undoStore.clear("s3");
  });

  it("should push and pop in LIFO order", () => {
    undoStore.push("s1", makeEntry("a", "first"));
    undoStore.push("s1", makeEntry("b", "second"));

    expect(undoStore.pop("s1")!.description).to.equal("second");
    expect(undoStore.pop("s1")!.description).to.equal("first");
  });

  it("should return undefined when popping empty stack", () => {
    expect(undoStore.pop("s1")).to.be.undefined;
  });

  it("should peek without removing", () => {
    undoStore.push("s1", makeEntry("a", "first"));
    undoStore.push("s1", makeEntry("b", "second"));

    expect(undoStore.peek("s1")!.description).to.equal("second");
    expect(undoStore.getDepth("s1")).to.equal(2);
  });

  it("should return undefined when peeking empty stack", () => {
    expect(undoStore.peek("s1")).to.be.undefined;
  });

  it("should evict oldest entries when exceeding MAX_DEPTH=10", () => {
    for (let i = 0; i < 15; i++) {
      undoStore.push("s1", makeEntry(`tc-${i}`, `entry-${i}`));
    }

    expect(undoStore.getDepth("s1")).to.equal(10);
    // Oldest 5 evicted, bottom of stack is entry-5
    const stack = undoStore.getStack("s1");
    expect(stack[0].description).to.equal("entry-5");
    expect(stack[9].description).to.equal("entry-14");
  });

  it("should clear a specific session", () => {
    undoStore.push("s1", makeEntry("a", "entry"));
    undoStore.push("s2", makeEntry("b", "other"));

    undoStore.clear("s1");

    expect(undoStore.getDepth("s1")).to.equal(0);
    expect(undoStore.getDepth("s2")).to.equal(1);
  });

  it("should return empty array for unknown session", () => {
    expect(undoStore.getStack("unknown")).to.deep.equal([]);
    expect(undoStore.getDepth("unknown")).to.equal(0);
  });

  it("should isolate sessions from each other", () => {
    undoStore.push("s1", makeEntry("a", "s1-entry"));
    undoStore.push("s2", makeEntry("b", "s2-entry"));

    expect(undoStore.peek("s1")!.description).to.equal("s1-entry");
    expect(undoStore.peek("s2")!.description).to.equal("s2-entry");

    undoStore.pop("s1");
    expect(undoStore.getDepth("s1")).to.equal(0);
    expect(undoStore.getDepth("s2")).to.equal(1);
  });

  it("should getDepth correctly", () => {
    expect(undoStore.getDepth("s1")).to.equal(0);
    undoStore.push("s1", makeEntry("a", "e1"));
    expect(undoStore.getDepth("s1")).to.equal(1);
    undoStore.push("s1", makeEntry("b", "e2"));
    expect(undoStore.getDepth("s1")).to.equal(2);
    undoStore.pop("s1");
    expect(undoStore.getDepth("s1")).to.equal(1);
  });
});
