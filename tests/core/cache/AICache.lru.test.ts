/**
 * AICache — O(1) LRU eviction correctness test (P2 optimization).
 *
 * Verifies the doubly-linked-list LRU (replacing the former O(N) full-scan
 * evictOne) evicts in true least-recently-used order. The core get/set/delete
 * logic only touches Zotero.debug in error paths, so we exercise the happy path
 * directly against a fresh AICacheManager instance with the sentinel list wired
 * up (mirroring what initialize() does, minus the Zotero IO).
 */
import { describe, it, expect, beforeEach } from "vitest";
// @ts-expect-error — Zotero is a global in the plugin runtime; stub it for unit tests.
globalThis.Zotero = { debug: () => {} } as any;

import { AICacheManager } from "../../../src/core/cache/AICache";

function freshCache(): AICacheManager {
  const c = new AICacheManager();
  // Wire the LRU sentinel list exactly as initialize() does (head <-> tail),
  // without touching Zotero IO.
  (c as any).lruHead.next = (c as any).lruTail;
  (c as any).lruTail.prev = (c as any).lruHead;
  return c;
}

describe("AICache O(1) LRU eviction", () => {
  let cache: AICacheManager;
  beforeEach(() => {
    cache = freshCache();
  });

  it("evicts the least-recently-used entry (insertion order, no reads)", async () => {
    // Force a tiny capacity so eviction triggers immediately.
    (cache as any).config = {
      maxSize: 1000,
      maxEntries: 3,
      defaultTTL: 24 * 60 * 60 * 1000,
      compressionEnabled: true,
    };
    await cache.set("a", "A");
    await cache.set("b", "B");
    await cache.set("c", "C");
    // Inserting "d" exceeds maxEntries=3 → evict LRU = "a"
    await cache.set("d", "D");

    expect(await cache.get("a")).toBeNull(); // evicted
    expect(await cache.get("b")).not.toBeNull();
    expect(await cache.get("c")).not.toBeNull();
    expect(await cache.get("d")).not.toBeNull();
  });

  it("promotes a read entry to most-recently-used", async () => {
    (cache as any).config = {
      maxSize: 1000,
      maxEntries: 3,
      defaultTTL: 24 * 60 * 60 * 1000,
      compressionEnabled: true,
    };
    await cache.set("a", "A");
    await cache.set("b", "B");
    await cache.set("c", "C");
    // Read "a" → it becomes MRU, so "b" is now the LRU victim.
    await cache.get("a");
    await cache.set("d", "D"); // evicts LRU = "b"

    expect(await cache.get("a")).not.toBeNull(); // promoted, survived
    expect(await cache.get("b")).toBeNull(); // evicted
    expect(await cache.get("c")).not.toBeNull();
    expect(await cache.get("d")).not.toBeNull();
  });

  it("updating an existing key touches (promotes) it without leaking a node", async () => {
    (cache as any).config = {
      maxSize: 1000,
      maxEntries: 3,
      defaultTTL: 24 * 60 * 60 * 1000,
      compressionEnabled: true,
    };
    await cache.set("a", "A");
    await cache.set("b", "B");
    await cache.set("c", "C");
    // Re-set "a" → should promote it (not create a second node).
    await cache.set("a", "A2");
    await cache.set("d", "D"); // evicts LRU = "b"

    expect(await cache.get("a")).toBe("A2"); // updated value, survived
    expect(await cache.get("b")).toBeNull(); // evicted
  });

  it("delete detaches the node so it is never chosen as a victim", async () => {
    (cache as any).config = {
      maxSize: 1000,
      maxEntries: 3,
      defaultTTL: 24 * 60 * 60 * 1000,
      compressionEnabled: true,
    };
    await cache.set("a", "A");
    await cache.set("b", "B");
    await cache.set("c", "C");
    cache.delete("b"); // manual delete
    // Now only a, c in cache. Insert d, e — should not evict a or c
    // (capacity is 3, we deleted one so there's room).
    await cache.set("d", "D");
    expect(await cache.get("a")).not.toBeNull();
    expect(await cache.get("b")).toBeNull(); // was deleted
    expect(await cache.get("c")).not.toBeNull();
    expect(await cache.get("d")).not.toBeNull();
  });

  it("empty-cache eviction is a safe no-op", async () => {
    (cache as any).config = {
      maxSize: 1000,
      maxEntries: 1,
      defaultTTL: 24 * 60 * 60 * 1000,
      compressionEnabled: true,
    };
    // No entries yet; ensureCapacity on an empty cache must not throw.
    await cache.set("x", "X");
    expect(await cache.get("x")).toBe("X");
  });
});
