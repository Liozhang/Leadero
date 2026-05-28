import { expect } from "chai";

// ========== Mock Data (module-level, shared across tests) ==========

const mockDirCreated: string[] = [];
const mockFiles = new Map<string, string>();
const mockPrefs = new Map<string, string>();

function setupZoteroMock(): void {
  mockPrefs.set("dict.selection", JSON.stringify({
    enabled: ["builtin-academic-cn", "builtin-academic-en"],
    customWords: [],
    imported: [],
  }));

  // Patch only the properties we need — do NOT replace the entire Zotero object.
  // Replacing it breaks other test files that depend on setup.ts's global mock.
  const z = (globalThis as any).Zotero;
  z.PathUtils = {
    join: (...parts: string[]) => parts.join("/"),
  };
  z.DataDirectory = { dir: "/tmp/test-leadero" };
  z.Prefs = {
    get: (key: string) => {
      const shortKey = key.replace("extensions.leadero.", "");
      return mockPrefs.get(shortKey);
    },
    set: (key: string, value: any) => {
      const shortKey = key.replace("extensions.leadero.", "");
      mockPrefs.set(shortKey, value);
    },
    clear: () => {},
  };
  z.File = {
    exists: (path: string) => mockFiles.has(path),
    pathToFile: (path: string) => ({
      exists: () => mockFiles.has(path),
      create: () => { mockDirCreated.push(path); },
      remove: () => { mockFiles.delete(path); },
    }),
    getContentsAsync: async (path: string) => mockFiles.get(path) || "",
    putContentsAsync: async (path: string, content: string) => {
      mockFiles.set(path, content);
    },
  };
  z.HTTP = {
    request: async () => ({ status: 200, responseText: "" }),
  };
}

// ========== Imports ==========

// Save original Zotero.HTTP before any mock overwrites it
const _origHTTP = (globalThis as any).Zotero?.HTTP;

import * as DictionaryManagerMod from "../../src/core/research/DictionaryManager";
const dm = DictionaryManagerMod.default;
const { BUILTIN_CN_WORDS } = DictionaryManagerMod;
import * as ResearchGraphTrackerMod from "../../src/core/research/ResearchGraphTracker";
const { extractTerms, __setSegmentationCache, __resetModuleState } = ResearchGraphTrackerMod;
const researchGraphTracker = ResearchGraphTrackerMod.default;

// ========== Tests ==========

