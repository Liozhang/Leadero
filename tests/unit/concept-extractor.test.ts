/**
 * ConceptExtractor — unit tests for private parsing/merging/splitting logic.
 *
 * Module exports a singleton instance; private methods accessed via (mod as any).
 */

import { expect } from "chai";
import "../setup";

// Set brain prefs used by parseExtractionResult before importing the module
const ZoteroGlobal = (globalThis as any).Zotero;
ZoteroGlobal.Prefs.set("extensions.zotero.leadero.brain.confidenceThreshold", 0.3);
ZoteroGlobal.Prefs.set("extensions.zotero.leadero.brain.abstractionLevel", "L2");

import conceptExtractor from "../../src/core/brain/ConceptExtractor";
const _ext = conceptExtractor as any;

// Short-hands for private methods
const parse = (raw: string) => _ext.parseExtractionResult(raw);
const merge = (concepts: any[], relations: any[], tokens: number) =>
  _ext.mergeResults(concepts, relations, tokens);
const split = (segments: any[], meta: string, budget: number) =>
  _ext.splitIntoSegments(segments, meta, budget);

describe("ConceptExtractor", () => {
  // ─── parseExtractionResult ──────────────────────────────────────────
  describe("parseExtractionResult", () => {
    it("parses valid JSON with concepts and relations", () => {
      const raw = JSON.stringify({
        concepts: [
          { concept: "Self-Attention", description: "Global dependency modeling", level: "L3", type: "theory", domain: "NLP", confidence: 0.9, keywords: ["attention"] },
        ],
        relations: [
          { sourceConcept: "Self-Attention", targetConcept: "Transformer", relationType: "extends", strength: 0.8 },
        ],
      });

      const result = parse(raw);
      expect(result.concepts).to.have.length(1);
      expect(result.concepts[0].concept).to.equal("Self-Attention");
      expect(result.concepts[0].confidence).to.equal(0.9);
      expect(result.concepts[0].type).to.equal("theory");
      expect(result.relations).to.have.length(0); // target concept not in concept list
    });

    it("extracts JSON from markdown code block", () => {
      const raw = 'Here is the result:\n```json\n{"concepts":[{"concept":"BERT","description":"Pretrained LM","level":"L3","type":"method","domain":"NLP","confidence":0.85,"keywords":["lm"]}],"relations":[]}\n```';

      const result = parse(raw);
      expect(result.concepts).to.have.length(1);
      expect(result.concepts[0].concept).to.equal("BERT");
    });

    it("finds JSON object buried in surrounding text", () => {
      const raw = 'The analysis shows: {"concepts":[{"concept":"CNN","description":"Convolutional network","level":"L2","type":"method","domain":"CV","confidence":0.8,"keywords":["convolution"]}],"relations":[]} end of output.';

      const result = parse(raw);
      expect(result.concepts).to.have.length(1);
      expect(result.concepts[0].concept).to.equal("CNN");
    });

    it("filters concepts below confidence threshold (0.3)", () => {
      const raw = JSON.stringify({
        concepts: [
          { concept: "High", description: "d", level: "L3", type: "theory", domain: "ML", confidence: 0.8, keywords: [] },
          { concept: "Low", description: "d", level: "L3", type: "theory", domain: "ML", confidence: 0.2, keywords: [] },
        ],
        relations: [],
      });

      const result = parse(raw);
      expect(result.concepts).to.have.length(1);
      expect(result.concepts[0].concept).to.equal("High");
    });

    it("accepts all levels L2-L4 with default L2 threshold", () => {
      const raw = JSON.stringify({
        concepts: [
          { concept: "Paradigm", description: "d", level: "L4", type: "theory", domain: "ML", confidence: 0.8, keywords: [] },
          { concept: "Pattern", description: "d", level: "L3", type: "method", domain: "ML", confidence: 0.9, keywords: [] },
          { concept: "Concept", description: "d", level: "L2", type: "fact", domain: "ML", confidence: 0.7, keywords: [] },
        ],
        relations: [],
      });

      const result = parse(raw);
      expect(result.concepts).to.have.length(3);
      const names = result.concepts.map((c: any) => c.concept);
      expect(names).to.include("Paradigm");
      expect(names).to.include("Pattern");
      expect(names).to.include("Concept");
    });

    it("filters L1 concepts when extractL1 is disabled", () => {
      const raw = JSON.stringify({
        concepts: [
          { concept: "Instance", description: "d", level: "L1", type: "method", domain: "ML", confidence: 0.8, keywords: [] },
          { concept: "Concept", description: "d", level: "L2", type: "method", domain: "ML", confidence: 0.9, keywords: [] },
        ],
        relations: [],
      });

      const result = parse(raw);
      expect(result.concepts).to.have.length(1);
      expect(result.concepts[0].concept).to.equal("Concept");
    });

    it("normalizes unknown type to 'method'", () => {
      const raw = JSON.stringify({
        concepts: [
          { concept: "A", description: "d", level: "L3", type: "unknown_type", domain: "D", confidence: 0.8, keywords: [] },
        ],
        relations: [],
      });

      const result = parse(raw);
      expect(result.concepts[0].type).to.equal("method");
    });

    it("returns empty for non-JSON input", () => {
      expect(parse("just plain text")).to.deep.equal({ concepts: [], relations: [] });
      expect(parse("")).to.deep.equal({ concepts: [], relations: [] });
    });

    it("normalizes unknown relationType to related_to", () => {
      const raw = JSON.stringify({
        concepts: [
          { concept: "A", description: "d", level: "L3", type: "theory", domain: "D", confidence: 0.8, keywords: [] },
          { concept: "B", description: "d", level: "L3", type: "method", domain: "D", confidence: 0.8, keywords: [] },
        ],
        relations: [
          { sourceConcept: "A", targetConcept: "B", relationType: "unknown_type", strength: 0.5 },
        ],
      });

      const result = parse(raw);
      expect(result.relations).to.have.length(1);
      expect(result.relations[0].relationType).to.equal("related_to");
    });
  });

  // ─── mergeResults ──────────────────────────────────────────────────
  describe("mergeResults", () => {
    it("deduplicates concepts by name+domain, keeps highest confidence", () => {
      const concepts = [
        { concept: "Transformer", description: "first", level: "L3", type: "theory", domain: "NLP", confidence: 0.6, keywords: [] },
        { concept: "Transformer", description: "second", level: "L3", type: "theory", domain: "NLP", confidence: 0.9, keywords: [] },
        { concept: "Transformer", description: "other domain", level: "L3", type: "theory", domain: "CV", confidence: 0.8, keywords: [] },
      ];

      const result = merge(concepts, [], 0);
      expect(result.concepts).to.have.length(2);
      const nlp = result.concepts.find((c: any) => c.domain === "NLP");
      expect(nlp.confidence).to.equal(0.9);
      expect(nlp.description).to.equal("second");
    });

    it("deduplicates relations by source+target+type, keeps highest strength", () => {
      const concepts = [
        { concept: "A", description: "d", level: "L3", type: "method", domain: "D", confidence: 0.8, keywords: [] },
        { concept: "B", description: "d", level: "L3", type: "method", domain: "D", confidence: 0.8, keywords: [] },
      ];
      const relations = [
        { sourceConcept: "A", targetConcept: "B", relationType: "extends", strength: 0.4 },
        { sourceConcept: "A", targetConcept: "B", relationType: "extends", strength: 0.8 },
      ];

      const result = merge(concepts, relations, 100);
      expect(result.relations).to.have.length(1);
      expect(result.relations[0].strength).to.equal(0.8);
    });

    it("skips relations referencing non-existent concepts", () => {
      const concepts = [
        { concept: "A", description: "d", level: "L3", type: "theory", domain: "D", confidence: 0.8, keywords: [] },
      ];
      const relations = [
        { sourceConcept: "A", targetConcept: "Z", relationType: "uses", strength: 0.5 },
      ];

      const result = merge(concepts, relations, 0);
      expect(result.relations).to.have.length(0);
    });

    it("preserves tokensUsed from input", () => {
      const result = merge([], [], 1234);
      expect(result.tokensUsed).to.equal(1234);
    });
  });

  // ─── splitIntoSegments ──────────────────────────────────────────────
  describe("splitIntoSegments", () => {
    const meta = "Title: Test\nAbstract: Abstract text";

    it("single segment when everything fits", () => {
      const segments = [
        { text: "Content A", charCount: 10, priority: 5 },
        { text: "Content B", charCount: 10, priority: 3 },
      ];

      const result = split(segments, meta, 200);
      expect(result).to.have.length(1);
      expect(result[0]).to.include("Title: Test");
      expect(result[0]).to.include("Content A");
      expect(result[0]).to.include("Content B");
    });

    it("splits into multiple segments when exceeding budget", () => {
      const segments = [
        { text: "A".repeat(100), charCount: 100, priority: 5 },
        { text: "B".repeat(100), charCount: 100, priority: 3 },
      ];

      const result = split(segments, meta, 120);
      expect(result.length).to.be.greaterThan(1);
      // Each segment must include metadata prefix
      for (const seg of result) {
        expect(seg).to.include("Title: Test");
      }
    });

    it("splits oversized single segment into chunks", () => {
      const bigText = "X".repeat(300);
      const segments = [
        { text: bigText, charCount: 300, priority: 5 },
      ];

      const result = split(segments, meta, 150);
      // 300 chars + meta overhead should produce multiple chunks
      expect(result.length).to.be.greaterThan(1);
    });

    it("orders segments by priority (highest first)", () => {
      const segments = [
        { text: "LOW", charCount: 5, priority: 1 },
        { text: "HIGH", charCount: 5, priority: 10 },
        { text: "MED", charCount: 5, priority: 5 },
      ];

      const result = split(segments, meta, 200);
      expect(result).to.have.length(1);
      // Higher priority content should appear first in the segment
      const highIdx = result[0].indexOf("HIGH");
      const medIdx = result[0].indexOf("MED");
      const lowIdx = result[0].indexOf("LOW");
      expect(highIdx).to.be.lessThan(medIdx);
      expect(medIdx).to.be.lessThan(lowIdx);
    });

    it("returns empty when no segments provided", () => {
      const result = split([], meta, 200);
      expect(result).to.have.length(0);
    });
  });
});
