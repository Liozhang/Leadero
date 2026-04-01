/**
 * Auto Analyzer
 *
 * Automatically triggers AI analysis based on Zotero events
 */

import AgentEngine from "./agent/AgentEngine";
import { setItemAIStatus } from "../modules/itemTree";

interface AutoAnalyzerConfig {
  analyzeOnNew: boolean; // Analyze new items automatically
  analyzeOnTagChange: boolean; // Re-analyze when tags change
  analyzeOnAnnotation: boolean; // Analyze when annotations are added
  delay: number; // Delay in ms before triggering analysis
}

class AutoAnalyzer {
  private config: AutoAnalyzerConfig = {
    analyzeOnNew: false, // Disabled by default to avoid spam
    analyzeOnTagChange: false,
    analyzeOnAnnotation: false,
    delay: 2000, // 2 seconds
  };

  private pendingAnalyses: Set<number> = new Set();
  private timers: Map<number, number> = new Map();

  updateConfig(config: Partial<AutoAnalyzerConfig>): void {
    this.config = { ...this.config, ...config };
  }

  async onItemAdded(itemIDs: number | number[]): Promise<void> {
    if (!this.config.analyzeOnNew) return;

    const ids = Array.isArray(itemIDs) ? itemIDs : [itemIDs];
    for (const id of ids) {
      this.scheduleAnalysis(id, "new-item");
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
    if (this.timers.has(itemID)) {
      clearTimeout(this.timers.get(itemID)!);
    }

    this.pendingAnalyses.add(itemID);

    const timer = (globalThis as any).setTimeout(() => {
      this.executeAnalysis(itemID, reason);
    }, this.config.delay);

    this.timers.set(itemID, timer);
  }

  private async executeAnalysis(itemID: number, reason: string): Promise<void> {
    this.pendingAnalyses.delete(itemID);
    this.timers.delete(itemID);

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

    } catch (e) {
      setItemAIStatus(itemID, "error");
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
    }

    // Fallback: extract summary from text
    return {
      summary: content.substring(0, 500),
      keywords: [],
    };
  }

  cancelAnalysis(itemID: number): void {
    if (this.timers.has(itemID)) {
      clearTimeout(this.timers.get(itemID)!);
      this.timers.delete(itemID);
    }
    this.pendingAnalyses.delete(itemID);
  }

  cancelAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pendingAnalyses.clear();
  }

  getPending(): number[] {
    return Array.from(this.pendingAnalyses);
  }

  isPending(itemID: number): boolean {
    return this.pendingAnalyses.has(itemID);
  }
}

export default new AutoAnalyzer();