describe("DictionaryManager", () => {
  beforeEach(() => {
    setupZoteroMock();
    mockDirCreated.length = 0;
    mockFiles.clear();
    (dm as any).cachedDict = null;
    (dm as any).cacheValid = false;
    (dm as any).dictDir = "";
    __resetModuleState();
    researchGraphTracker.reset();
  });

  afterEach(() => {
    // Restore original Zotero.HTTP to avoid polluting other test files
    const z = (globalThis as any).Zotero;
    if (z && _origHTTP) { z.HTTP = _origHTTP; }
  });

  // ==================== 1. parseDictTextContent ====================
  describe("parseDictTextContent", () => {
    it("should parse tab-separated format", () => {
      const result = (dm as any).parseDictTextContent("深度学习\t3\tn", "tab");
      expect(result).to.be.instanceOf(Set);
      expect(result.has("深度学习")).to.be.true;
    });

    it("should parse space-separated format", () => {
      const result = (dm as any).parseDictTextContent("深度学习 3 n", "space");
      expect(result.has("深度学习")).to.be.true;
    });

    it("should parse newline format", () => {
      const result = (dm as any).parseDictTextContent("深度学习\n自然语言", "newline");
      expect(result.has("深度学习")).to.be.true;
      expect(result.has("自然语言")).to.be.true;
    });

    it("should filter out short words (< 2 chars)", () => {
      const result = (dm as any).parseDictTextContent("a\nbc\ndef", "newline");
      expect(result.has("a")).to.be.false;
      expect(result.has("bc")).to.be.true;
      expect(result.has("def")).to.be.true;
    });

    it("should skip comment lines", () => {
      const result = (dm as any).parseDictTextContent("# comment\n深度学习", "newline");
      expect(result.has("# comment")).to.be.false;
      expect(result.has("深度学习")).to.be.true;
    });

    it("should return empty set for empty content", () => {
      const result = (dm as any).parseDictTextContent("", "newline");
      expect(result.size).to.equal(0);
    });

    it("should handle mixed blank lines", () => {
      const result = (dm as any).parseDictTextContent("深度学习\n\n\n自然语言", "newline");
      expect(result.has("深度学习")).to.be.true;
      expect(result.has("自然语言")).to.be.true;
      expect(result.size).to.equal(2);
    });
  });

  // ==================== 2. parseTokenizerJson ====================
  describe("parseTokenizerJson", () => {
    it("should extract CJK tokens with SentencePiece prefix", () => {
      const data = { model: { vocab: { "▁深度学习": 100, "▁自然语言处理": 200 } } };
      const result = (dm as any).parseTokenizerJson(JSON.stringify(data));
      expect(result.has("深度学习")).to.be.true;
      expect(result.has("自然语言处理")).to.be.true;
    });

    it("should clean Ġ prefix (LLaMA style)", () => {
      const data = { model: { vocab: { "Ġdeep learning": 300, "Ġprotein structure": 400 } } };
      const result = (dm as any).parseTokenizerJson(JSON.stringify(data));
      expect(result.has("deep learning")).to.be.true;
      expect(result.has("protein structure")).to.be.true;
    });

    it("should filter out short tokens (< 2 chars) and single English words", () => {
      // ▁a → "a" (1 char, filtered); ▁ab → "ab" (single English word, not CJK/multi-word, filtered)
      const data = { model: { vocab: { "▁a": 1, "▁ab": 2 } } };
      const result = (dm as any).parseTokenizerJson(JSON.stringify(data));
      expect(result.has("a")).to.be.false;
      expect(result.has("ab")).to.be.false;
    });

    it("should extract English multi-word tokens", () => {
      const data = {
        model: { vocab: { "▁drug discovery": 500, "▁clinical trial": 600, "▁hello": 700 } },
      };
      const result = (dm as any).parseTokenizerJson(JSON.stringify(data));
      expect(result.has("drug discovery")).to.be.true;
      expect(result.has("clinical trial")).to.be.true;
      expect(result.has("hello")).to.be.false;
    });

    it("should return empty set for invalid JSON", () => {
      const result = (dm as any).parseTokenizerJson("not json");
      expect(result.size).to.equal(0);
    });

    it("should return empty set when vocab is missing", () => {
      const result = (dm as any).parseTokenizerJson('{"model": {}}');
      expect(result.size).to.equal(0);
    });
  });

  // ==================== 3. detectFormat ====================
  describe("detectFormat", () => {
    it("should detect tab format", () => {
      expect((dm as any).detectFormat("深度学习\t3\tn\n自然语言\t5\tn")).to.equal("tab");
    });

    it("should detect space format", () => {
      expect((dm as any).detectFormat("深度学习 3 n\n自然语言 5 n")).to.equal("space");
    });

    it("should detect newline format", () => {
      expect((dm as any).detectFormat("深度学习\n自然语言\n蛋白质")).to.equal("newline");
    });

    it("should default to newline for empty content", () => {
      expect((dm as any).detectFormat("")).to.equal("newline");
    });
  });

  // ==================== 4. DictionaryManager Core Methods ====================
  describe("Core methods", () => {
    it("should initialize and create dictionary directory", async () => {
      await dm.initialize();
      expect((dm as any).dictDir).to.equal("/tmp/test-leadero/leadero/dictionaries");
      expect(mockDirCreated.length).to.be.greaterThan(0);
    });

    it("should always report built-in dictionaries as installed", () => {
      expect(dm.isInstalled("builtin-academic-cn")).to.be.true;
      expect(dm.isInstalled("builtin-academic-en")).to.be.true;
    });

    it("should return word count for built-in dictionaries", async () => {
      const count = await dm.getWordCount("builtin-academic-cn");
      expect(count).to.be.greaterThan(100);
      expect(count).to.equal(BUILTIN_CN_WORDS.size);
    });

    it("should set custom words and filter short ones", () => {
      dm.setCustomWords(["量子计算", "a", "纳米材料"]);
      const words = dm.getCustomWords();
      expect(words).to.include("量子计算");
      expect(words).to.include("纳米材料");
      expect(words).to.not.include("a");
    });

    it("should toggle dictionary enabled state", () => {
      expect(dm.isEnabled("builtin-academic-cn")).to.be.true;
      dm.toggleDict("builtin-academic-cn", false);
      expect(dm.isEnabled("builtin-academic-cn")).to.be.false;
      dm.toggleDict("builtin-academic-cn", true);
      expect(dm.isEnabled("builtin-academic-cn")).to.be.true;
    });

    it("should include custom words in segmentation set", async () => {
      dm.setCustomWords(["量子计算"]);
      (dm as any).cacheValid = false;
      const { dict } = await dm.getSegmentationSet();
      expect(dict.has("量子计算")).to.be.true;
    });

    it("should report uninstalled dictionaries as not installed", async () => {
      await dm.initialize();
      expect(dm.isInstalled("thuocl-medicine")).to.be.false;
    });

    it("should report installed dictionaries", async () => {
      await dm.initialize();
      const dictPath = "/tmp/test-leadero/leadero/dictionaries/thuocl-medicine.txt";
      mockFiles.set(dictPath, "蛋白质\t100\tn");
      expect(dm.isInstalled("thuocl-medicine")).to.be.true;
    });

    it("should get word count from installed dictionary", async () => {
      await dm.initialize();
      const dictPath = "/tmp/test-leadero/leadero/dictionaries/thuocl-medicine.txt";
      mockFiles.set(dictPath, "蛋白质\t100\tn\n基因\t50\tn\n药物\t80\tn");
      const count = await dm.getWordCount("thuocl-medicine");
      expect(count).to.equal(3);
    });

    it("should return 0 for uninstalled dictionary word count", async () => {
      await dm.initialize();
      const count = await dm.getWordCount("thuocl-chemistry");
      expect(count).to.equal(0);
    });
  });
});

