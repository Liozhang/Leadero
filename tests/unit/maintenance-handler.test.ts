/**
 * Unit tests for maintenance skill handlers.
 *
 * Covers: tagsAnalyze, tagsMerge, libraryGetStats, libraryHealthReport.
 * Tests tag analysis logic (normalization, grouping), merge validation,
 * and library stats by mocking Zotero.DB.queryAsync responses.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import handlers from "../../src/core/skill/builtin/handlers/maintenance";

describe("maintenance handler", () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── tagsAnalyze ──────────────────────────────────────────────

  describe("tagsAnalyze", () => {
    it("should analyze tags and find similar groups", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      let callCount = 0;
      zotero.DB.queryAsync = async (sql: string, _params?: any[]) => {
        callCount++;
        // First call: tag analysis with counts
        if (callCount === 1) {
          return [
            { name: "Machine Learning", count: 10 },
            { name: "machine-learning", count: 5 },
            { name: "Deep Learning", count: 8 },
            { name: "singleton-tag", count: 1 },
            { name: "#FF5733", count: 3 },
            { name: "zotero://report/1", count: 2 },
          ];
        }
        // Second call: orphan tags
        if (callCount === 2) {
          return [{ name: "orphan-tag" }];
        }
        return [];
      };

      const result = await handlers.tagsAnalyze({ includeOrphans: true });

      expect(result.totalTags).to.equal(6);
      expect(result.tags).to.be.an("array");
      expect(result.similarGroups.length).to.be.at.least(1);
      // "Machine Learning" and "machine-learning" should be grouped
      const mlGroup = result.similarGroups.find(
        (g: any) => g.canonical === "Machine Learning" || g.canonical === "machine-learning"
      );
      expect(mlGroup).to.exist;
      expect(mlGroup.variants.length).to.equal(2);

      // Singletons
      expect(result.singletons).to.include("singleton-tag");

      // Noisy
      expect(result.noisy).to.include("#FF5733");
      expect(result.noisy).to.include("zotero://report/1");

      // Orphans
      expect(result.orphans).to.deep.equal(["orphan-tag"]);
      expect(result.orphanCount).to.equal(1);

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should normalize tags correctly", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      zotero.DB.queryAsync = async (sql: string) => {
        if (sql.includes("tags t") && sql.includes("GROUP BY t.name")) {
          return [
            { name: "  machine learning  ", count: 3 },
            { name: "Machine_Learning", count: 2 },
            { name: "machine-learning", count: 1 },
          ];
        }
        return [];
      };

      const result = await handlers.tagsAnalyze({ includeOrphans: false });

      // All three should be grouped as similar
      expect(result.similarGroups.length).to.be.at.least(1);
      const group = result.similarGroups[0];
      expect(group.variants.length).to.equal(3);

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should handle empty tag list", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      zotero.DB.queryAsync = async () => [];

      const result = await handlers.tagsAnalyze({});

      expect(result.totalTags).to.equal(0);
      expect(result.tags).to.deep.equal([]);
      expect(result.similarGroups).to.deep.equal([]);
      expect(result.singletons).to.deep.equal([]);

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should return error on db failure", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      zotero.DB.queryAsync = async () => {
        throw new Error("DB error");
      };

      const result = await handlers.tagsAnalyze({});

      expect(result.error).to.equal("tags-analyze-failed");
      expect(result.message).to.include("DB error");

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should detect noisy patterns: hex colors, zotero URLs, long tags", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      zotero.DB.queryAsync = async (sql: string) => {
        if (sql.includes("tags t") && sql.includes("GROUP BY t.name")) {
          return [
            { name: "#abc123", count: 2 },         // hex color
            { name: "#ABCDEF45", count: 1 },        // longer hex
            { name: "zotero://select/items/123", count: 3 },  // zotero URL
            { name: "a".repeat(60), count: 1 },      // too long (>50)
            { name: "normal-tag", count: 5 },
          ];
        }
        return [];
      };

      const result = await handlers.tagsAnalyze({ includeOrphans: false });

      expect(result.noisy).to.include("#abc123");
      expect(result.noisy).to.include("#ABCDEF45");
      expect(result.noisy).to.include("zotero://select/items/123");
      expect(result.noisy.length).to.equal(4);

      zotero.DB.queryAsync = origQueryAsync;
    });
  });

  // ── tagsMerge ─────────────────────────────────────────────────

  describe("tagsMerge", () => {
    it("should return error for empty sourceTags", async () => {
      const result = await handlers.tagsMerge({
        sourceTags: [],
        targetTag: "merged",
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("non-empty array");
    });

    it("should return error for missing targetTag", async () => {
      const result = await handlers.tagsMerge({
        sourceTags: ["tag1"],
        targetTag: "",
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("targetTag is required");
    });

    it("should filter out source tags that match target (case insensitive)", async () => {
      // All sources match target, so after filtering, none remain
      const result = await handlers.tagsMerge({
        sourceTags: ["machine-learning"],
        targetTag: "machine-learning",
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("same as targetTag");
    });

    it("should return error for too many source tags", async () => {
      const tags = Array.from({ length: 201 }, (_, i) => `tag-${i}`);

      const result = await handlers.tagsMerge({
        sourceTags: tags,
        targetTag: "merged",
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("Too many source tags");
    });

    it("should perform dry-run merge", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      zotero.DB.queryAsync = async (sql: string, _params?: any[]) => {
        if (sql.includes("COUNT(DISTINCT it.itemID)")) {
          return [{ count: 5 }];
        }
        return [];
      };

      const result = await handlers.tagsMerge({
        sourceTags: ["ML", "MachineLearning"],
        targetTag: "Machine Learning",
        dryRun: true,
      });

      expect(result.dryRun).to.be.true;
      expect(result.totalSources).to.equal(2);
      expect(result.merged.length).to.equal(2);
      expect(result.merged[0].sourceTag).to.equal("ML");
      expect(result.merged[0].affectedItems).to.equal(5);
      expect(result.merged[0].targetTag).to.equal("Machine Learning");

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should handle dry-run merge with partial DB failure", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      let callCount = 0;
      zotero.DB.queryAsync = async (sql: string, _params?: any[]) => {
        callCount++;
        if (callCount === 1) return [{ count: 3 }];
        throw new Error("DB error on second call");
      };

      const result = await handlers.tagsMerge({
        sourceTags: ["tag-a", "tag-b"],
        targetTag: "merged",
        dryRun: true,
      });

      expect(result.success).to.be.false;
      expect(result.merged[1].error).to.exist;

      zotero.DB.queryAsync = origQueryAsync;
    });
  });

  // ── libraryGetStats ──────────────────────────────────────────

  describe("libraryGetStats", () => {
    it("should return library statistics", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      let queryIndex = 0;
      const queryResults: any[][] = [
        [{ count: 100 }],                              // total items
        [{ typeName: "journalArticle", count: 60 },     // types
         { typeName: "book", count: 30 },
         { typeName: "conferencePaper", count: 10 }],
        [{ year: 2024, count: 40 },                    // year distribution
         { year: 2023, count: 35 },
         { year: 2022, count: 25 }],
        [{ count: 70 }],                              // DOI
        [{ count: 60 }],                              // abstract
        [{ count: 55 }],                              // PDF
        [{ count: 45 }],                              // collection coverage
        [{ count: 200 }],                             // tag count
        [{ count: 8 }],                               // collection count
        [{ lastName: "Smith", firstName: "John", count: 5 }, // authors
         { lastName: "Lee", firstName: "Alice", count: 3 }],
        [{ journal: "Nature", count: 10 },             // journals
         { journal: "Science", count: 5 }],
      ];

      zotero.DB.queryAsync = async () => {
        return queryResults[queryIndex++] || [];
      };

      const result = await handlers.libraryGetStats({});

      expect(result.totalItems).to.equal(100);
      expect(result.itemsByType).to.be.an("array");
      expect(result.itemsByType.length).to.equal(3);
      expect(result.yearDistribution).to.be.an("array");
      expect(result.metadata).to.have.property("itemsWithDOI", 70);
      expect(result.metadata).to.have.property("itemsWithAbstract", 60);
      expect(result.metadata).to.have.property("itemsWithPDF", 55);
      expect(result.metadata).to.have.property("itemsWithoutDOI", 30);
      expect(result.collectionCoverage.coveragePercent).to.equal(45);
      expect(result.totalTags).to.equal(200);
      expect(result.totalCollections).to.equal(8);
      expect(result.topAuthors).to.be.an("array");
      expect(result.topJournals).to.be.an("array");

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should return error on db failure", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      zotero.DB.queryAsync = async () => {
        throw new Error("connection failed");
      };

      const result = await handlers.libraryGetStats({});

      expect(result.error).to.equal("library-stats-failed");

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should handle zero items gracefully", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      let queryIndex = 0;
      zotero.DB.queryAsync = async () => {
        queryIndex++;
        if (queryIndex === 1) return [{ count: 0 }];
        return [];
      };

      const result = await handlers.libraryGetStats({});

      expect(result.totalItems).to.equal(0);
      expect(result.itemsByType).to.be.an("array");
      expect(result.collectionCoverage.coveragePercent).to.equal(0);

      zotero.DB.queryAsync = origQueryAsync;
    });
  });

  // ── libraryHealthReport ────────────────────────────────────────

  describe("libraryHealthReport", () => {
    it("should return perfect scores for empty library", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      // libraryHealthReport calls this.libraryGetStats() first.
      // libraryGetStats makes many queries. Return 0 for the first query (total items count).
      // All other queries return empty results.
      let callCount = 0;
      zotero.DB.queryAsync = async () => {
        callCount++;
        // First query from libraryGetStats is the total items count
        if (callCount === 1) return [{ count: 0 }];
        return [];
      };

      const result = await handlers.libraryHealthReport({});

      expect(result.scores.overall).to.equal(100);
      expect(result.scores.completeness).to.equal(100);
      expect(result.suggestions[0]).to.include("Your library is empty");

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should compute health scores for non-empty library", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      // Use a single counter-based response that covers all queries
      // from libraryGetStats + tagsAnalyze + health report itself.
      // The handler code is deterministic about query order.
      const responses: any[][] = [
        // libraryGetStats queries (~11)
        [{ count: 50 }],                              // 1: total items
        [{ typeName: "journalArticle", count: 50 }], // 2: types
        [{ year: 2024, count: 50 }],                 // 3: year
        [{ count: 40 }],                              // 4: DOI
        [{ count: 35 }],                              // 5: abstract
        [{ count: 30 }],                              // 6: PDF
        [{ count: 20 }],                              // 7: collection coverage
        [{ count: 100 }],                             // 8: tag count
        [{ count: 5 }],                               // 9: collection count
        [{ lastName: "Smith", firstName: "J", count: 10 }], // 10: authors
        [{ journal: "Nature", count: 10 }],            // 11: journals
        // tagsAnalyze queries (called by healthReport via tagsAnalyze)
        [{ name: "ml", count: 10 },                    // 12: tag analysis
         { name: "ML", count: 5 },
         { name: "singleton", count: 1 }],
        // orphan query (optional, may or may not be called)
        // duplicate check
        [{ normTitle: "test paper", count: 2 }],      // 13 or 14: duplicates
        [{ count: 1 }],                               // 14 or 15: broken attachments
      ];

      let respIndex = 0;
      zotero.DB.queryAsync = async () => {
        const result = responses[respIndex];
        if (result) {
          respIndex++;
          return result;
        }
        return [];
      };

      const result = await handlers.libraryHealthReport({ skipRetraction: true });

      expect(result.scores).to.have.all.keys(
        "completeness", "consistency", "organization", "integrity", "overall"
      );
      // All scores should be 0-100
      for (const key of ["completeness", "consistency", "organization", "integrity", "overall"] as const) {
        expect(result.scores[key]).to.be.at.least(0);
        expect(result.scores[key]).to.be.at.most(100);
      }
      expect(result.suggestions).to.be.an("array");

      zotero.DB.queryAsync = origQueryAsync;
    });

    it("should return error when libraryGetStats fails", async () => {
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;

      zotero.DB.queryAsync = async () => {
        throw new Error("stats failed");
      };

      const result = await handlers.libraryHealthReport({});

      expect(result.error).to.equal("health-report-failed");
      expect(result.message).to.include("stats failed");

      zotero.DB.queryAsync = origQueryAsync;
    });
  });
});
