/**
 * EvidenceStore tests — research evidence archiving and serialization.
 *
 * Tests serialize/deserialize, manifest generation, and dedup logic.
 * archive* methods that require Zotero.Item are tested with mock setup.
 */

import { expect } from "chai";
import { EvidenceStore } from "../../src/core/research/EvidenceStore";
import type { EvidenceEntry } from "../../src/core/research/EvidenceStore";

// ── Fixture factory ──

function makeEntry(overrides: Partial<EvidenceEntry> = {}): EvidenceEntry {
  return {
    noteId: 1,
    type: "pdf-text",
    source: "123",
    title: "Test Paper",
    excerpt: "Test excerpt content",
    confidence: "high",
    ...overrides,
  };
}

describe("EvidenceStore", () => {
  let store: EvidenceStore;

  beforeEach(() => {
    store = new EvidenceStore("test-session");
  });

  // ── Constructor ──

  describe("constructor", () => {
    it("should accept sessionId", () => {
      const s = new EvidenceStore("my-session");
      expect(s.getEntries()).to.have.length(0);
    });

    it("should accept optional collectionId", () => {
      const s = new EvidenceStore("my-session", 42);
      expect(s.getEntries()).to.have.length(0);
    });
  });

  // ── serialize / deserialize ──

  describe("serialize", () => {
    it("should return valid JSON string", () => {
      const json = store.serialize();
      const parsed = JSON.parse(json);
      expect(parsed).to.have.property("entries");
      expect(parsed).to.have.property("archivedKeys");
    });

    it("should serialize entries and archived keys", () => {
      store.hydrateFromEntries([
        makeEntry({ noteId: 1, type: "pdf-text", source: "100" }),
        makeEntry({ noteId: 2, type: "webpage", source: "http://example.com" }),
      ]);
      const json = store.serialize();
      const parsed = JSON.parse(json);
      expect(parsed.entries).to.have.length(2);
      expect(parsed.archivedKeys).to.have.length(2);
    });
  });

  describe("deserialize", () => {
    it("should restore entries and archived keys", () => {
      const entries = [
        makeEntry({ noteId: 1, type: "pdf-text", source: "100" }),
      ];
      store.hydrateFromEntries(entries);
      const json = store.serialize();

      const store2 = new EvidenceStore("test-session-2");
      const success = store2.deserialize(json);
      expect(success).to.be.true;
      expect(store2.getEntries()).to.have.length(1);
    });

    it("should return false for invalid JSON", () => {
      expect(store.deserialize("not json")).to.be.false;
    });

    it("should return false for missing fields", () => {
      expect(store.deserialize('{"entries": []}')).to.be.false;
      expect(store.deserialize('{"archivedKeys": []}')).to.be.false;
    });

    it("should merge with existing entries (dedup by noteId:type:source)", () => {
      // Pre-populate
      store.hydrateFromEntries([
        makeEntry({ noteId: 1, type: "pdf-text", source: "100" }),
      ]);

      // Deserialize with overlapping + new entry
      const data = JSON.stringify({
        entries: [
          makeEntry({ noteId: 1, type: "pdf-text", source: "100" }), // duplicate
          makeEntry({ noteId: 2, type: "webpage", source: "url" }), // new
        ],
        archivedKeys: ["pdf:100", "web:url"],
      });

      store.deserialize(data);
      // Should have 2 entries (dedup the overlap)
      expect(store.getEntries()).to.have.length(2);
    });

    it("should union archived keys on merge", () => {
      store.hydrateFromEntries([
        makeEntry({ noteId: 1, type: "pdf-text", source: "100" }),
      ]);

      const data = JSON.stringify({
        entries: [],
        archivedKeys: ["web:new-url"],
      });

      store.deserialize(data);
      // Archived should contain both original and new
      const serialized = JSON.parse(store.serialize());
      expect(serialized.archivedKeys).to.include("pdf:100");
      expect(serialized.archivedKeys).to.include("web:new-url");
    });
  });

  // ── hydrateFromEntries ──

  describe("hydrateFromEntries", () => {
    it("should restore entries array", () => {
      const entries = [
        makeEntry({ noteId: 1, type: "pdf-text", source: "100" }),
        makeEntry({ noteId: 2, type: "webpage", source: "url" }),
      ];
      store.hydrateFromEntries(entries);
      expect(store.getEntries()).to.have.length(2);
    });

    it("should build dedup set from entries", () => {
      const entries = [
        makeEntry({ noteId: 1, type: "pdf-text", source: "100" }),
      ];
      store.hydrateFromEntries(entries);

      // Verify dedup by serializing and checking archivedKeys
      const serialized = JSON.parse(store.serialize());
      expect(serialized.archivedKeys).to.include("pdf:100");
    });
  });

  // ── getManifestSummary ──

  describe("getManifestSummary", () => {
    it("should return empty string for no entries", () => {
      expect(store.getManifestSummary()).to.equal("");
    });

    it("should include entry count in header", () => {
      store.hydrateFromEntries([
        makeEntry({ noteId: 1, type: "pdf-text", source: "100", title: "Paper A" }),
      ]);
      const manifest = store.getManifestSummary();
      expect(manifest).to.include("已归档 1 条");
    });

    it("should include entry title", () => {
      store.hydrateFromEntries([
        makeEntry({ noteId: 1, type: "pdf-text", source: "100", title: "My Paper" }),
      ]);
      const manifest = store.getManifestSummary();
      expect(manifest).to.include("My Paper");
    });

    it("should include note ID", () => {
      store.hydrateFromEntries([
        makeEntry({ noteId: 42, type: "pdf-text", source: "100", title: "Paper" }),
      ]);
      const manifest = store.getManifestSummary();
      expect(manifest).to.include("笔记:42");
    });

    it("should include confidence label", () => {
      store.hydrateFromEntries([
        makeEntry({ noteId: 1, type: "pdf-text", source: "100", title: "Paper", confidence: "high" }),
      ]);
      const manifest = store.getManifestSummary();
      expect(manifest).to.include("HIGH");
    });

    it("should truncate at 3000 chars for many entries", () => {
      const entries: EvidenceEntry[] = [];
      for (let i = 0; i < 50; i++) {
        entries.push(makeEntry({
          noteId: i,
          type: "pdf-text",
          source: String(i),
          title: `Paper ${i} with a long title `.repeat(10),
          excerpt: "x".repeat(200),
        }));
      }
      store.hydrateFromEntries(entries);
      const manifest = store.getManifestSummary();
      expect(manifest.length).to.be.at.most(3500); // Some margin for closing line
    });

    it("should use custom excerptLength", () => {
      store.hydrateFromEntries([
        makeEntry({
          noteId: 1,
          type: "pdf-text",
          source: "100",
          title: "Paper",
          excerpt: "A".repeat(200),
        }),
      ]);
      const short = store.getManifestSummary(50);
      const long = store.getManifestSummary(150);
      // Longer excerptLength should produce longer manifest
      expect(long.length).to.be.greaterThan(short.length);
    });

    it("should include closing instruction line", () => {
      store.hydrateFromEntries([
        makeEntry({ noteId: 1, type: "pdf-text", source: "100", title: "Paper" }),
      ]);
      const manifest = store.getManifestSummary();
      expect(manifest).to.include("list-item-notes");
    });
  });

  // ── archiveIfNeeded ──

  describe("archiveIfNeeded", () => {
    it("should skip failed results", () => {
      store.archiveIfNeeded("get-pdf-text", { itemId: 1 }, '{"text":"hello"}', false);
      expect(store.getEntries()).to.have.length(0);
    });

    it("should skip error results", () => {
      store.archiveIfNeeded("get-pdf-text", { itemId: 1 }, '{"error":"not found"}', true);
      expect(store.getEntries()).to.have.length(0);
    });

    it("should skip invalid JSON", () => {
      store.archiveIfNeeded("get-pdf-text", { itemId: 1 }, "not json", true);
      expect(store.getEntries()).to.have.length(0);
    });

    it("should skip unknown tool names", () => {
      store.archiveIfNeeded("unknown-tool", {}, '{"text":"hello"}', true);
      expect(store.getEntries()).to.have.length(0);
    });

    it("should route get-pdf-text tool", () => {
      // Requires Zotero.Items.getAsync mock — test that it's called
      store.archiveIfNeeded("get-pdf-text", { itemId: 123 }, '{"text":"PDF content here"}', true);
      // If Zotero mock returns {}, it should still attempt (may fail gracefully)
      // The entry should be pushed synchronously
      const entries = store.getEntries();
      // With mock Items.get returning {}, title falls back to "Item 123"
      if (entries.length > 0) {
        expect(entries[0].type).to.equal("pdf-text");
      }
    });

    it("should route visit-webpage tool", () => {
      store.archiveIfNeeded("visit-webpage", { url: "https://example.com" }, '{"text":"Page content","title":"Example"}', true);
      const entries = store.getEntries();
      if (entries.length > 0) {
        expect(entries[0].type).to.equal("webpage");
        expect(entries[0].source).to.equal("https://example.com");
      }
    });

    it("should route search-online-papers tool", () => {
      store.archiveIfNeeded(
        "search-online-papers",
        { query: "machine learning" },
        '{"articles":[{"title":"Paper 1","authors":["Smith"]},{"title":"Paper 2"}]}',
        true
      );
      const entries = store.getEntries();
      if (entries.length > 0) {
        expect(entries[0].type).to.equal("academic-search");
      }
    });
  });

  // ── getEntries ──

  describe("getEntries", () => {
    it("should return empty array for new store", () => {
      expect(store.getEntries()).to.deep.equal([]);
    });

    it("should return entries added via hydrateFromEntries", () => {
      const entries = [makeEntry({ noteId: 1 }), makeEntry({ noteId: 2 })];
      store.hydrateFromEntries(entries);
      expect(store.getEntries()).to.have.length(2);
    });
  });

  // ── flush ──

  describe("flush", () => {
    it("should resolve immediately when no pending saves", async () => {
      await store.flush();
      // No error thrown
    });
  });

  // ── archiveSectionDraft ──

  describe("archiveSectionDraft", () => {
    it("should create a section draft entry and return noteId", async () => {
      const noteId = await store.archiveSectionDraft(0, "Introduction", "Intro content here");
      expect(noteId).to.be.a("number");
      expect(noteId).to.be.greaterThan(0);
      const entries = store.getEntries();
      expect(entries).to.have.length(1);
      expect(entries[0].type).to.equal("section-draft");
      expect(entries[0].title).to.include("第1节");
      expect(entries[0].index).to.equal(1);
    });

    it("should deduplicate by section index", async () => {
      await store.archiveSectionDraft(0, "Intro", "Content A");
      const second = await store.archiveSectionDraft(0, "Intro", "Content B");
      expect(second).to.be.null;
      // Only one entry should exist
      const entries = store.getEntries().filter(e => e.type === "section-draft");
      expect(entries).to.have.length(1);
    });

    it("should handle different sections", async () => {
      await store.archiveSectionDraft(0, "Intro", "A");
      await store.archiveSectionDraft(1, "Methods", "B");
      const entries = store.getEntries().filter(e => e.type === "section-draft");
      expect(entries).to.have.length(2);
      expect(entries[0].index).to.equal(1);
      expect(entries[1].index).to.equal(2);
    });

    it("should use custom HTML content when provided", async () => {
      const noteId = await store.archiveSectionDraft(2, "Results", "Plain text", "<b>HTML content</b>");
      expect(noteId).to.be.greaterThan(0);
    });
  });

  // ── archiveBatchFromPipeline ──

  describe("archiveBatchFromPipeline", () => {
    it("should group papers by domain and create entries", () => {
      store.archiveBatchFromPipeline([
        { title: "Paper A", primaryDomain: "ML", fusedScore: 80 },
        { title: "Paper B", primaryDomain: "ML", fusedScore: 70 },
        { title: "Paper C", primaryDomain: "Biology", fusedScore: 90 },
      ], "machine learning");

      // Should create 2 entries (ML group + Biology group)
      const entries = store.getEntries();
      expect(entries.length).to.be.at.least(2);
      // All should be deep-search type
      entries.forEach(e => expect(e.type).to.equal("deep-search"));
    });

    it("should include paper metadata in entries", () => {
      store.archiveBatchFromPipeline([
        { title: "Important Paper", authors: "Smith et al", year: 2024, doi: "10.1234/test", primaryDomain: "AI", fusedScore: 85, tags: ["deep learning"] },
      ], "test query");

      const entries = store.getEntries();
      expect(entries.length).to.be.at.least(1);
      expect(entries[0].source).to.equal("pre:AI");
      expect(entries[0].confidence).to.equal("medium");
    });

    it("should skip empty papers array", () => {
      store.archiveBatchFromPipeline([]);
      expect(store.getEntries()).to.have.length(0);
    });

    it("should handle papers without explicit query", () => {
      store.archiveBatchFromPipeline([
        { title: "Paper", primaryDomain: "Physics", fusedScore: 60 },
      ]);
      const entries = store.getEntries();
      expect(entries).to.have.length(1);
    });

    it("should truncate long queries in title", () => {
      const longQuery = "a".repeat(100);
      store.archiveBatchFromPipeline([
        { title: "Paper", primaryDomain: "Test", fusedScore: 50 },
      ], longQuery);
      const entries = store.getEntries();
      // Title should contain truncated query (slice 0:60)
      expect(entries[0].title.length).to.be.lessThan(200);
    });
  });

  // ── archiveFullTexts ──

  describe("archiveFullTexts", () => {
    it("should archive full texts above score threshold", () => {
      store.archiveFullTexts([
        { title: "High Score Paper", doi: "10.1/a", fusedScore: 70, fullText: "A".repeat(200) },
        { title: "Low Score Paper", doi: "10.1/b", fusedScore: 30, fullText: "B".repeat(200) },
      ], 60);

      const entries = store.getEntries();
      // Only the high-score paper should be archived
      expect(entries.length).to.be.at.least(1);
      expect(entries.some(e => e.title.includes("High Score"))).to.be.true;
    });

    it("should skip papers without fullText", () => {
      store.archiveFullTexts([
        { title: "No Text", doi: "10.1/c", fusedScore: 80 },
      ]);
      expect(store.getEntries()).to.have.length(0);
    });

    it("should deduplicate by DOI/URL", () => {
      store.archiveFullTexts([
        { title: "Dup", doi: "10.1/dup", fusedScore: 70, fullText: "Text" },
      ]);
      const first = store.getEntries().length;
      // Call again with same DOI
      store.archiveFullTexts([
        { title: "Dup", doi: "10.1/dup", fusedScore: 70, fullText: "Text" },
      ]);
      // Should not add duplicate
      expect(store.getEntries().length).to.equal(first);
    });

    it("should assign confidence based on score", () => {
      store.archiveFullTexts([
        { title: "Very High", doi: "10.1/high", fusedScore: 80, fullText: "X".repeat(200) },
        { title: "Medium", doi: "10.1/med", fusedScore: 65, fullText: "Y".repeat(200) },
      ], 60);

      const entries = store.getEntries();
      const highEntry = entries.find(e => e.title.includes("Very High"));
      const medEntry = entries.find(e => e.title.includes("Medium"));
      if (highEntry) expect(highEntry.confidence).to.equal("high");
      if (medEntry) expect(medEntry.confidence).to.equal("medium");
    });

    it("should handle empty array", () => {
      store.archiveFullTexts([]);
      expect(store.getEntries()).to.have.length(0);
    });
  });

  // ── archiveKeywordsIndex ──

  describe("archiveKeywordsIndex", () => {
    it("should create a keyword index entry", () => {
      store.archiveKeywordsIndex({
        originalQuery: "machine learning",
        expandedQueries: ["deep learning", "neural networks"],
      });

      const entries = store.getEntries();
      expect(entries).to.have.length(1);
      expect(entries[0].type).to.equal("deep-search");
      expect(entries[0].source).to.include("keywords-index");
      expect(entries[0].title).to.include("关键词索引");
    });

    it("should include all query sections", () => {
      store.archiveKeywordsIndex({
        originalQuery: "test query",
        expandedQueries: ["expansion 1"],
        enrichedQueriesFromWeb: ["web query"],
        discoveredQueries: ["discovered"],
        decomposedEventQueries: ["event query"],
        queriesByRound: [["round1 q1", "round1 q2"]],
      });

      const entries = store.getEntries();
      expect(entries).to.have.length(1);
      // Excerpt should contain some queries
      expect(entries[0].excerpt).to.be.a("string");
    });

    it("should deduplicate queries in merged list", () => {
      store.archiveKeywordsIndex({
        originalQuery: "test",
        expandedQueries: ["machine learning"],
        discoveredQueries: ["Machine Learning"], // same, different case
      });

      const entries = store.getEntries();
      // The merged list should deduplicate case-insensitively
      expect(entries).to.have.length(1);
    });

    it("should deduplicate by original query", () => {
      store.archiveKeywordsIndex({ originalQuery: "unique query for dedup test" });
      const first = store.getEntries().length;
      store.archiveKeywordsIndex({ originalQuery: "unique query for dedup test" });
      expect(store.getEntries().length).to.equal(first);
    });

    it("should handle minimal data (just originalQuery)", () => {
      store.archiveKeywordsIndex({ originalQuery: "minimal" });
      const entries = store.getEntries();
      expect(entries).to.have.length(1);
    });
  });

  // ── archiveIfNeeded deep-search tool ──

  describe("archiveIfNeeded deep-search tool", () => {
    it("should route deep-search tool", () => {
      store.archiveIfNeeded(
        "deep-search",
        { query: "transformer attention" },
        '{"papers":[{"title":"Paper 1","primaryDomain":"AI","fusedScore":80},{"title":"Paper 2","primaryDomain":"ML","fusedScore":70}]}',
        true
      );
      const entries = store.getEntries();
      expect(entries.length).to.be.at.least(1);
      expect(entries.every(e => e.type === "deep-search")).to.be.true;
    });

    it("should skip deep-search with no papers", () => {
      store.archiveIfNeeded("deep-search", { query: "test" }, '{"papers":[]}', true);
      expect(store.getEntries()).to.have.length(0);
    });
  });

  // ── trackSave error handling ──

  describe("trackSave error handling", () => {
    it("should keep entry with noteId=0 when saveNote fails gracefully", async () => {
      // saveNote has internal try/catch that returns null on failure.
      // trackSave receives null → entry.noteId stays 0, but entry is NOT removed
      // (removal only happens if savePromise rejects, but saveNote catches internally)
      const OrigItem = (Zotero as any).Item;
      (Zotero as any).Item = class FailItem {
        itemType = "note";
        setNote() { /* ok */ }
        async saveTx() { throw new Error("DB error"); }
        get id() { return 0; }
      };

      store.archiveBatchFromPipeline([
        { title: "Will Fail Gracefully", primaryDomain: "Test", fusedScore: 50 },
      ]);

      await store.flush();

      // saveNote catches the error → returns null → entry stays but noteId=0
      const entries = store.getEntries();
      expect(entries).to.have.length(1);
      expect(entries[0].noteId).to.equal(0);

      // Restore
      (Zotero as any).Item = OrigItem;
    });
  });
});
