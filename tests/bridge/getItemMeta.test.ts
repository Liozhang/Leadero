/**
 * fetchItemMeta(s) — pure helper contract test
 *
 * Backs the usage.getItemMeta hub RPC (paper-list metadata for the reading
 * breakdown). Injectable Items surface keeps this testable without Zotero,
 * same pattern as getItemInfo.test.ts.
 */
import { describe, it, expect } from "vitest";
import { fetchItemMeta, fetchItemMetas } from "../../src/bridge/itemMeta";

interface FakeItem {
  getDisplayTitle(): string;
  getField(field: string): string;
}

function makeFakeItem(opts: {
  title: string;
  firstCreator: string;
  date: string;
  publicationTitle?: string;
}): FakeItem {
  return {
    getDisplayTitle: () => opts.title,
    getField: (field: string) => {
      if (field === "firstCreator") return opts.firstCreator;
      if (field === "date") return opts.date;
      if (field === "publicationTitle") return opts.publicationTitle ?? "";
      return "";
    },
  };
}

function makeItemsStub(items: Record<number, FakeItem | null>) {
  return {
    getAsync: async (id: number) => items[id] ?? null,
  };
}

describe("fetchItemMeta", () => {
  it("resolves title, firstCreator, year, publicationTitle", async () => {
    const items = makeItemsStub({
      7: makeFakeItem({
        title: "Attention Is All You Need",
        firstCreator: "Vaswani et al.",
        date: "2017-06-12",
        publicationTitle: "NeurIPS",
      }),
    });

    const meta = await fetchItemMeta(7, items);

    expect(meta).toEqual({
      title: "Attention Is All You Need",
      firstCreator: "Vaswani et al.",
      year: "2017",
      publicationTitle: "NeurIPS",
    });
  });

  it("extracts year from parenthesized dates and tolerates missing fields", async () => {
    const items = makeItemsStub({
      1: makeFakeItem({ title: "Untitled", firstCreator: "", date: "(2024)" }),
    });

    const meta = await fetchItemMeta(1, items);

    expect(meta).toEqual({
      title: "Untitled",
      firstCreator: "",
      year: "2024",
      publicationTitle: "",
    });
  });

  it("returns empty year when the date has no 4-digit year", async () => {
    const items = makeItemsStub({
      2: makeFakeItem({ title: "Preprint", firstCreator: "A", date: "n.d." }),
    });

    const meta = await fetchItemMeta(2, items);

    expect(meta?.year).toBe("");
  });

  it("returns null when item does not exist", async () => {
    const items = makeItemsStub({});
    expect(await fetchItemMeta(999, items)).toBeNull();
  });
});

describe("fetchItemMetas", () => {
  it("skips missing items without failing the batch", async () => {
    const items = makeItemsStub({
      1: makeFakeItem({
        title: "A",
        firstCreator: "X",
        date: "2020",
        publicationTitle: "J",
      }),
      // 2 absent, 3 present
      3: makeFakeItem({
        title: "B",
        firstCreator: "Y",
        date: "2021",
        publicationTitle: "",
      }),
    });

    const metas = await fetchItemMetas([1, 2, 3], items);

    expect(Object.keys(metas).sort()).toEqual(["1", "3"]);
    expect(metas[1].title).toBe("A");
    expect(metas[3].year).toBe("2021");
  });

  it("contains per-item throws (deleted/corrupt items are skipped)", async () => {
    const items = {
      getAsync: async (id: number) => {
        if (id === 1) throw new Error("boom");
        return makeFakeItem({ title: "Ok", firstCreator: "Z", date: "2022" });
      },
    };

    const metas = await fetchItemMetas([1, 2], items);

    expect(metas[1]).toBeUndefined();
    expect(metas[2].title).toBe("Ok");
  });

  it("returns empty record for empty ids", async () => {
    const metas = await fetchItemMetas([], makeItemsStub({}));
    expect(metas).toEqual({});
  });
});