// ==================== ResearchGraphTracker Tests ====================

describe("ResearchGraphTracker — Biomedical", () => {
  beforeEach(async () => {
    setupZoteroMock();
    mockFiles.clear();
    (dm as any).cachedDict = null;
    (dm as any).cacheValid = false;
    (dm as any).dictDir = "";
    __resetModuleState();
    researchGraphTracker.reset();

    // Load built-in dict into cache
    const { dict, maxLen } = await dm.getSegmentationSet();
    __setSegmentationCache(dict, maxLen, dm.getEnglishCompounds());
  });

  afterEach(() => {
    __resetModuleState();
    researchGraphTracker.reset();
    // Restore original Zotero.HTTP to avoid polluting other test files
    const z = (globalThis as any).Zotero;
    if (z && _origHTTP) { z.HTTP = _origHTTP; }
  });

  // ==================== 5. segmentCJK — Biomedical ====================
  describe("segmentCJK (via extractTerms)", () => {
    it("should segment 生物信息学", () => {
      expect(extractTerms("生物信息学方法")).to.include("生物信息学");
    });

    it("should segment 蛋白质结构", () => {
      expect(extractTerms("蛋白质结构预测")).to.include("蛋白质结构");
    });

    it("should segment 基因组学", () => {
      expect(extractTerms("基因组学分析")).to.include("基因组学");
    });

    it("should segment 药物发现", () => {
      expect(extractTerms("药物发现平台")).to.include("药物发现");
    });

    it("should segment 临床研究", () => {
      expect(extractTerms("临床研究结果")).to.include("临床研究");
    });

    it("should segment 流行病学", () => {
      expect(extractTerms("流行病学调查")).to.include("流行病学");
    });

    it("should split non-dict biomedical words by delimiters", () => {
      const terms = extractTerms("基于基因的方法");
      expect(terms).to.include("基因");
    });

    it("should use longest match for biomedical terms", () => {
      expect(extractTerms("蛋白质结构预测技术")).to.include("蛋白质结构");
    });

    it("should segment multiple biomedical terms in sequence", () => {
      const terms = extractTerms("生物信息学和基因组学");
      expect(terms).to.include("生物信息学");
      expect(terms).to.include("基因组学");
    });

    it("should not crash with null dictionary", () => {
      __setSegmentationCache(null, 4, null);
      const terms = extractTerms("蛋白质结构");
      expect(Array.isArray(terms)).to.be.true;
    });

    it("should segment with extended THUOCL-style medical vocabulary", () => {
      const extendedDict = new Set(BUILTIN_CN_WORDS);
      extendedDict.add("靶向治疗");
      extendedDict.add("免疫检查点");
      extendedDict.add("肿瘤免疫");
      extendedDict.add("细胞凋亡");
      extendedDict.add("基因突变");
      // maxLen must accommodate the longest term (免疫检查点 = 5 chars)
      __setSegmentationCache(extendedDict, 5, dm.getEnglishCompounds());

      const terms = extractTerms("靶向治疗和免疫检查点");
      expect(terms).to.include("靶向治疗");
      expect(terms).to.include("免疫检查点");
    });

    it("should segment 细胞凋亡 with extended vocabulary", () => {
      const extendedDict = new Set(BUILTIN_CN_WORDS);
      extendedDict.add("细胞凋亡");
      __setSegmentationCache(extendedDict, 4, dm.getEnglishCompounds());

      expect(extractTerms("细胞凋亡机制研究")).to.include("细胞凋亡");
    });

    it("should segment 基因突变 with extended vocabulary", () => {
      const extendedDict = new Set(BUILTIN_CN_WORDS);
      extendedDict.add("基因突变");
      __setSegmentationCache(extendedDict, 4, dm.getEnglishCompounds());

      expect(extractTerms("基因突变检测方法")).to.include("基因突变");
    });
  });

  // ==================== 6. extractTerms — Biomedical ====================
  describe("extractTerms — biomedical compounds", () => {
    it("should extract from Chinese medical paper title", () => {
      const terms = extractTerms("基于深度学习的蛋白质结构预测方法研究");
      expect(terms).to.include("深度学习");
      expect(terms).to.include("蛋白质结构");
    });

    it("should extract from Chinese-English mixed medical text", () => {
      const terms = extractTerms("CRISPR基因编辑技术在基因组学中的应用");
      expect(terms).to.include("基因组学");
      expect(terms.some(t => t.toLowerCase() === "crispr")).to.be.true;
    });

    it("should match drug discovery compound", () => {
      const terms = extractTerms("drug discovery and clinical trial");
      expect(terms).to.include("drug discovery");
      expect(terms).to.include("clinical trial");
    });

    it("should match genome analysis compound", () => {
      const terms = extractTerms("genome analysis and protein structure");
      expect(terms).to.include("genome analysis");
      expect(terms).to.include("protein structure");
    });

    it("should match bioinformatics and epidemiology", () => {
      const terms = extractTerms("bioinformatics and epidemiology");
      expect(terms).to.include("bioinformatics");
      expect(terms).to.include("epidemiology");
    });

    it("should match clinical research and drug discovery", () => {
      const terms = extractTerms("clinical research and drug discovery");
      expect(terms).to.include("clinical research");
      expect(terms).to.include("drug discovery");
    });

    it("should match protein structure and deep learning", () => {
      const terms = extractTerms("protein structure prediction using deep learning");
      expect(terms).to.include("protein structure");
      expect(terms).to.include("deep learning");
    });

    it("should filter stop words", () => {
      const terms = extractTerms("研究 论文 的 方法");
      expect(terms.length).to.be.lessThan(3);
    });

    it("should cap at 20 terms", () => {
      const longText = "深度学习 机器学习 神经网络 自然语言处理 计算机视觉 " +
        "蛋白质结构 基因组学 生物信息学 药物发现 临床研究 流行病学 " +
        "climate modeling remote sensing materials science renewable energy " +
        "prompt engineering chain of thought reinforcement learning " +
        "federated learning transfer learning active learning";
      expect(extractTerms(longText).length).to.be.at.most(20);
    });
  });

  // ==================== 7. buildKeywordNetworkFromContent ====================
  describe("buildKeywordNetworkFromContent", () => {
    it("should generate keyword network from biomedical content", async () => {
      const content = [
        "蛋白质结构预测的深度学习方法",
        "利用CRISPR进行基因编辑的基因组学研究",
        "药物发现中的生物信息学应用",
        "临床研究中的流行病学调查",
        "deep learning for protein structure prediction",
      ].join("\n");

      await researchGraphTracker.setSeedTerms("蛋白质结构预测深度学习");
      await researchGraphTracker.buildKeywordNetworkFromContent(content);

      const state = researchGraphTracker.getState();
      expect(state.keywordNodes.length).to.be.greaterThan(0);
      expect(state.keywordMermaid.length).to.be.greaterThan(0);
    });

    it("should not generate network for empty text", async () => {
      await researchGraphTracker.buildKeywordNetworkFromContent("");
      expect(researchGraphTracker.getState().keywordNodes.length).to.equal(0);
    });

    it("should not generate network for short text", async () => {
      await researchGraphTracker.buildKeywordNetworkFromContent("abc");
      expect(researchGraphTracker.getState().keywordNodes.length).to.equal(0);
    });

    it("should build co-occurrence edges from shared terms", async () => {
      const content = [
        "蛋白质结构与药物发现的关系",
        "基因组学指导药物发现",
        "蛋白质结构的深度学习预测",
      ].join("\n");

      await researchGraphTracker.buildKeywordNetworkFromContent(content);
      expect(researchGraphTracker.getState().keywordEdges.length).to.be.greaterThan(0);
    });
  });
});
