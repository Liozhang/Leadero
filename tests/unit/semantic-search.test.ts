/**
 * SemanticSearch tests — Pure-logic tests for createItemSearchText.
 *
 * scanLibraryForDuplicates requires heavy embedding/DB mocking and is not tested here.
 */

import { expect } from "chai";
import { SemanticSearch } from "../../src/core/search/SemanticSearch";

describe("SemanticSearch", () => {
  // ── createItemSearchText ──

  describe("createItemSearchText", () => {
    it("should combine title, abstract, creators, publication, and tags", () => {
      const item = {
        getDisplayName: () => "Deep Learning for Protein Structure Prediction",
        getField: (name: string) => {
          const fields: Record<string, string> = {
            abstractNote: "We present a novel deep learning approach.",
            publicationTitle: "Nature",
          };
          return fields[name] || "";
        },
        getCreators: () => [
          { firstName: "John", lastName: "Smith" },
          { firstName: "Wei", lastName: "Zhang" },
        ],
        getTags: () => [
          { tag: "deep-learning" },
          { tag: "protein-structure" },
        ],
      };

      const text = new SemanticSearch().createItemSearchText(item as any);

      expect(text).to.include("Deep Learning for Protein Structure Prediction");
      expect(text).to.include("We present a novel deep learning approach.");
      expect(text).to.include("John Smith");
      expect(text).to.include("Wei Zhang");
      expect(text).to.include("Nature");
      expect(text).to.include("deep-learning");
      expect(text).to.include("protein-structure");
    });

    it("should handle item with no abstract", () => {
      const item = {
        getDisplayName: () => "Test Paper",
        getField: (_name: string) => "",
        getCreators: () => [],
        getTags: () => [],
      };

      const text = new SemanticSearch().createItemSearchText(item as any);
      expect(text).to.equal("Test Paper");
    });

    it("should handle item with missing title", () => {
      const item = {
        getDisplayName: () => "",
        getField: (name: string) => {
          if (name === "abstractNote") return "Some abstract text";
          return "";
        },
        getCreators: () => [],
        getTags: () => [],
      };

      const text = new SemanticSearch().createItemSearchText(item as any);
      expect(text).to.include("Some abstract text");
    });

    it("should handle item with no creators", () => {
      const item = {
        getDisplayName: () => "Solo Paper",
        getField: (name: string) => {
          if (name === "abstractNote") return "Abstract only";
          return "";
        },
        getCreators: () => [],
        getTags: () => [{ tag: "test" }],
      };

      const text = new SemanticSearch().createItemSearchText(item as any);
      expect(text).to.include("Solo Paper");
      expect(text).to.include("Abstract only");
      expect(text).to.include("test");
      // Should not include extra spaces or separators from empty creators
    });

    it("should handle item with no tags", () => {
      const item = {
        getDisplayName: () => "Paper Without Tags",
        getField: (_name: string) => "",
        getCreators: () => [{ firstName: "Jane", lastName: "Doe" }],
        getTags: () => [],
      };

      const text = new SemanticSearch().createItemSearchText(item as any);
      expect(text).to.include("Paper Without Tags");
      expect(text).to.include("Jane Doe");
    });

    it("should handle note item with minimal fields", () => {
      const item = {
        getDisplayName: () => "",
        getField: () => "",
        getCreators: () => [],
        getTags: () => [],
      };

      const text = new SemanticSearch().createItemSearchText(item as any);
      expect(text).to.equal("");
    });

    it("should handle creators with only lastName", () => {
      const item = {
        getDisplayName: () => "Paper",
        getField: () => "",
        getCreators: () => [
          { firstName: "", lastName: "Einstein" },
          { firstName: "", lastName: "Newton" },
        ],
        getTags: () => [],
      };

      const text = new SemanticSearch().createItemSearchText(item as any);
      expect(text).to.include("Einstein");
      expect(text).to.include("Newton");
    });

    it("should separate all parts with spaces", () => {
      const item = {
        getDisplayName: () => "Title",
        getField: (name: string) => {
          if (name === "abstractNote") return "Abstract";
          if (name === "publicationTitle") return "Journal";
          return "";
        },
        getCreators: () => [{ firstName: "A", lastName: "B" }],
        getTags: () => [{ tag: "tag1" }],
      };

      const text = new SemanticSearch().createItemSearchText(item as any);
      // All parts should be joined by spaces
      expect(text).to.equal("Title Abstract A B Journal tag1");
    });
  });
});
