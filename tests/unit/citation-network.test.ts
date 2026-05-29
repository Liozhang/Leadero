/**
 * CitationNetwork tests — Pure-logic tests for findMetadataRelations.
 *
 * Tests metadata overlap detection (shared-author, shared-tag, same-journal)
 * and the < 2 items guard.
 */

import { expect } from "chai";

// CitationNetwork exports a singleton; we access it through the module
import citationNetwork from "../../src/core/research/CitationNetwork";

// ── Mock item factory with full method support ──

interface RichMockItem {
  id: number;
  itemType: string;
  key: string;
  getField: (name: string) => any;
  isNote: () => boolean;
  isAttachment: () => boolean;
  getCreators: () => any[];
  getTags: () => any[];
}

function makeMockItem(
  id: number,
  fields: Record<string, any> = {},
  creators: any[] = [],
  tags: any[] = [],
): RichMockItem {
  const data: Record<string, any> = {
    id,
    itemType: "journalArticle",
    key: `ITEMKEY${id}`,
    title: "",
    date: "",
    year: "",
    publicationTitle: "",
    ...fields,
  };
  return {
    id,
    itemType: data.itemType,
    key: data.key,
    getField(name: string): any {
      return data[name] ?? "";
    },
    isNote(): boolean {
      return data.itemType === "note";
    },
    isAttachment(): boolean {
      return data.itemType === "attachment";
    },
    getCreators(): any[] {
      return creators;
    },
    getTags(): any[] {
      return tags;
    },
  };
}

// Patch Zotero.Items.get to support our rich mock items
const itemStore = new Map<number, RichMockItem>();

function setRichMockItems(items: RichMockItem[]): void {
  itemStore.clear();
  for (const item of items) itemStore.set(item.id, item);
  // Override Zotero.Items.get for this test file
  (Zotero as any).Items.get = (idOrIds: number | number[]): any => {
    if (Array.isArray(idOrIds)) {
      return idOrIds.map(id => itemStore.get(id) ?? null).filter(Boolean);
    }
    return itemStore.get(idOrIds) ?? null;
  };
}

