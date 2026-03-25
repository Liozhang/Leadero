/**
 * Zotero QuickCopy Integration
 *
 * Quick copy/export functionality for AI summaries and custom formats
 */

import { log } from "../../utils/logger";

/**
 * QuickCopy format type
 */
export type QuickCopyFormat =
  | "citation"
  | "bibliography"
  | "note"
  | "html"
  | "text"
  | "rtf";

/**
 * QuickCopy output mode
 */
export type QuickCopyMode =
  | "clipboard"   // Copy to clipboard
  | "file"        // Save to file
  | "string"      // Return as string
  | "html-pane";  // Display in HTML pane

/**
 * QuickCopy options
 */
export interface QuickCopyOptions {
  format: QuickCopyFormat;
  mode: QuickCopyMode;
  contentType?: string;  // e.g., "APA", "MLA", "Chicago"
  asHTML?: boolean;
  useReferences?: boolean;
}

/**
 * Custom format handler
 */
export type CustomFormatHandler = (
  items: Zotero.Item[],
  format: string
) => string | Promise<string>;

/**
 * QuickCopy manager
 */
class QuickCopyManager {
  private customFormats: Map<string, CustomFormatHandler> = new Map();

  /**
   * Quick copy items to clipboard or file
   */
  async quickCopy(
    items: Zotero.Item[] | number[],
    options: QuickCopyOptions
  ): Promise<string | boolean> {
    // Convert item IDs to items if needed
    let itemList: Zotero.Item[];
    if (Array.isArray(items) && items.length > 0 && typeof items[0] === "number") {
      itemList = await Zotero.Items.getAsync(items as number[]);
    } else {
      itemList = items as Zotero.Item[];
    }

    const QuickCopy = (Zotero as any).QuickCopy;

    if (!QuickCopy) {
      log("QuickCopy API not available");
      return false;
    }

    try {
      let content: string;

      switch (options.format) {
        case "citation":
          content = await this.getCitation(itemList, options);
          break;
        case "bibliography":
          content = await this.getBibliography(itemList, options);
          break;
        case "note":
          content = await this.getNoteContent(itemList, options);
          break;
        default:
          content = await this.getFormattedContent(itemList, options);
      }

      // Handle output mode
      switch (options.mode) {
        case "clipboard":
          return await this.copyToClipboard(content);
        case "file":
          return await this.saveToFile(content);
        case "string":
          return content;
        case "html-pane":
          await this.displayInPane(content);
          return true;
        default:
          return content;
      }
    } catch (e) {
      log("QuickCopy failed:", e);
      return false;
    }
  }

  /**
   * Get citation for items
   */
  private async getCitation(
    items: Zotero.Item[],
    options: QuickCopyOptions
  ): Promise<string> {
    const QuickCopy = (Zotero as any).QuickCopy;

    if (options.contentType && QuickCopy.getContentFromItems) {
      // Use built-in format
      const result = await QuickCopy.getContentFromItems(
        items,
        options.contentType,
        options.asHTML ? "html" : "text"
      );

      if (options.format === "citation" && result.length > 0) {
        return result[0][1]; // First citation
      }
    }

    // Fallback: generate citation manually
    return items.map(item => {
      const creators = item.getCreators?.() || [];
      const authors = creators.slice(0, 2).map((c: any) => {
        const lastName = c.lastName || "";
        const firstName = c.firstName ? ` ${c.firstName[0]}.` : "";
        return `${lastName}${firstName}`;
      }).join(", ");

      const year = this.extractYear(item.getField("date") || "");
      const title = item.getField("title") || "";

      return `${authors} (${year}). ${title}`;
    }).join("; ");
  }

  /**
   * Get bibliography for items
   */
  private async getBibliography(
    items: Zotero.Item[],
    options: QuickCopyOptions
  ): Promise<string> {
    const QuickCopy = (Zotero as any).QuickCopy;

    if (options.contentType && QuickCopy.getContentFromItems) {
      const result = await QuickCopy.getContentFromItems(
        items,
        options.contentType,
        options.asHTML ? "html" : "text"
      );

      if (result.length > 0) {
        return result.map((r: string[]) => r[1]).join("\n\n");
      }
    }

    // Fallback: simple bibliography
    return items.map(item => {
      const type = item.itemType || "";
      const title = item.getField("title") || "";
      const creators = item.getCreators?.() || [];
      const authors = creators.map((c: any) => `${c.lastName}, ${c.firstName}`).join(", ");
      const year = this.extractYear(item.getField("date") || "");
      const pubInfo = [
        item.getField("publicationTitle"),
        item.getField("volume"),
        item.getField("issue"),
        item.getField("pages")
      ].filter(Boolean).join(", ");

      return `${authors} (${year}). ${title}. ${pubInfo}`;
    }).join("\n\n");
  }

