/**
 * Auto Analyzer
 *
 * Automatically triggers AI analysis based on Zotero events.
 * Supports two modes:
 * - Metadata analysis (existing): title/abstract/creators → setItemAIStatus
 * - Auto-scan (new): Full PDF content analysis → create Zotero note with "AI-Summary" tag
 */

import AgentEngine from "./agent/AgentEngine";
import { setItemAIStatus } from "../modules/itemTree";
import AIProviderRegistry from "./ai/AIProviderRegistry";
import { markdownToHtml } from "../utils/markdown";
import { extractPdfTextByPage } from "./tool/builtin/atomic/pdf-text-extractor";
import { getPref } from "../utils/prefs";
import { escapeHtml } from "../utils/escapeHtml";
import { LEADERO_AI_TAG } from "../modules/noteTemplate";

interface AutoAnalyzerConfig {
  analyzeOnNew: boolean;
  analyzeOnTagChange: boolean;
  analyzeOnAnnotation: boolean;
  delay: number;
  autoScan: boolean;
  autoScanCreateNote: boolean;
  autoOpenDataLoaderPdf: boolean;
}

class AutoAnalyzer {
  private config: AutoAnalyzerConfig = {
    analyzeOnNew: false,
    analyzeOnTagChange: false,
    analyzeOnAnnotation: false,
    delay: 2000,
    autoScan: false,
    autoScanCreateNote: true,
    autoOpenDataLoaderPdf: false,
  };

  private pendingAnalyses: Set<number> = new Set();
  private timers: Map<string, number> = new Map();
  private analysisQueue: Set<number> = new Set();
  private isAnalysisProcessing: boolean = false;
  private scanQueue: number[] = [];
  private isScanning: boolean = false;
  private odlQueue: number[] = [];
  private isOdlProcessing: boolean = false;

