/**
 * Auto Analyzer
 *
 * Automatically triggers AI analysis based on Zotero events
 */

import { log } from "../utils/logger";
import AgentEngine from "./agent/AgentEngine";
import { setItemAIStatus } from "../modules/itemTree";

/**
 * Auto analyzer configuration
 */
interface AutoAnalyzerConfig {
  analyzeOnNew: boolean; // Analyze new items automatically
  analyzeOnTagChange: boolean; // Re-analyze when tags change
  analyzeOnAnnotation: boolean; // Analyze when annotations are added
  delay: number; // Delay in ms before triggering analysis
}

/**
 * Auto analyzer instance
 */
class AutoAnalyzer {
  private config: AutoAnalyzerConfig = {
    analyzeOnNew: false, // Disabled by default to avoid spam
    analyzeOnTagChange: false,
    analyzeOnAnnotation: false,
    delay: 2000, // 2 seconds
  };

  private pendingAnalyses: Set<number> = new Set();
  private timers: Map<number, number> = new Map();

  /**
   * Update configuration
   */
  updateConfig(config: Partial<AutoAnalyzerConfig>): void {
    this.config = { ...this.config, ...config };
    log("AutoAnalyzer config updated:", this.config);
  }

  /**
   * Handle item added event
   */
  async onItemAdded(itemIDs: number | number[]): Promise<void> {
    if (!this.config.analyzeOnNew) return;

    const ids = Array.isArray(itemIDs) ? itemIDs : [itemIDs];
    for (const id of ids) {
      this.scheduleAnalysis(id, "new-item");
    }
  }

  /**
   * Handle tag changed event
   */
  async onTagChanged(itemIDs: number | number[]): Promise<void> {
    if (!this.config.analyzeOnTagChange) return;

    const ids = Array.isArray(itemIDs) ? itemIDs : [itemIDs];
    for (const id of ids) {
      this.scheduleAnalysis(id, "tag-change");
    }
  }

  /**
   * Handle annotation added event
   */
  async onAnnotationAdded(itemIDs: number | number[]): Promise<void> {
    if (!this.config.analyzeOnAnnotation) return;

    const ids = Array.isArray(itemIDs) ? itemIDs : [itemIDs];
    for (const id of ids) {
      this.scheduleAnalysis(id, "new-annotation");
    }
  }

  /**
   * Schedule analysis for an item
   */
  private scheduleAnalysis(itemID: number, reason: string): void {
    // Cancel existing timer
    if (this.timers.has(itemID)) {
      clearTimeout(this.timers.get(itemID)!);
    }

    // Mark as pending
    this.pendingAnalyses.add(itemID);

    // Set timer
    const timer = (globalThis as any).setTimeout(() => {
      this.executeAnalysis(itemID, reason);
    }, this.config.delay);

    this.timers.set(itemID, timer);
    log(`Scheduled analysis for item ${itemID} (reason: ${reason})`);
  }

  /**
   * Execute analysis for an item
   */
  private async executeAnalysis(itemID: number, reason: string): Promise<void> {
    this.pendingAnalyses.delete(itemID);
    this.timers.delete(itemID);

    try {
      log(`Executing auto-analysis for item ${itemID} (reason: ${reason})`);

      // Update status to analyzing
      setItemAIStatus(itemID, "analyzing");

      // Get item data
      const item = await Zotero.Items.getAsync(itemID);
      if (!item) {
        throw new Error(`Item ${itemID} not found`);
      }

      // Build context
      const title = item.getField("title") || "";
      const abstract = item.getField("abstract") || "";
      const creators = item.getCreators() || [];
      const year = item.getField("date") || "";

      // Create analysis prompt
      const prompt = this.buildAnalysisPrompt({ title, abstract, creators, year });

      // Execute analysis
      const result = await AgentEngine.execute({
        message: prompt,
        context: { itemId: itemID } as any,
      });

      // Parse result
      const analysis = this.parseAnalysisResult(result.content || "");

      // Update status
      setItemAIStatus(itemID, "analyzed", {
        summary: analysis.summary,
        keywords: analysis.keywords,
      });

      log(`Auto-analysis completed for item ${itemID}`);
    } catch (e) {
      log(`Auto-analysis failed for item ${itemID}:`, e);
      setItemAIStatus(itemID, "error");
    }
  }

  /**
   * Build analysis prompt
   */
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

  /**
   * Parse analysis result
   */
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
      log("Failed to parse analysis result:", e);
    }

    // Fallback: extract summary from text
    return {
      summary: content.substring(0, 500),
      keywords: [],
    };
  }

  /**
   * Cancel pending analysis for an item
   */
  cancelAnalysis(itemID: number): void {
    if (this.timers.has(itemID)) {
      clearTimeout(this.timers.get(itemID)!);
      this.timers.delete(itemID);
    }
    this.pendingAnalyses.delete(itemID);
  }

  /**
   * Cancel all pending analyses
   */
  cancelAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pendingAnalyses.clear();
  }

  /**
   * Get pending item IDs
   */
  getPending(): number[] {
    return Array.from(this.pendingAnalyses);
  }

  /**
   * Check if item has pending analysis
   */
  isPending(itemID: number): boolean {
    return this.pendingAnalyses.has(itemID);
  }
}

// Singleton instance
export default new AutoAnalyzer();
