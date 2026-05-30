/**
 * AdvancedSearch tests — operator mapping, year extraction, and QueryBuilder chaining.
 */

import "../setup";
import { expect } from "chai";
import { AdvancedSearchManager } from "../../src/core/search/AdvancedSearch";
import type { SearchOperator, SearchCondition } from "../../src/core/search/AdvancedSearch";

describe("AdvancedSearch", () => {
  let mgr: AdvancedSearchManager;

  beforeEach(() => {
    mgr = new AdvancedSearchManager();
  });

  // ── mapOperator ──

  describe("mapOperator", () => {
    const cases: Array<[SearchOperator, string]> = [
      ["is", "is"],
      ["isNot", "isNot"],
      ["contains", "contains"],
      ["doesNotContain", "doesNotContain"],
      ["startsWith", "beginsWith"],
      ["endsWith", "endsWith"],
      ["within", "within"],
      ["before", "before"],
      ["after", "after"],
      ["any", "any"],
      ["all", "all"],
      ["true", "true"],
      ["false", "false"],
    ];

    for (const [input, expected] of cases) {
      it(`should map "${input}" → "${expected}"`, () => {
        expect((mgr as any).mapOperator(input)).to.equal(expected);
      });
    }

    it("should return input unchanged for unknown operator", () => {
      expect((mgr as any).mapOperator("unknown" as SearchOperator)).to.equal("unknown");
    });
  });

  // ── extractYear ──

  describe("extractYear", () => {
    it("should extract year from full ISO date", () => {
      expect((mgr as any).extractYear("2023-05-15")).to.equal("2023");
    });

    it("should extract year from year-only string", () => {
      expect((mgr as any).extractYear("2023")).to.equal("2023");
    });

    it("should extract year from year-month format", () => {
      expect((mgr as any).extractYear("2023-05")).to.equal("2023");
    });

    it("should return undefined for string without 4-digit year", () => {
      expect((mgr as any).extractYear("May 2023")).to.equal("2023");
      expect((mgr as any).extractYear("no-date")).to.be.undefined;
    });

    it("should return undefined for empty string", () => {
      expect((mgr as any).extractYear("")).to.be.undefined;
    });

    it("should extract first 4-digit year when multiple exist", () => {
      // "Published 2019, Reprinted 2023" → first match is 2019
      expect((mgr as any).extractYear("Published 2019, Reprinted 2023")).to.equal("2019");
    });
  });

  // ── buildSearch ──

  describe("buildSearch", () => {
    it("should call addCondition for each condition with mapped operator", () => {
      const addedConditions: Array<[string, string, string]> = [];

      (mgr as any).createSearch = () => ({
        addCondition: (field: string, op: string, val: string) => {
          addedConditions.push([field, op, val]);
        },
      });

      const conditions: SearchCondition[] = [
        { field: "title", operator: "contains", value: "AI" },
        { field: "date", operator: "after", value: "2023-01-01" },
        { field: "tag", operator: "any", value: "ml || deep-learning" },
      ];

      mgr.buildSearch(conditions);

      expect(addedConditions).to.deep.equal([
        ["title", "contains", "AI"],
        ["date", "after", "2023-01-01"],
        ["tag", "any", "ml || deep-learning"],
      ]);
    });

    it("should convert non-string values to string", () => {
      const addedConditions: Array<[string, string, string]> = [];

      (mgr as any).createSearch = () => ({
        addCondition: (field: string, op: string, val: string) => {
          addedConditions.push([field, op, val]);
        },
      });

      const conditions: SearchCondition[] = [
        { field: "collectionID", operator: "is", value: 42 },
        { field: "flag", operator: "true", value: true },
      ];

      mgr.buildSearch(conditions);

      expect(addedConditions[0][2]).to.equal("42");
      expect(addedConditions[1][2]).to.equal("true");
    });
  });

  // ── QueryBuilder chain ──

  describe("QueryBuilder", () => {
    it("should accumulate conditions from chained calls", async () => {
      const captured: SearchCondition[] = [];
      (mgr as any).search = async (conditions: SearchCondition[]) => {
        captured.push(...conditions);
        return [];
      };

      const qb = mgr.query();
      await qb
        .where("title", "contains", "neural networks")
        .hasTag("machine-learning", "AI")
        .withPDF()
        .limit(10)
        .execute();

      expect(captured).to.have.lengthOf(3);
      expect(captured[0]).to.deep.equal({ field: "title", operator: "contains", value: "neural networks" });
      expect(captured[1]).to.deep.equal({ field: "tag", operator: "any", value: "machine-learning || AI" });
      expect(captured[2]).to.deep.equal({ field: "attachmentType", operator: "is", value: "pdf" });
    });

    it("should support hasAllTags with && separator", async () => {
      const captured: SearchCondition[] = [];
      (mgr as any).search = async (conditions: SearchCondition[]) => {
        captured.push(...conditions);
        return [];
      };

      const qb = mgr.query();
      await qb.hasAllTags("must-have", "also-required").execute();

      expect(captured[0].value).to.equal("must-have && also-required");
      expect(captured[0].operator).to.equal("all");
    });

    it("should chain with inCollection and modifiedWithin", async () => {
      const captured: SearchCondition[] = [];
      (mgr as any).search = async (conditions: SearchCondition[]) => {
        captured.push(...conditions);
        return [];
      };

      const qb = mgr.query();
      await qb.inCollection(7).modifiedWithin(30).execute();

      expect(captured).to.have.lengthOf(2);
      expect(captured[0].field).to.equal("collectionID");
      expect(captured[1].field).to.equal("dateModified");
      expect(captured[1].operator).to.equal("after");
    });
  });
});
