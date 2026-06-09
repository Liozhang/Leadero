/**
 * Zotero API Mock Strategy — demonstrates testing functions that depend on Zotero APIs.
 *
 * Strategy: Override Zotero.Items.getAsync and Zotero.HTTP.request in beforeEach
 * to return controlled test data, then call the function under test normally.
 *
 * This file tests:
 * - paper-scorer: heuristicScorePaper (needs Zotero.Items.getAsync + HTTP)
 * - paper-scorer: scoreRelevance keyword fallback (needs Zotero.Items.getAsync)
 */

import { expect } from "chai";
import {
  heuristicScorePaper,
  scoreRelevance,
} from "../../src/core/skill/builtin/atomic/paper-scorer";
import { DOMAIN_AUTHORITY } from "../../src/core/search/scoring/search-result-scorer";

// ── Mock factory: create a Zotero item-like object ──

function makeMockItem(overrides: {
  id?: number;
  itemType?: string;
  DOI?: string;
  title?: string;
  abstractNote?: string;
  date?: string;
  firstCreator?: string;
}) {
  const fields: Record<string, string> = {};
  if (overrides.DOI) fields["DOI"] = overrides.DOI;
  if (overrides.title) fields["title"] = overrides.title;
  if (overrides.abstractNote) fields["abstractNote"] = overrides.abstractNote;
  if (overrides.date) fields["date"] = overrides.date;
  if (overrides.firstCreator) fields["firstCreator"] = overrides.firstCreator;

  return {
    id: overrides.id || 1,
    itemType: overrides.itemType || "journalArticle",
    getField(name: string) { return fields[name] || ""; },
  };
}

// ── Mock factory: HTTP response ──

function makeHTTPResponse(data: any, status = 200) {
  return {
    status,
    responseText: JSON.stringify(data),
  };
}