  /**
   * Get note content with AI summary
   */
  private async getNoteContent(
    items: Zotero.Item[],
    options: QuickCopyOptions
  ): Promise<string> {
    const { getItemAIData } = await import("../../modules/itemTree");

    const parts: string[] = [];

    for (const item of items) {
      const aiData = getItemAIData(item.id);

      let note = `## ${item.getField("title") || "Untitled"}\n\n`;

      if (aiData?.summary) {
        note += `**AI Summary:**\n${aiData.summary}\n\n`;
      }

      if (aiData?.keywords && aiData.keywords.length > 0) {
        note += `**Keywords:** ${aiData.keywords.join(", ")}\n\n`;
      }

      if (item.getField("abstractNote")) {
        note += `**Abstract:**\n${item.getField("abstractNote")}\n\n`;
      }

      // Get citation
      const citation = await this.getCitation([item], options);
      note += `**Reference:** ${citation}\n`;

      parts.push(note);
    }

    return parts.join("\n---\n\n");
  }

  /**
   * Get formatted content
   */
  private async getFormattedContent(
    items: Zotero.Item[],
    options: QuickCopyOptions
  ): Promise<string> {
    if (options.asHTML) {
      return items.map(item => {
        const title = item.getField("title") || "Untitled";
        const creators = item.getCreators?.() || [];
        const authors = creators.map((c: any) => `${c.firstName || ""} ${c.lastName || ""}`).join(", ");
        return `<div><strong>${title}</strong><br/>${authors}</div>`;
      }).join("\n");
    }

    return items.map(item => {
      const title = item.getField("title") || "Untitled";
      const creators = item.getCreators?.() || [];
      const authors = creators.map((c: any) => {
        if (c.creatorType === "author") {
          return `${c.lastName}, ${c.firstName}`;
        }
        return null;
      }).filter(Boolean).join("; ");
      return `${title} - ${authors}`;
    }).join("\n");
  }

  /**
   * Copy content to clipboard
   */
  private async copyToClipboard(content: string): Promise<boolean> {
    try {
      const clipboard = Zotero.getMainWindow()?.navigator.clipboard;
      if (clipboard && clipboard.writeText) {
        await clipboard.writeText(content);
        log("Copied to clipboard");
        return true;
      }

      // Fallback
      const clipboardHelper = (globalThis as any).Classes["@mozilla.org/widget/clipboardhelper;1"]
        .getService((globalThis as any).Ci.nsIClipboardHelper);
      clipboardHelper.copyString(content);
      return true;
    } catch (e) {
      log("Failed to copy to clipboard:", e);
      return false;
    }
  }

  /**
   * Save content to file
   */
  private async saveToFile(content: string): Promise<boolean> {
    try {
      const { exportToFile } = await import("../../utils/filePicker");
      return await exportToFile(
        content,
        "zoteroclaw-export.txt",
        [
          { name: "Text", extensions: ["txt"] },
          { name: "Markdown", extensions: ["md"] },
          { name: "HTML", extensions: ["html"] },
        ]
      );
    } catch (e) {
      log("Failed to save to file:", e);
      return false;
    }
  }

  /**
   * Display content in HTML pane
   */
  private async displayInPane(content: string): Promise<void> {
    // Open a new tab or window with the content
    const win = Zotero.getMainWindow();
    if (!win) return;

    try {
      const browser = win.document.createElement("browser");
      browser.setAttribute("type", "content");
      browser.setAttribute("src", "data:text/html;charset=utf-8," + encodeURIComponent(content));

      // Add to Zotero pane
      const pane = win.document.querySelector("zoteroclaw-output-pane");
      if (pane) {
        pane.innerHTML = "";
        pane.appendChild(browser);
      }
    } catch (e) {
      log("Failed to display in pane:", e);
    }
  }

  /**
   * Register custom format
   */
  registerFormat(name: string, handler: CustomFormatHandler): void {
    this.customFormats.set(name, handler);
    log(`Registered custom format: ${name}`);
  }

  /**
   * Unregister custom format
   */
  unregisterFormat(name: string): void {
    this.customFormats.delete(name);
    log(`Unregistered custom format: ${name}`);
  }

