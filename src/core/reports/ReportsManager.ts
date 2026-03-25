/**
 * Zotero Reports API Integration
 *
 * Report generation for AI analysis
 */

import { log } from "../../utils/logger";

/**
 * Report section
 */
export interface ReportSection {
  title: string;
  content: string | (() => string | Promise<string>);
  format?: "html" | "text" | "markdown";
}

/**
 * Report generation options
 */
export interface ReportOptions {
  title: string;
  format?: "html" | "text" | "markdown";
  includeSections?: string[];
}

/**
 * Reports manager
 */
class ReportsManager {
  /**
   * Generate report for items
   */
  async generateReport(
    itemIDs: number[],
    options: ReportOptions
  ): Promise<string> {
    const items = await Zotero.Items.getAsync(itemIDs);
    if (!items || items.length === 0) return "";

    let content = "";

    switch (options.format) {
      case "html":
        content = await this.generateHTMLReport(items, options);
        break;
      case "markdown":
        content = await this.generateMarkdownReport(items, options);
        break;
      case "text":
      default:
        content = await this.generateTextReport(items, options);
        break;
    }

    return content;
  }

  /**
   * Generate HTML report
   */
  private async generateHTMLReport(
    items: Zotero.Item[],
    options: ReportOptions
  ): Promise<string> {
    const { getItemAIData } = await import("../../modules/itemTree");

    let html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${options.title}</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
    h1 { color: #333; border-bottom: 2px solid #666; padding-bottom: 10px; }
    .item { margin: 20px 0; padding: 15px; border: 1px solid #ddd; border-radius: 5px; }
    .item-title { font-size: 18px; font-weight: bold; color: #2c5aa0; }
    .item-meta { color: #666; font-size: 14px; margin: 5px 0; }
    .ai-summary { background: #f5f5f5; padding: 10px; margin: 10px 0; border-radius: 5px; }
    .ai-keywords { margin: 10px 0; }
    .keyword-tag { display: inline-block; background: #e0e0e0; padding: 3px 8px; margin: 2px; border-radius: 3px; font-size: 12px; }
  </style>
</head>
<body>
  <h1>${options.title}</h1>
  <p class="meta">Generated: ${new Date().toLocaleString()}</p>
  <p class="meta">Total items: ${items.length}</p>
`;

    for (const item of items) {
      const title = item.getField("title") || "Untitled";
      const creators = item.getCreators?.() || [];
      const authors = creators.slice(0, 2).map((c: any) => `${c.firstName || ""} ${c.lastName || ""}`.trim()).join(", ");
      const year = this.extractYear(item.getField("date") || "");

      html += `  <div class="item">
    <div class="item-title">${this.escapeHtml(title)}</div>
    <div class="item-meta">${authors}${year ? ` (${year})` : ""}</div>
`;

      // Add AI data if available
      const aiData = getItemAIData(item.id);
      if (aiData?.summary) {
        html += `    <div class="ai-summary">
      <strong>AI Summary:</strong><br/>
      ${this.escapeHtml(aiData.summary)}
    </div>`;
      }

      if (aiData?.keywords && aiData.keywords.length > 0) {
        html += `    <div class="ai-keywords">
      <strong>Keywords:</strong><br/>
      ${aiData.keywords.map(k => `<span class="keyword-tag">${this.escapeHtml(k)}</span>`).join(" ")}
    </div>`;
      }

      html += "  </div>\n";
    }

    html += `</body>
</html>`;

    return html;
  }

  /**
   * Generate Markdown report
   */
  private async generateMarkdownReport(
    items: Zotero.Item[],
    options: ReportOptions
  ): Promise<string> {
    const { getItemAIData } = await import("../../modules/itemTree");

    let md = `# ${options.title}\n\n`;
    md += `**Generated:** ${new Date().toLocaleString()}\n\n`;
    md += `**Total items:** ${items.length}\n\n`;
    md += `---\n\n`;

    for (const item of items) {
      const title = item.getField("title") || "Untitled";
      const creators = item.getCreators?.() || [];
      const authors = creators.map((c: any) => `${c.lastName}, ${c.firstName}`).join("; ");
      const year = this.extractYear(item.getField("date") || "");

      md += `## ${title}\n\n`;
      if (authors) md += `**Authors:** ${authors}\n\n`;
      if (year) md += `**Year:** ${year}\n\n`;

      // Add AI data
      const aiData = getItemAIData(item.id);
      if (aiData?.summary) {
        md += `### AI Summary\n\n${aiData.summary}\n\n`;
      }

      if (aiData?.keywords && aiData.keywords.length > 0) {
        md += `**Keywords:** ${aiData.keywords.join(", ")}\n\n`;
      }

      md += `---\n\n`;
    }

    return md;
  }

  /**
   * Generate text report
   */
  private async generateTextReport(
    items: Zotero.Item[],
    options: ReportOptions
  ): Promise<string> {
    const { getItemAIData } = await import("../../modules/itemTree");

    let text = `${options.title}\n`;
    text += `${"=".repeat(options.title.length)}\n\n`;
    text += `Generated: ${new Date().toLocaleString()}\n`;
    text += `Total items: ${items.length}\n\n`;
    text += `${"=".repeat(60)}\n\n`;

    for (const item of items) {
      const title = item.getField("title") || "Untitled";
      text += `${title}\n`;
      text += `${"-".repeat(title.length)}\n`;

      const creators = item.getCreators?.() || [];
      if (creators.length > 0) {
        text += `Authors: ${creators.map((c: any) => `${c.firstName || ""} ${c.lastName || ""}`.trim()).join(", ")}\n`;
      }

      // Add AI data
      const aiData = getItemAIData(item.id);
      if (aiData?.summary) {
        text += `\nAI Summary:\n${aiData.summary}\n`;
      }

      if (aiData?.keywords && aiData.keywords.length > 0) {
        text += `\nKeywords: ${aiData.keywords.join(", ")}\n`;
      }

      text += `\n\n`;
    }

    return text;
  }

  /**
   * Save report to file
   */
  async saveReport(
    content: string,
    format: "html" | "text" | "markdown" = "text"
  ): Promise<boolean> {
    try {
      const { exportToFile } = await import("../../utils/filePicker");

      const extMap = { html: "html", text: "txt", markdown: "md" };
      const filters = [
        { name: format.toUpperCase(), extensions: [extMap[format]] },
      ];

      return await exportToFile(
        content,
        `zoteroclaw-report.${extMap[format]}`,
        filters
      );
    } catch (e) {
      log("Failed to save report:", e);
      return false;
    }
  }

  /**
   * Generate and save report
   */
  async generateAndSave(
    itemIDs: number[],
    options: ReportOptions
  ): Promise<boolean> {
    const content = await this.generateReport(itemIDs, options);
    return await this.saveReport(content, options.format || "text");
  }

  /**
   * Extract year from date string
   */
  private extractYear(dateStr: string): string {
    const match = dateStr.match(/\d{4}/);
    return match ? match[0] : "";
  }

  /**
   * Escape HTML
   */
  private escapeHtml(text: string): string {
    const div = (globalThis as any).document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }
}

// Singleton instance
const reportsManager = new ReportsManager();

// Export
export default reportsManager;
export { ReportsManager };