  updateConfig(config: Partial<AutoAnalyzerConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /** Re-read all automation prefs and apply. Used at startup (servicesInit)
   *  and when the user toggles Automation settings, so changes apply live. */
  reloadFromPrefs(): void {
    this.updateConfig({
      analyzeOnNew: getPref("autoAnalyze.new") ?? false,
      analyzeOnTagChange: getPref("autoAnalyze.tagChange") ?? false,
      analyzeOnAnnotation: getPref("autoAnalyze.annotation") ?? false,
      delay: getPref("autoAnalyze.delay") ?? 2000,
      autoScan: (getPref("autoScan.enabled") ?? false) as boolean,
      autoScanCreateNote: (getPref("autoScan.createNote") ?? false) as boolean,
      autoOpenDataLoaderPdf: (getPref("pdfParser.opendataloader.autoWatch") ?? false) as boolean,
    });
  }

  async onItemAdded(itemIDs: number | number[]): Promise<void> {
    const ids = Array.isArray(itemIDs) ? itemIDs : [itemIDs];

    if (this.config.analyzeOnNew) {
      for (const id of ids) {
        this.scheduleAnalysis(id, "new-item");
      }
    }

    if (this.config.autoScan) {
      for (const id of ids) {
        this.scheduleAutoScan(id);
      }
    }

    if (this.config.autoOpenDataLoaderPdf) {
      for (const id of ids) {
        this.scheduleOpenDataLoaderPdf(id);
      }
    }
  }

  async onTagChanged(itemIDs: number | number[]): Promise<void> {
    if (!this.config.analyzeOnTagChange) return;

    const ids = Array.isArray(itemIDs) ? itemIDs : [itemIDs];
    for (const id of ids) {
      this.scheduleAnalysis(id, "tag-change");
    }
  }

  async onAnnotationAdded(itemIDs: number | number[]): Promise<void> {
    if (!this.config.analyzeOnAnnotation) return;

    const ids = Array.isArray(itemIDs) ? itemIDs : [itemIDs];
    for (const id of ids) {
      this.scheduleAnalysis(id, "new-annotation");
    }
  }

  private scheduleAnalysis(itemID: number, _reason: string): void {
    this.pendingAnalyses.add(itemID);
    this.analysisQueue.add(itemID);

    const key = `analysis-${itemID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
      this.timers.delete(key);
    }

    const timer = (globalThis as any).setTimeout(() => {
      this.timers.delete(key);
      this.processAnalysisQueue();
    }, this.config.delay);

    this.timers.set(key, timer);
  }

  private async processAnalysisQueue(): Promise<void> {
    if (this.isAnalysisProcessing) return;
    this.isAnalysisProcessing = true;

    while (this.analysisQueue.size > 0) {
      const itemID = this.analysisQueue.values().next().value!;
      this.analysisQueue.delete(itemID);
      this.pendingAnalyses.delete(itemID);
      await this.executeAnalysis(itemID, "queued");
    }

    this.isAnalysisProcessing = false;
  }

  private async executeAnalysis(itemID: number, _reason: string): Promise<void> {
    this.pendingAnalyses.delete(itemID);
    this.timers.delete(`analysis-${itemID}`);

    try {

      setItemAIStatus(itemID, "analyzing");

      const item = await Zotero.Items.getAsync(itemID);
      if (!item) {
        throw new Error(`Item ${itemID} not found`);
      }

      const title = item.getField("title") || "";
      const abstract = item.getField("abstract") || "";
      const creators = item.getCreators() || [];
      const year = item.getField("date") || "";

      const prompt = this.buildAnalysisPrompt({ title, abstract, creators, year });

      const result = await AgentEngine.execute({
        message: prompt,
        context: { itemId: itemID } as any,
      });

      const analysis = this.parseAnalysisResult(result.content || "");

      setItemAIStatus(itemID, "analyzed", {
        summary: analysis.summary,
        keywords: analysis.keywords,
      });

      // AI concept extraction → store to memory (non-blocking)
      this.extractConceptsToMemory(itemID).catch(() => {});

    } catch (_e) {
      setItemAIStatus(itemID, "error");
    }
  }

  /** AI extracts related concepts from analyzed paper and stores to memory */
  private async extractConceptsToMemory(itemID: number): Promise<void> {
    if (!getPref("discovery.autoExtract")) return;

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item) return;

      const { DiscoveryEngine } = await import("./search/DiscoveryEngine");
      const engine = new DiscoveryEngine();

      if (!engine.isAvailable()) return;

      const { concepts, suggestedQueries } = await engine.extractConceptsWithAI(item);
      if (concepts.length > 0) {
        await engine.storeDiscovery(itemID, concepts, suggestedQueries);
      }
    } catch (e) {
      Zotero.debug("[Leadero] src\core\AutoAnalyzer: " + e);
      // Concept extraction must never affect main analysis flow
    }
  }

  private buildAnalysisPrompt(data: {
    title: string;
    abstract: string;
    creators: any[];
    year: string;
  }): string {
    const { title, abstract, creators, year } = data;

    const creatorNames = creators
      .slice(0, 3)
      .map((c) => c.firstName || c.lastName || "")
      .filter(Boolean)
      .join(", ");

    return `Please analyze this academic paper and provide:
1. A brief summary (2-3 sentences)
2. 5-7 key topics/keywords

Title: ${title}
Authors: ${creatorNames || "Unknown"}
Year: ${year || "Unknown"}
Abstract: ${abstract || "Not available"}

Respond in JSON format:
{
  "summary": "Brief summary...",
  "keywords": ["keyword1", "keyword2", ...]
}`;
  }

  private parseAnalysisResult(content: string): {
    summary: string;
    keywords: string[];
  } {
    try {
      // Try to extract JSON from content
      const jsonMatch = content.match(/```json\n([\s\S]*?)\n```/) ||
                       content.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[1] || jsonMatch[0]);
        return {
          summary: parsed.summary || "",
          keywords: parsed.keywords || [],
        };
      }
    } catch (e) {
      Zotero.debug("[Leadero] Analysis result parse error: " + e);
    }

    // Parse failed — return empty rather than polluting item metadata with raw
    // LLM output (which may contain JSON syntax, markdown fences, or prompt echoes).
    Zotero.debug("[Leadero] Analysis result unparseable, returning empty summary");
    return {
      summary: "",
      keywords: [],
    };
  }

  // ==================== Auto-Scan Methods ====================

  private scheduleAutoScan(itemID: number): void {
    const key = `autoscan-${itemID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
    }
    const timer = (globalThis as any).setTimeout(() => {
      this.scanQueue.push(itemID);
      this.processScanQueue();
    }, 5000);
    this.timers.set(key, timer);
  }

  private async processScanQueue(): Promise<void> {
    if (this.isScanning || this.scanQueue.length === 0) return;
    this.isScanning = true;

    while (this.scanQueue.length > 0) {
      const itemID = this.scanQueue.shift()!;
      await this.executeAutoScan(itemID);
    }

    this.isScanning = false;
  }

  private async executeAutoScan(itemID: number, attempt: number = 0): Promise<void> {
    const MAX_ATTEMPTS = 5;
    const BACKOFF_BASE = 2000;

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item || item.isNote() || item.isAttachment() || item.isAnnotation()) return;

      if (this.hasAINote(item)) return;

      const hasPDF = await this.hasUsablePDF(item);
      if (!hasPDF) {
        if (attempt < MAX_ATTEMPTS) {
          const delay = Math.min(30000, BACKOFF_BASE * Math.pow(2, attempt));
          const key = `autoscan-retry-${itemID}`;
          const timer = (globalThis as any).setTimeout(() => {
            this.executeAutoScan(itemID, attempt + 1);
          }, delay);
          this.timers.set(key, timer);
          return;
        }
        // Give up — try metadata-only fallback
      }

      const title = item.getField("title") || "Untitled";
      const abstract = item.getField("abstract") || "";
      let pdfText = "";

      if (hasPDF) {
        const result = await extractPdfTextByPage(itemID, 50);
        if (result.success && result.totalChars > 200) {
          pdfText = result.pages.map(p => p.text).join("\n");
        }
      }

      // If no PDF text available, use metadata-only
      const contentToAnalyze = pdfText.length > 200
        ? pdfText.substring(0, 30000)
        : `Title: ${title}\n\nAbstract: ${abstract || "Not available"}`;

      if (contentToAnalyze.length < 50) return;

      const provider = AIProviderRegistry.getProviderForFeature("chat");
      if (!provider) return;

      const response = await provider.execute({
        messages: [
          {
            role: "system",
            content: "You are a research paper analyzer. Provide a structured summary in markdown format.",
          },
          {
            role: "user",
            content: pdfText.length > 200
              ? `Title: ${title}\n\nAbstract: ${abstract}\n\nFull text:\n${contentToAnalyze}\n\nPlease provide:\n## Summary\n(2-3 paragraph summary)\n\n## Key Findings\n(bullet points)\n\n## Methodology\n(brief description)\n\n## Limitations\n(bullet points)`
              : `Title: ${title}\n\nAbstract: ${abstract || "Not available"}\n\nPlease provide a brief summary of this item.`,
          },
        ],
        temperature: 0.3,
      });

      if (response.content && this.config.autoScanCreateNote) {
        const htmlContent = markdownToHtml(response.content);

        const note = new Zotero.Item("note");
        note.libraryID = item.libraryID;
        note.parentID = item.id;
        note.setNote(`<h1>AI Summary: ${escapeHtml(title)}</h1>${htmlContent}<hr><p><em>Generated by Leadero Auto-Scan</em></p>`);
        note.addTag("AI-Summary");
        note.addTag(LEADERO_AI_TAG);
        await note.saveTx();
      }
    } catch (e) {
      // Auto-scan must never crash the plugin, but complete silence makes
      // failures undiagnosable — log so users can see why nothing happened.
      Zotero.debug(`[Leadero] Auto-scan failed for item ${itemID}: ${e instanceof Error ? e.message : e}`);
    }
  }

  private hasAINote(item: Zotero.Item): boolean {
    const noteIDs = item.getNotes();
    for (const noteID of noteIDs) {
      const note = Zotero.Items.get(noteID);
      if (!note || !note.isNote()) continue;
      const tags: Array<{ tag: string }> = (note as any).getTags?.() || [];
      if (tags.some(t => t.tag === "AI-Summary")) return true;
    }
    return false;
  }

  private hasOdlNote(item: Zotero.Item): boolean {
    const noteIDs = item.getNotes();
    for (const noteID of noteIDs) {
      const note = Zotero.Items.get(noteID);
      if (!note || !note.isNote()) continue;
      const tags: Array<{ tag: string }> = (note as any).getTags?.() || [];
      if (tags.some(t => t.tag === "OpenDataLoader-Parsed")) return true;
    }
    return false;
  }

  /**
   * Probe whether the item's PDF yields usable text (>100 chars in the first
   * 3 pages). The full document is parsed once and cached, so the subsequent
   * executeAutoScan extraction reuses the cache.
   */
  private async hasUsablePDF(item: Zotero.Item): Promise<boolean> {
    try {
      const { getFirstPdfAttachment, getPdfFullText } = await import('./pdf/PdfTextProvider');
      const attId = getFirstPdfAttachment(item.id);
      if (!attId) return false;
      const result = await getPdfFullText(attId, 3);
      return result.text.length > 100;
    } catch (e) {
      Zotero.debug(`[Leadero] AutoAnalyzer.hasUsablePDF: ${item.id}: ${e instanceof Error ? e.message : e}`);
      return false;
    }
  }

  // ==================== End Auto-Scan ====================

  // ==================== OpenDataLoader PDF Auto-Watch ====================

  private scheduleOpenDataLoaderPdf(itemID: number): void {
    const key = `odl-${itemID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
    }
    const timer = (globalThis as any).setTimeout(() => {
      this.odlQueue.push(itemID);
      this.processOdlQueue();
    }, 10000);
    this.timers.set(key, timer);
  }

  private async processOdlQueue(): Promise<void> {
    if (this.isOdlProcessing || this.odlQueue.length === 0) return;
    this.isOdlProcessing = true;

    while (this.odlQueue.length > 0) {
      const itemID = this.odlQueue.shift()!;
      await this.executeOdlParse(itemID);
    }

    this.isOdlProcessing = false;
  }

  private async executeOdlParse(itemID: number, attempt: number = 0): Promise<void> {
    const MAX_ATTEMPTS = 5;
    const BACKOFF_BASE = 5000;

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item || item.isNote() || item.isAttachment() || item.isAnnotation()) return;

      const AICache = (await import("./cache/AICache")).default;
      const { CacheKeys } = await import("./cache/AICache");

      // M-23: only the FULL-text variant counts as "already analyzed" — a
      // cached 50-page truncation must not block producing the full version.
      const existing = await AICache.get<string>(CacheKeys.odlMarkdown(itemID, 'full'));
      if (existing) return;

      const enabled = getPref("pdfParser.opendataloader.enabled") as boolean;
      if (!enabled) return;

      const { getFirstPdfAttachment } = await import('./pdf/PdfTextProvider');
      const pdfAttId = getFirstPdfAttachment(item.id);
      const pdfAttachment = pdfAttId ? Zotero.Items.get(pdfAttId) : null;

      if (!pdfAttachment) {
        if (attempt < MAX_ATTEMPTS) {
          const delay = Math.min(60000, BACKOFF_BASE * Math.pow(2, attempt));
          const key = `odl-retry-${itemID}`;
          const timer = (globalThis as any).setTimeout(() => {
            this.executeOdlParse(itemID, attempt + 1);
          }, delay);
          this.timers.set(key, timer);
          return;
        }
        return;
      }

      const { parseItemPdfToMarkdown } = await import("./tool/builtin/atomic/opendataloader-pdf-parser");
      const result = await parseItemPdfToMarkdown(itemID);

      if (result.success && result.markdown) {
        const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
        await AICache.set(CacheKeys.odlMarkdown(itemID, 'full'), result.markdown, SEVEN_DAYS);

        // Create a visible Zotero note with the parsed Markdown
        if (!this.hasOdlNote(item)) {
          const note = new Zotero.Item("note");
          note.libraryID = item.libraryID;
          note.parentID = item.id;
          note.setNote(`<h1>OpenDataLoader Parsed Content</h1><p><em>${escapeHtml(item.getField('title') || 'Untitled')}</em></p><hr>${markdownToHtml(result.markdown)}`);
          note.addTag("OpenDataLoader-Parsed");
          await note.saveTx();
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] src\core\AutoAnalyzer: " + e);
      // OpenDataLoader PDF auto-watch should never crash the plugin
    }
  }

  // ==================== End OpenDataLoader PDF Auto-Watch ====================

  cancelAnalysis(itemID: number): void {
    const key = `analysis-${itemID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
      this.timers.delete(key);
    }
    this.pendingAnalyses.delete(itemID);
    this.analysisQueue.delete(itemID);
  }

  cancelAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pendingAnalyses.clear();
    this.analysisQueue.clear();
    this.isAnalysisProcessing = false;
    this.scanQueue.length = 0;
    this.isScanning = false;
    this.odlQueue.length = 0;
    this.isOdlProcessing = false;
  }

  getPending(): number[] {
    return Array.from(this.pendingAnalyses);
  }

  isPending(itemID: number): boolean {
    return this.pendingAnalyses.has(itemID);
  }
}

export default new AutoAnalyzer();