  /**
   * Get custom format
   */
  getCustomFormat(name: string): CustomFormatHandler | undefined {
    return this.customFormats.get(name);
  }

  /**
   * Quick copy AI summary
   */
  async copyAISummary(itemID: number): Promise<boolean> {
    const { getItemAIData } = await import("../../modules/itemTree");
    const aiData = getItemAIData(itemID);

    if (!aiData?.summary) {
      log("No AI summary to copy");
      return false;
    }

    const content = `AI Summary:\n${aiData.summary}\n\nKeywords: ${(aiData.keywords || []).join(", ")}`;
    return await this.copyToClipboard(content);
  }

  /**
   * Quick copy multiple AI summaries
   */
  async copyMultipleAISummaries(itemIDs: number[]): Promise<boolean> {
    const { getItemAIData } = await import("../../modules/itemTree");
    const parts: string[] = [];

    for (const id of itemIDs) {
      const aiData = getItemAIData(id);
      if (aiData?.summary) {
        const item = Zotero.Items.get(id);
        const title = item?.getField("title") || "Untitled";
        parts.push(`## ${title}\n\n${aiData.summary}`);
      }
    }

    if (parts.length === 0) {
      log("No AI summaries to copy");
      return false;
    }

    const content = parts.join("\n\n---\n\n");
    return await this.copyToClipboard(content);
  }

  /**
   * Export items with AI analysis
   */
  async exportWithAIAnalysis(
    itemIDs: number[],
    format: "markdown" | "html" | "json" = "markdown"
  ): Promise<boolean> {
    const { getItemAIData } = await import("../../modules/itemTree");

    let content: string;

    if (format === "json") {
      const data = itemIDs.map(id => {
        const item = Zotero.Items.get(id);
        const aiData = getItemAIData(id);
        return {
          id,
          title: item?.getField("title"),
          creators: item?.getCreators?.(),
          aiData,
        };
      });
      content = JSON.stringify(data, null, 2);
    } else if (format === "html") {
      content = "<html><body>";
      for (const id of itemIDs) {
        const item = Zotero.Items.get(id);
        const aiData = getItemAIData(id);
        content += `<div class="item">`;
        content += `<h2>${item?.getField("title") || "Untitled"}</h2>`;
        if (aiData?.summary) {
          content += `<p class="summary">${aiData.summary}</p>`;
        }
        if (aiData?.keywords) {
          content += `<p class="keywords">${aiData.keywords.join(", ")}</p>`;
        }
        content += "</div>";
      }
      content += "</body></html>";
    } else {
      // Markdown
      content = "";
      for (const id of itemIDs) {
        const item = Zotero.Items.get(id);
        const aiData = getItemAIData(id);
        content += `## ${item?.getField("title") || "Untitled"}\n\n`;
        if (aiData?.summary) {
          content += `**Summary:** ${aiData.summary}\n\n`;
        }
        if (aiData?.keywords) {
          content += `**Keywords:** ${aiData.keywords.join(", ")}\n\n`;
        }
        content += "---\n\n";
      }
    }

    const extMap = { markdown: "md", html: "html", json: "json" };
    const { exportToFile } = await import("../../utils/filePicker");

    return await exportToFile(
      content,
      `ai-analysis-export.${extMap[format]}`,
      [{ name: format.toUpperCase(), extensions: [extMap[format]] }]
    );
  }

  /**
   * Get formatted body using QuickCopy
   */
  async getFormattedBody(itemID: number, style: string = "APA"): Promise<string | null> {
    const QuickCopy = (Zotero as any).QuickCopy;

    if (QuickCopy && QuickCopy.getFormattedBody) {
      try {
        const result = await QuickCopy.getFormattedBody(itemID, style);
        return result || null;
      } catch (e) {
        log("getFormattedBody failed:", e);
      }
    }

    return null;
  }

  /**
   * Extract year from date string
   */
  private extractYear(dateStr: string): string {
    const match = dateStr.match(/\d{4}/);
    return match ? match[0] : "";
  }

  /**
   * Get available citation styles
   */
  async getAvailableStyles(): Promise<string[]> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.getVisible) {
        return await Styles.getVisible();
      }
      // Default styles
      return ["APA", "MLA", "Chicago", "Harvard", "Vancouver"];
    } catch (e) {
      log("Failed to get available styles:", e);
      return ["APA", "MLA", "Chicago"];
    }
  }
}

// Singleton instance
const quickCopyManager = new QuickCopyManager();

// Export
export default quickCopyManager;
export { QuickCopyManager };