describe("CitationNetwork", () => {
  beforeEach(() => {
    itemStore.clear();
  });

  // ── findMetadataRelations: guard clauses ──

  describe("findMetadataRelations", () => {
    describe("edge cases", () => {
      it("should return empty for empty array", () => {
        const result = citationNetwork.findMetadataRelations([]);
        expect(result).to.deep.equal([]);
      });

      it("should return empty for single item", () => {
        const result = citationNetwork.findMetadataRelations([1]);
        expect(result).to.deep.equal([]);
      });

      it("should return empty when items not found in Zotero", () => {
        // Set up empty store
        setRichMockItems([]);
        const result = citationNetwork.findMetadataRelations([999, 998]);
        expect(result).to.deep.equal([]);
      });
    });

    describe("shared-author relations", () => {
      it("should detect shared authors between two items", () => {
        setRichMockItems([
          makeMockItem(1, { title: "Paper A" }, [
            { lastName: "Smith", firstName: "John" },
            { lastName: "Zhang", firstName: "Wei" },
          ]),
          makeMockItem(2, { title: "Paper B" }, [
            { lastName: "Smith", firstName: "John" },
            { lastName: "Lee", firstName: "Min" },
          ]),
        ]);

        const result = citationNetwork.findMetadataRelations([1, 2]);
        expect(result).to.have.length(1);
        expect(result[0].relationType).to.equal("shared-author");
        expect(result[0].itemId).to.equal(1);
        expect(result[0].relatedItemId).to.equal(2);
        expect(result[0].score).to.be.greaterThan(0);
      });

      it("should not create relation when no shared authors", () => {
        setRichMockItems([
          makeMockItem(1, { title: "Paper A" }, [
            { lastName: "Smith", firstName: "John" },
          ]),
          makeMockItem(2, { title: "Paper B" }, [
            { lastName: "Lee", firstName: "Min" },
          ]),
        ]);

        const result = citationNetwork.findMetadataRelations([1, 2]);
        expect(result).to.have.length(0);
      });
    });

    describe("shared-tag relations", () => {
      it("should detect shared tags when no shared authors", () => {
        setRichMockItems([
          makeMockItem(1, { title: "Paper A" },
            [{ lastName: "Smith", firstName: "John" }],
            [{ tag: "machine-learning" }, { tag: "NLP" }],
          ),
          makeMockItem(2, { title: "Paper B" },
            [{ lastName: "Lee", firstName: "Min" }],
            [{ tag: "machine-learning" }, { tag: "vision" }],
          ),
        ]);

        const result = citationNetwork.findMetadataRelations([1, 2]);
        expect(result).to.have.length(1);
        expect(result[0].relationType).to.equal("shared-tag");
      });
    });

    describe("same-journal relations", () => {
      it("should detect same journal when no shared authors or tags", () => {
        setRichMockItems([
          makeMockItem(1, { title: "Paper A", publicationTitle: "Nature" },
            [{ lastName: "Smith", firstName: "John" }], [],
          ),
          makeMockItem(2, { title: "Paper B", publicationTitle: "Nature" },
            [{ lastName: "Lee", firstName: "Min" }], [],
          ),
        ]);

        const result = citationNetwork.findMetadataRelations([1, 2]);
        expect(result).to.have.length(1);
        expect(result[0].relationType).to.equal("same-journal");
      });

      it("should not create relation for different journals", () => {
        setRichMockItems([
          makeMockItem(1, { title: "Paper A", publicationTitle: "Nature" },
            [{ lastName: "Smith", firstName: "John" }], [],
          ),
          makeMockItem(2, { title: "Paper B", publicationTitle: "Science" },
            [{ lastName: "Lee", firstName: "Min" }], [],
          ),
        ]);

        const result = citationNetwork.findMetadataRelations([1, 2]);
        expect(result).to.have.length(0);
      });
    });

    describe("multiple items and sorting", () => {
      it("should sort relations by score descending", () => {
        setRichMockItems([
          makeMockItem(1, { title: "Paper A", publicationTitle: "Nature" },
            [{ lastName: "Smith", firstName: "John" }, { lastName: "Zhang", firstName: "Wei" }],
            [],
          ),
          makeMockItem(2, { title: "Paper B", publicationTitle: "Nature" },
            [{ lastName: "Smith", firstName: "John" }],
            [],
          ),
          makeMockItem(3, { title: "Paper C", publicationTitle: "Science" },
            [{ lastName: "Lee", firstName: "Min" }],
            [],
          ),
        ]);

        const result = citationNetwork.findMetadataRelations([1, 2, 3]);
        expect(result.length).to.be.greaterThan(0);
        // Results should be sorted by score descending
        for (let i = 1; i < result.length; i++) {
          expect(result[i - 1].score).to.be.at.least(result[i].score);
        }
      });

      it("should generate pairwise relations for 3 items", () => {
        setRichMockItems([
          makeMockItem(1, { title: "Paper A" },
            [{ lastName: "Smith", firstName: "John" }], [],
          ),
          makeMockItem(2, { title: "Paper B" },
            [{ lastName: "Smith", firstName: "John" }], [],
          ),
          makeMockItem(3, { title: "Paper C" },
            [{ lastName: "Smith", firstName: "John" }], [],
          ),
        ]);

        const result = citationNetwork.findMetadataRelations([1, 2, 3]);
        // 3 pairs from 3 items: C(3,2) = 3
        expect(result).to.have.length(3);
        const pairs = result.map(r => `${r.itemId}-${r.relatedItemId}`).sort();
        expect(pairs).to.include("1-2");
        expect(pairs).to.include("1-3");
        expect(pairs).to.include("2-3");
      });
    });

    describe("score computation", () => {
      it("should cap score at 1.0 for items with many shared attributes", () => {
        const sharedCreators = [
          { lastName: "Smith", firstName: "John" },
          { lastName: "Zhang", firstName: "Wei" },
          { lastName: "Lee", firstName: "Min" },
          { lastName: "Wang", firstName: "Yu" },
        ];
        const sharedTags = [
          { tag: "ml" }, { tag: "nlp" }, { tag: "ai" }, { tag: "deep" },
        ];

        setRichMockItems([
          makeMockItem(1, { title: "Paper A", publicationTitle: "Nature" },
            sharedCreators, sharedTags,
          ),
          makeMockItem(2, { title: "Paper B", publicationTitle: "Nature" },
            sharedCreators, sharedTags,
          ),
        ]);

        const result = citationNetwork.findMetadataRelations([1, 2]);
        expect(result).to.have.length(1);
        expect(result[0].score).to.be.at.most(1);
      });
    });
  });
});
