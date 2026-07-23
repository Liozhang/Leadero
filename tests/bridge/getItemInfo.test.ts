/**
 * fetchItemInfo — pure helper contract test
 *
 * Verifies the helper used by LeaderoAPI.zotero.getItemInfo (which backs
 * useSessionManager.handleCopyMessage's [[itemId:N]] → (Author, Year)
 * resolution). The helper is extracted to src/bridge/itemInfo.ts so it can be
 * tested without importing the full LeaderoAPI (which pulls in Zotero-bound
 * core modules).
 */
import { describe, it, expect } from "vitest";
import { fetchItemInfo } from "../../src/bridge/itemInfo";

interface FakeItem {
  getDisplayTitle(): string;
  getField(field: string): string;
}

function makeFakeItem(opts: {
  title: string;
  firstCreator: string;
  date: string;
}): FakeItem {
  return {
    getDisplayTitle: () => opts.title,
    getField: (field: string) => {
      if (field === "firstCreator") return opts.firstCreator;
      if (field === "date") return opts.date;
      return "";
    },
  };
}

function makeItemsStub(items: Record<number, FakeItem>) {
  return {
    getAsync: async (id: number) => items[id] ?? null,
  };
}

describe("fetchItemInfo", () => {
  it("returns title, firstCreator, and date for an existing item", async () => {
    const items = makeItemsStub({
      123: makeFakeItem({
        title: "Attention Is All You Need",
        firstCreator: "Vaswani et al.",
        date: "2017-06-12",
      }),
    });

    const info = await fetchItemInfo(123, items);

    expect(info).toEqual({
      title: "Attention Is All You Need",
      firstCreator: "Vaswani et al.",
      date: "2017-06-12",
    });
  });

  it("returns null when item does not exist", async () => {
    const items = makeItemsStub({});
    const info = await fetchItemInfo(999, items);
    expect(info).toBeNull();
  });

  it("handles empty field values gracefully", async () => {
    const items = makeItemsStub({
      1: makeFakeItem({ title: "", firstCreator: "", date: "" }),
    });

    const info = await fetchItemInfo(1, items);

    // Empty strings are preserved — caller (handleCopyMessage) falls back to
    // `Item ${id}` when firstCreator/title are both empty.
    expect(info).toEqual({ title: "", firstCreator: "", date: "" });
  });

  it("queries the injected items surface with the given id", async () => {
    let queriedId: number | undefined;
    const items = {
      getAsync: async (id: number) => {
        queriedId = id;
        return makeFakeItem({ title: "T", firstCreator: "A", date: "2020" });
      },
    };

    await fetchItemInfo(42, items);

    expect(queriedId).toBe(42);
  });
});
