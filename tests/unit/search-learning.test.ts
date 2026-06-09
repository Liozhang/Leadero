/**
 * Unit tests for SearchLearning.
 *
 * Tests record/merge logic, effective/ineffective queries, domain extraction,
 * high-quality domain tracking, and discoverFromHighQuality.
 */

import { expect } from "chai";
import sinon from "sinon";
import { SearchLearning } from "../../src/core/search/SearchLearning";
import type { FusionPaper } from "../../src/core/search/SearchPipeline";

describe("SearchLearning", () => {
  let instance: SearchLearning;
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    instance = new SearchLearning();
  });

  afterEach(() => {
    sandbox.restore();
  });

  // Helper: create a FusionPaper with sensible defaults
  function makePaper(overrides: Partial<FusionPaper> & { fusedScore?: number; url?: string } = {}): FusionPaper {
    return {
      title: "Test Paper",
      abstract: "Test abstract",
      url: "https://arxiv.org/abs/2401.0001",
      fusedScore: 75,
      tags: [],
      ...overrides,
    } as FusionPaper;
  }

  // Helper: make N papers with same score
  function makePapers(count: number, score: number = 75, urlPrefix: string = "https://arxiv.org/abs/"): FusionPaper[] {
    return Array.from({ length: count }, (_, i) =>
      makePaper({ fusedScore: score, url: `${urlPrefix}${i}` }),
    );
  }

  // ── recordSearchResult ────────────────────────────────────────

  describe("recordSearchResult", () => {
    it("should record a search result entry", () => {
      const papers = makePapers(3, 80);

      instance.recordSearchResult("machine learning", papers);

      const effective = instance.getEffectiveQueries();
      expect(effective.length).to.be.at.least(1);
      expect(effective[0].query).to.equal("machine learning");
      expect(effective[0].avgScore).to.equal(80);
      expect(effective[0].resultCount).to.equal(3);
    });

    it("should normalize query to lowercase", () => {
      instance.recordSearchResult("Deep Learning", makePapers(3, 85));

      const effective = instance.getEffectiveQueries();
      expect(effective.some(e => e.query === "deep learning")).to.be.true;
    });

    it("should skip empty query", () => {
      instance.recordSearchResult("", [makePaper()]);
      instance.recordSearchResult("  ", [makePaper()]);

      const effective = instance.getEffectiveQueries();
      expect(effective).to.have.length(0);
    });

    it("should skip empty results", () => {
      instance.recordSearchResult("test", []);

      const effective = instance.getEffectiveQueries();
      expect(effective).to.have.length(0);
    });

    it("should merge with existing entry keeping better score", () => {
      instance.recordSearchResult("test query", makePapers(3, 50));
      instance.recordSearchResult("test query", makePapers(3, 90));

      const effective = instance.getEffectiveQueries();
      const entry = effective.find(e => e.query === "test query");
      expect(entry).to.exist;
      expect(entry!.avgScore).to.equal(90);
    });

    it("should keep existing entry if new score is worse", () => {
      instance.recordSearchResult("test query", makePapers(3, 90));
      instance.recordSearchResult("test query", makePapers(3, 40));

      const effective = instance.getEffectiveQueries();
      const entry = effective.find(e => e.query === "test query");
      expect(entry).to.exist;
      expect(entry!.avgScore).to.equal(90);
    });

    it("should extract domains from paper URLs", () => {
      const papers = [
        makePaper({ url: "https://arxiv.org/abs/001", fusedScore: 80 }),
        makePaper({ url: "https://nature.com/articles/002", fusedScore: 80 }),
        makePaper({ url: "https://arxiv.org/abs/003", fusedScore: 80 }),
      ];

      instance.recordSearchResult("test", papers);

      // Verify via getHighQualityDomains since getEffectiveQueries checks resultCount >= 3
      const domains = instance.getHighQualityDomains();
      expect(domains.has("arxiv.org")).to.be.true;
      expect(domains.has("nature.com")).to.be.true;
    });
  });

  // ── getEffectiveQueries ───────────────────────────────────────

  describe("getEffectiveQueries", () => {
    it("should return queries with avgScore >= 60 and resultCount >= 3", () => {
      instance.recordSearchResult("good query", [
        makePaper({ fusedScore: 70 }),
        makePaper({ fusedScore: 80 }),
        makePaper({ fusedScore: 90 }),
      ]);

      const effective = instance.getEffectiveQueries();
      expect(effective.length).to.be.at.least(1);
    });

    it("should not return queries with resultCount < 3", () => {
      instance.recordSearchResult("few results", [
        makePaper({ fusedScore: 90 }),
        makePaper({ fusedScore: 95 }),
      ]);

      const effective = instance.getEffectiveQueries();
      const found = effective.find(e => e.query === "few results");
      expect(found).to.be.undefined;
    });

    it("should sort by avgScore descending", () => {
      instance.recordSearchResult("medium query", makePapers(3, 65));
      instance.recordSearchResult("great query", makePapers(3, 95));

      const effective = instance.getEffectiveQueries();
      expect(effective.length).to.be.at.least(2);
      expect(effective[0].avgScore).to.be.at.least(effective[1].avgScore);
    });

    it("should respect limit parameter", () => {
      for (let i = 0; i < 5; i++) {
        instance.recordSearchResult(`query ${i}`, makePapers(3, 70 + i));
      }

      const effective = instance.getEffectiveQueries(2);
      expect(effective.length).to.be.at.most(2);
    });
  });

  // ── getIneffectiveQueries ─────────────────────────────────────

  describe("getIneffectiveQueries", () => {
    it("should return queries with avgScore < 30", () => {
      instance.recordSearchResult("bad query", [
        makePaper({ fusedScore: 10 }),
        makePaper({ fusedScore: 20 }),
      ]);

      const ineffective = instance.getIneffectiveQueries();
      expect(ineffective).to.include("bad query");
    });

    it("should sort by avgScore ascending (worst first)", () => {
      instance.recordSearchResult("worst query", [makePaper({ fusedScore: 5 })]);
      instance.recordSearchResult("less bad", [makePaper({ fusedScore: 25 })]);

      const ineffective = instance.getIneffectiveQueries();
      expect(ineffective.length).to.be.at.least(2);
      expect(ineffective[0]).to.equal("worst query");
    });
  });

  // ── getHighQualityDomains ─────────────────────────────────────

  describe("getHighQualityDomains", () => {
    it("should return domains from effective queries (avgScore >= 60)", () => {
      instance.recordSearchResult("test", makePapers(3, 80));

      const domains = instance.getHighQualityDomains();
      expect(domains.has("arxiv.org")).to.be.true;
      expect(domains.get("arxiv.org")).to.be.at.least(1);
    });

    it("should not include domains from low-score queries", () => {
      instance.recordSearchResult("bad search", [
        makePaper({ fusedScore: 10, url: "https://lowquality.com/1" }),
      ]);

      const domains = instance.getHighQualityDomains();
      expect(domains.has("lowquality.com")).to.be.false;
    });

    it("should sort domains by frequency descending", () => {
      instance.recordSearchResult("q1", [
        makePaper({ fusedScore: 80, url: "https://arxiv.org/abs/1" }),
        makePaper({ fusedScore: 80, url: "https://arxiv.org/abs/2" }),
        makePaper({ fusedScore: 80, url: "https://arxiv.org/abs/3" }),
      ]);
      instance.recordSearchResult("q2", [
        makePaper({ fusedScore: 85, url: "https://nature.com/art/1" }),
        makePaper({ fusedScore: 85, url: "https://nature.com/art/2" }),
        makePaper({ fusedScore: 85, url: "https://nature.com/art/3" }),
      ]);

      const domains = instance.getHighQualityDomains();
      const entries = Array.from(domains.entries());
      expect(entries.length).to.be.at.least(2);
      expect(entries[0][1]).to.be.at.least(entries[1][1]);
    });

    it("should strip www prefix and normalize domains", () => {
      instance.recordSearchResult("www test", [
        makePaper({ fusedScore: 80, url: "https://www.example.com/paper1" }),
        makePaper({ fusedScore: 80, url: "https://example.com/paper2" }),
        makePaper({ fusedScore: 80, url: "https://www.example.com/paper3" }),
      ]);

      const domains = instance.getHighQualityDomains();
      expect(domains.has("example.com")).to.be.true;
      // getHighQualityDomains counts entries (not papers), so it's 1 for one search entry
      expect(domains.get("example.com")).to.be.at.least(1);
    });

    it("should handle invalid URLs gracefully", () => {
      instance.recordSearchResult("bad urls", [
        makePaper({ fusedScore: 80, url: "not-a-url" }),
        makePaper({ fusedScore: 80, url: "" }),
        makePaper({ fusedScore: 80, url: "https://valid.com/paper" }),
      ]);

      const domains = instance.getHighQualityDomains();
      expect(domains.has("valid.com")).to.be.true;
      expect(domains.size).to.equal(1);
    });
  });

  // ── discoverFromHighQuality ───────────────────────────────────

  describe("discoverFromHighQuality", () => {
    it("should return empty when no high-quality papers (score < 70)", async () => {
      const result = await instance.discoverFromHighQuality(makePapers(3, 50), "test");

      expect(result.newQueries).to.deep.equal([]);
      expect(result.newDomains).to.deep.equal([]);
    });

    it("should return empty when no AI provider available", async () => {
      const result = await instance.discoverFromHighQuality(
        [makePaper({ fusedScore: 80 })],
        "test",
      );

      // In test env, AIProviderRegistry.getProviderForFeature returns undefined
      expect(result.newQueries).to.deep.equal([]);
      expect(result.newDomains).to.deep.equal([]);
    });
  });
});
