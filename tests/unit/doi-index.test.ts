import { expect } from "chai";
import sinon from "sinon";
import doiIndex from "../../src/core/citation/DOIIndex";

// ─── DOIIndex ─────────────────────────────────────────────────────

describe("DOIIndex", () => {
  const sandbox = sinon.createSandbox();
  let mockItems: any[];

  function createMockItem(id: number, opts: Record<string, any> = {}) {
    return {
      id,
      isRegularItem: () => true,
      getField: (field: string) => opts[field] || "",
      ...opts,
    };
  }

  let originalGetAll: any;

  beforeEach(() => {
    mockItems = [
      createMockItem(1, { DOI: "10.1038/NATURE123", title: "Nature Paper Alpha" }),
      createMockItem(2, { DOI: "10.1126/SCIENCE456", title: "Science Paper Beta" }),
      createMockItem(3, { DOI: "", title: "No DOI Paper Gamma" }),
      createMockItem(4, { DOI: "  10.1038/nature123  ", title: "Duplicate DOI" }), // duplicate, different case
    ];
    doiIndex.invalidate();
    // Direct assignment because Zotero.Items may not have getAll in mock
    (Zotero as any).Items.getAll = sandbox.stub().resolves(mockItems);
    (Zotero as any).Libraries = { userLibraryID: 1 };
  });

  afterEach(() => {
    doiIndex.invalidate();
    sandbox.restore();
  });

  it("should build index from Zotero items", async () => {
    await doiIndex.build();
    expect(doiIndex.isBuilt()).to.be.true;
    expect(doiIndex.size()).to.deep.equal({ dois: 2, titles: 4 });
  });

  it("should find by DOI (exact match)", async () => {
    await doiIndex.build();
    expect(doiIndex.findByDOI("10.1038/NATURE123")).to.equal(1);
    expect(doiIndex.findByDOI("10.1126/SCIENCE456")).to.equal(2);
  });

  it("should normalize DOI case", async () => {
    await doiIndex.build();
    expect(doiIndex.findByDOI("10.1038/nature123")).to.equal(1);
  });

  it("should strip doi.org URL prefix", async () => {
    await doiIndex.build();
    expect(doiIndex.findByDOI("https://doi.org/10.1038/NATURE123")).to.equal(1);
  });

  it("should return null for unknown DOI", async () => {
    await doiIndex.build();
    expect(doiIndex.findByDOI("10.9999/UNKNOWN")).to.be.null;
  });

  it("should find by title (exact, case-insensitive)", async () => {
    await doiIndex.build();
    expect(doiIndex.findByTitle("nature paper alpha")).to.equal(1);
    expect(doiIndex.findByTitle("NATURE PAPER ALPHA")).to.equal(1);
  });

  it("should return null for unknown title", async () => {
    await doiIndex.build();
    expect(doiIndex.findByTitle("nonexistent")).to.be.null;
  });

  it("should fuzzy match by title (word overlap)", async () => {
    await doiIndex.build();
    const result = doiIndex.findFuzzyByTitle("nature paper", 0.3);
    expect(result).to.not.be.null;
    expect(result!.itemId).to.equal(1);
    expect(result!.score).to.be.at.least(0.3);
  });

  it("should return null when fuzzy score below threshold", async () => {
    await doiIndex.build();
    const result = doiIndex.findFuzzyByTitle("completely unrelated query", 0.9);
    expect(result).to.be.null;
  });

  it("should not be built before build() is called", () => {
    expect(doiIndex.isBuilt()).to.be.false;
  });

  it("should invalidate and clear index", async () => {
    await doiIndex.build();
    doiIndex.invalidate();
    expect(doiIndex.isBuilt()).to.be.false;
    expect(doiIndex.size()).to.deep.equal({ dois: 0, titles: 0 });
    expect(doiIndex.findByDOI("10.1038/NATURE123")).to.be.null;
  });

  it("should keep first occurrence for duplicate DOIs", async () => {
    await doiIndex.build();
    // Item 4 has same DOI (case-insensitive) as item 1
    expect(doiIndex.findByDOI("10.1038/NATURE123")).to.equal(1);
  });
});