describe("Zotero API Mock Strategy", () => {
  let origGetAsync: any;
  let origHTTPRequest: any;

  before(() => {
    origGetAsync = Zotero.Items.getAsync;
    origHTTPRequest = Zotero.HTTP.request;
  });

  after(() => {
    Zotero.Items.getAsync = origGetAsync;
    Zotero.HTTP.request = origHTTPRequest;
  });

  // ═══════════════════════════════════════════════════════
  // heuristicScorePaper — 6-factor weighted scoring
  // ═══════════════════════════════════════════════════════

  describe("heuristicScorePaper (with Zotero API mock)", () => {
    beforeEach(() => {
      // Default mock: return a basic item for any ID
      Zotero.Items.getAsync = async (id: number) => makeMockItem({
        id,
        itemType: "journalArticle",
        DOI: "",
        title: "Test Paper Title",
        abstractNote: "A".repeat(300), // 300 chars → good abstract score
        date: "2025",
      });

      // Default mock: HTTP returns empty (no external API data)
      Zotero.HTTP.request = async () => makeHTTPResponse({}, 404);
    });

    it("should return a valid PaperScore structure", async () => {
      const score = await heuristicScorePaper(1);
      expect(score).to.have.property("itemId", 1);
      expect(score).to.have.property("overall").that.is.a("number");
      expect(score.overall).to.be.at.least(0).and.at.most(100);
      expect(score).to.have.property("factors").that.is.an("array");
      expect(score).to.have.property("method", "heuristic");
      expect(score).to.have.property("dimensions");
    });

    it("should have 6 scoring factors", async () => {
      const score = await heuristicScorePaper(1);
      expect(score.factors).to.have.length(6);
      const names = score.factors.map(f => f.name);
      expect(names).to.include("Citation Count");
      expect(names).to.include("Recency");
      expect(names).to.include("Venue Type");
      expect(names).to.include("Abstract Detail");
      expect(names).to.include("Open Access");
      expect(names).to.include("Journal Impact");
    });

    it("should throw when item not found", async () => {
      Zotero.Items.getAsync = async () => null;
      try {
        await heuristicScorePaper(999);
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should score recent paper higher than old one", async () => {
      Zotero.Items.getAsync = async (id: number) => makeMockItem({
        id, date: id === 1 ? "2026" : "1990",
      });

      const recent = await heuristicScorePaper(1);
      const old = await heuristicScorePaper(2);

      // Recency factor should differ
      const recentRecency = recent.factors.find(f => f.name === "Recency")!;
      const oldRecency = old.factors.find(f => f.name === "Recency")!;
      expect(recentRecency.score).to.be.greaterThan(oldRecency.score);
    });

    it("should score journal article higher venue than preprint", async () => {
      Zotero.Items.getAsync = async (id: number) => makeMockItem({
        id, itemType: id === 1 ? "journalArticle" : "preprint",
      });

      const journal = await heuristicScorePaper(1);
      const preprint = await heuristicScorePaper(2);

      const journalVenue = journal.factors.find(f => f.name === "Venue Type")!;
      const preprintVenue = preprint.factors.find(f => f.name === "Venue Type")!;
      expect(journalVenue.score).to.be.greaterThan(preprintVenue.score);
    });

    it("should use citation data from Semantic Scholar when available", async () => {
      Zotero.Items.getAsync = async () => makeMockItem({ DOI: "10.1234/test" });
      // Mock S2 API to return citation data
      Zotero.HTTP.request = async (method: string, url: string) => {
        if (url.includes("semanticscholar")) {
          return makeHTTPResponse({ citationCount: 500, openAccessPdf: { url: "https://example.com" } });
        }
        return makeHTTPResponse({}, 404);
      };

      const score = await heuristicScorePaper(1);
      const citationFactor = score.factors.find(f => f.name === "Citation Count")!;
      expect(citationFactor.score).to.be.greaterThan(0);
      const oaFactor = score.factors.find(f => f.name === "Open Access")!;
      expect(oaFactor.score).to.equal(100);
    });

    it("should use OpenAlex journal citations when available", async () => {
      Zotero.Items.getAsync = async () => makeMockItem({ DOI: "10.1234/test2" });
      Zotero.HTTP.request = async (method: string, url: string) => {
        if (url.includes("openalex")) {
          return makeHTTPResponse({
            primary_location: { source: { cited_by_count: 50000 } },
          });
        }
        return makeHTTPResponse({}, 404);
      };

      const score = await heuristicScorePaper(1);
      const impactFactor = score.factors.find(f => f.name === "Journal Impact")!;
      expect(impactFactor.score).to.be.greaterThan(0);
      expect(impactFactor.note).to.include("50000");
    });

    it("should score each factor within valid range [0, 100]", async () => {
      const score = await heuristicScorePaper(1);
      for (const factor of score.factors) {
        expect(factor.score).to.be.at.least(0).and.at.most(100);
        expect(factor.weight).to.be.at.least(0).and.at.most(1);
        expect(factor.contribution).to.be.closeTo(factor.score * factor.weight, 0.01);
      }
    });
  });

  // ═══════════════════════════════════════════════════════
  // scoreRelevance — keyword fallback
  // ═══════════════════════════════════════════════════════

  describe("scoreRelevance (keyword fallback)", () => {
    beforeEach(() => {
      Zotero.Items.getAsync = async (id: number) => makeMockItem({
        id,
        title: "Deep Learning for Protein Structure Prediction",
        abstractNote: "We propose a novel transformer-based approach for predicting protein 3D structures.",
      });
    });

    it("should return score and method for matching query", async () => {
      const result = await scoreRelevance(1, "protein structure prediction", false);
      expect(result).to.have.property("score").that.is.a("number");
      expect(result).to.have.property("method", "keyword");
      expect(result.score).to.be.greaterThan(0);
    });

    it("should return low score for unrelated query", async () => {
      const result = await scoreRelevance(1, "quantum computing entanglement", false);
      expect(result.score).to.be.lessThan(30);
    });

    it("should return 0 for missing item", async () => {
      Zotero.Items.getAsync = async () => null;
      const result = await scoreRelevance(999, "test query", false);
      expect(result.score).to.equal(0);
      expect(result.method).to.equal("keyword");
    });

    it("should use keyword method when useEmbeddings is false", async () => {
      const result = await scoreRelevance(1, "deep learning", false);
      expect(result.method).to.equal("keyword");
    });

    it("should fall back to keyword when embeddings fail", async () => {
      // useEmbeddings=true but import will fail in test env
      const result = await scoreRelevance(1, "protein structure", true);
      expect(result.method).to.equal("keyword");
      expect(result.score).to.be.greaterThan(0);
    });

    it("should match partial words (>2 chars only)", async () => {
      // "DL" is only 2 chars, should be filtered out
      const result = await scoreRelevance(1, "DL protein structure", false);
      // Should still match "protein" and "structure"
      expect(result.score).to.be.greaterThan(0);
    });
  });

  // ═══════════════════════════════════════════════════════
  // DOMAIN_AUTHORITY constant
  // ═══════════════════════════════════════════════════════

  describe("DOMAIN_AUTHORITY", () => {
    it("should have expected top domains", () => {
      expect(DOMAIN_AUTHORITY["nature.com"]).to.equal(10);
      expect(DOMAIN_AUTHORITY["science.org"]).to.equal(10);
      expect(DOMAIN_AUTHORITY["arxiv.org"]).to.equal(5);
      expect(DOMAIN_AUTHORITY["github.com"]).to.equal(4);
    });

    it("should have values between 1 and 10", () => {
      for (const [domain, score] of Object.entries(DOMAIN_AUTHORITY)) {
        expect(score).to.be.at.least(1).and.at.most(10);
      }
    });

    it("should include spider_article integration domains", () => {
      expect(DOMAIN_AUTHORITY).to.have.property("pmc.ncbi.nlm.nih.gov");
      expect(DOMAIN_AUTHORITY).to.have.property("medrxiv.org");
      expect(DOMAIN_AUTHORITY).to.have.property("paperswithcode.com");
    });
  });
});
