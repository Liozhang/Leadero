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

interface AutoAnalyzerConfig {
  analyzeOnNew: boolean;
  analyzeOnTagChange: boolean;
  analyzeOnAnnotation: boolean;
  delay: number;
  autoScan: boolean;
  autoScanCreateNote: boolean;
  autoMinerU: boolean;
}

class AutoAnalyzer {
  private config: AutoAnalyzerConfig = {
    analyzeOnNew: false,
    analyzeOnTagChange: false,
    analyzeOnAnnotation: false,
    delay: 2000,
    autoScan: false,
    autoScanCreateNote: true,
    autoMinerU: false,
  };

  private pendingAnalyses: Set<number> = new Set();
  private timers: Map<string, number> = new Map();
  private analysisQueue: Set<number> = new Set();
  private isAnalysisProcessing: boolean = false;
  private scanQueue: number[] = [];
  private isScanning: boolean = false;
  private minerUQueue: number[] = [];
  private isMinerUProcessing: boolean = false;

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
      autoMinerU: (getPref("pdfParser.mineru.autoWatch") ?? false) as boolean,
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

    if (this.config.autoMinerU) {
      for (const id of ids) {
        this.scheduleMinerU(id);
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

  private scheduleAnalysis(itemID: number, reason: string): void {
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

  private async executeAnalysis(itemID: number, reason: string): Promise<void> {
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

    } catch (e) {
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
    } catch {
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

    // Fallback: extract summary from text
    return {
      summary: content.substring(0, 500),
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
        await note.saveTx();
      }
    } catch {
      // Auto-scan should never crash the plugin — silent fail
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

  private hasMinerUNote(item: Zotero.Item): boolean {
    const noteIDs = item.getNotes();
    for (const noteID of noteIDs) {
      const note = Zotero.Items.get(noteID);
      if (!note || !note.isNote()) continue;
      const tags: Array<{ tag: string }> = (note as any).getTags?.() || [];
      if (tags.some(t => t.tag === "MinerU-Parsed")) return true;
    }
    return false;
  }

  private async hasUsablePDF(item: Zotero.Item): Promise<boolean> {
    try {
      const { getFirstPdfAttachment, getPdfFullText } = await import('./pdf/PdfTextProvider');
      const attId = getFirstPdfAttachment(item.id);
      if (!attId) return false;
      const result = await getPdfFullText(attId, 3);
      return !!result && result.text.length > 100;
    } catch {
      // PDF text unavailable
    }
    return false;
  }

  // ==================== End Auto-Scan ====================

  // ==================== MinerU Auto-Watch ====================

  private scheduleMinerU(itemID: number): void {
    const key = `mineru-${itemID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
    }
    const timer = (globalThis as any).setTimeout(() => {
      this.minerUQueue.push(itemID);
      this.processMinerUQueue();
    }, 10000);
    this.timers.set(key, timer);
  }

  private async processMinerUQueue(): Promise<void> {
    if (this.isMinerUProcessing || this.minerUQueue.length === 0) return;
    this.isMinerUProcessing = true;

    while (this.minerUQueue.length > 0) {
      const itemID = this.minerUQueue.shift()!;
      await this.executeMinerUParse(itemID);
    }

    this.isMinerUProcessing = false;
  }

  private async executeMinerUParse(itemID: number, attempt: number = 0): Promise<void> {
    const MAX_ATTEMPTS = 5;
    const BACKOFF_BASE = 5000;

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item || item.isNote() || item.isAttachment() || item.isAnnotation()) return;

      const AICache = (await import("./cache/AICache")).default;
      const { CacheKeys } = await import("./cache/AICache");

      const existing = await AICache.get<string>(CacheKeys.mineruMarkdown(itemID));
      if (existing) return;

      const enabled = getPref("pdfParser.mineru.enabled") as boolean;
      if (!enabled) return;

      const { getFirstPdfAttachment } = await import('./pdf/PdfTextProvider');
      const pdfAttId = getFirstPdfAttachment(item.id);
      const pdfAttachment = pdfAttId ? Zotero.Items.get(pdfAttId) : null;

      if (!pdfAttachment) {
        if (attempt < MAX_ATTEMPTS) {
          const delay = Math.min(60000, BACKOFF_BASE * Math.pow(2, attempt));
          const key = `mineru-retry-${itemID}`;
          const timer = (globalThis as any).setTimeout(() => {
            this.executeMinerUParse(itemID, attempt + 1);
          }, delay);
          this.timers.set(key, timer);
          return;
        }
        return;
      }

      const { parseItemPdfToMarkdown } = await import("./tool/builtin/atomic/mineru-pdf-parser");
      const result = await parseItemPdfToMarkdown(itemID);

      if (result.success && result.markdown) {
        const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
        await AICache.set(CacheKeys.mineruMarkdown(itemID), result.markdown, SEVEN_DAYS);

        // Create a visible Zotero note with the parsed Markdown
        if (!this.hasMinerUNote(item)) {
          const note = new Zotero.Item("note");
          note.libraryID = item.libraryID;
          note.parentID = item.id;
          note.setNote(`<h1>MinerU Parsed Content</h1><p><em>${escapeHtml(item.getField('title') || 'Untitled')}</em></p><hr>${markdownToHtml(result.markdown)}`);
          note.addTag("MinerU-Parsed");
          await note.saveTx();
        }
      }
    } catch {
      // MinerU auto-watch should never crash the plugin
    }
  }

  // ==================== End MinerU Auto-Watch ====================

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
    this.minerUQueue.length = 0;
    this.isMinerUProcessing = false;
  }

  getPending(): number[] {
    return Array.from(this.pendingAnalyses);
  }

  isPending(itemID: number): boolean {
    return this.pendingAnalyses.has(itemID);
  }
}

export default new AutoAnalyzer();
