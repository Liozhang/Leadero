/**
 * Zotero.Cite API Integration
 *
 * Comprehensive citation and bibliography management
 */

import { log } from "../../utils/logger";

/**
 * Citation format type
 */
export type CitationFormat = "author-date" | "numeric" | "note";

/**
 * Export format type
 */
export type ExportFormat = "html" | "text" | "rtf";

/**
 * Citation style information
 */
export interface CitationStyle {
  id: string;
  name: string;
  title: string;
  category?: string;
  fields?: string[];
}

/**
 * Citation result
 */
export interface CitationResult {
  citation: string;
  style: string;
  format: ExportFormat;
}

/**
 * Bibliography entry
 */
export interface BibliographyEntry {
  itemID: number;
  citation: string;
  inTextCitation?: string;
}

/**
 * Citation report item
 */
export interface CitationReportItem {
  item: Zotero.Item;
  citation: string;
  inTextCitation?: string;
  metadata: {
    title: string;
    creators: string;
    year: string;
    type: string;
  };
}

/**
 * Custom CSL style metadata
 */
export interface CustomStyleMetadata {
  name: string;
  cslContent: string;
  installedAt: string;
}

/**
 * Cite Manager
 * Provides comprehensive citation generation, formatting, and management
 */
class CiteManager {
  /**
   * Default citation style
   */
  private readonly DEFAULT_STYLE = "apa";

  /**
   * Cache for custom styles
   */
  private customStylesCache: Map<string, CustomStyleMetadata> = new Map();

  /**
   * Cache for available styles
   */
  private stylesCache: CitationStyle[] | null = null;

  /**
   * Generate a single citation for an item
   * @param itemID - The item ID
   * @param style - Citation style (default: "apa")
   * @returns Promise resolving to the formatted citation string
   */
  async makeCitation(itemID: number, style: string = this.DEFAULT_STYLE): Promise<string> {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item) {
        log(`Item ${itemID} not found`);
        return "";
      }

      // Use Zotero.Cite.makeBibliography for single item
      const result = (Zotero as any).Cite.makeBibliography(
        [item],
        style,
        undefined,
        false,
        true
      );

      if (result && result.length > 0 && result[0][1] && result[0][1].length > 0) {
        return result[0][1][0];
      }

      // Fallback to basic formatting
      return this.formatCitationFallback(item, style);
    } catch (e) {
      log(`Failed to make citation for item ${itemID}:`, e);
      const item = Zotero.Items.get(itemID);
      if (item) {
        return this.formatCitationFallback(item, style);
      }
      return "";
    }
  }

  /**
   * Generate bibliography for multiple items
   * @param itemIDs - Array of item IDs
   * @param style - Citation style (default: "apa")
   * @returns Promise resolving to formatted bibliography string
   */
  async makeBibliography(itemIDs: number[], style: string = this.DEFAULT_STYLE): Promise<string> {
    try {
      const items = await Zotero.Items.getAsync(itemIDs);
      if (items.length === 0) {
        return "";
      }

      // Use Zotero.Cite.makeBibliography
      const result = (Zotero as any).Cite.makeBibliography(
        items,
        style,
        undefined,
        false,
        true
      );

      if (result && result.length > 0 && result[0][1]) {
        return result[0][1].join("\n\n");
      }

      // Fallback: concatenate individual citations
      const citations: string[] = [];
      for (const item of items) {
        citations.push(await this.makeCitation(item.id, style));
      }
      return citations.filter(c => c).join("\n\n");
    } catch (e) {
      log(`Failed to make bibliography:`, e);
      return "";
    }
  }

  /**
   * Generate in-text citation for items
   * @param itemIDs - Array of item IDs
   * @param format - Citation format (author-date, numeric, or note)
   * @returns Promise resolving to formatted in-text citation
   */
  async makeInTextCitation(
    itemIDs: number[],
    format: CitationFormat = "author-date"
  ): Promise<string> {
    try {
      const items = await Zotero.Items.getAsync(itemIDs);
      if (items.length === 0) {
        return "";
      }

      const citationData = items.map(item => {
        const creators = item.getCreators() || [];
        const year = this.extractYear(item.getField("date") || "");

        return {
          itemID: item.id,
          authors: creators.slice(0, 2).map((c: any) => {
            const lastName = c.lastName || "";
            const firstName = c.firstName || "";
            if (format === "author-date") {
              return `${lastName}, ${firstName.charAt(0)}`;
            }
            return lastName;
          }),
          year,
          title: item.getField("title") || "",
        };
      });

      switch (format) {
        case "author-date":
          return this.formatAuthorDate(citationData);
        case "numeric":
          return this.formatNumeric(citationData);
        case "note":
          return this.formatNote(citationData);
        default:
          return this.formatAuthorDate(citationData);
      }
    } catch (e) {
      log(`Failed to make in-text citation:`, e);
      return "";
    }
  }

  /**
   * Get all available citation styles
   * @returns Promise resolving to array of available styles
   */
  async getAvailableStyles(): Promise<CitationStyle[]> {
    try {
      // Return cached styles if available
      if (this.stylesCache) {
        return this.stylesCache;
      }

      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.getVisible) {
        const styles = await Styles.getVisible();

        this.stylesCache = styles.map((s: any) => ({
          id: s.styleID || s,
          name: s.title || s,
          title: s.title || s,
          category: s.category,
          fields: s.field || undefined,
        }));

        return this.stylesCache || [];
      }

      // Fallback to common styles
      this.stylesCache = [
        { id: "apa", name: "APA", title: "American Psychological Association" },
        { id: "mla", name: "MLA", title: "Modern Language Association" },
        { id: "chicago", name: "Chicago", title: "Chicago Manual of Style" },
        { id: "harvard1", name: "Harvard", title: "Harvard Referencing" },
        { id: "vancouver", name: "Vancouver", title: "Vancouver Style" },
        { id: "ieee", name: "IEEE", title: "IEEE Citation Style" },
      ];

      return this.stylesCache;
    } catch (e) {
      log("Failed to get available styles:", e);
      return [];
    }
  }

  /**
   * Get output formats supported by a style
   * @param styleID - The style ID
   * @returns Promise resolving to array of supported formats
   */
  async getStyleOutputFormats(styleID: string): Promise<string[]> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.get) {
        const style = await Styles.get(styleID);
        if (style && style.format) {
          return Object.keys(style.format);
        }
      }

      // Default formats
      return ["html", "text"];
    } catch (e) {
      log(`Failed to get output formats for style ${styleID}:`, e);
      return ["html", "text"];
    }
  }

  /**
   * Get custom label for a style
   * @param styleID - The style ID
   * @returns Custom label string
   */
  getCustomLabel(styleID: string): string {
    const labels: Record<string, string> = {
      apa: "APA (7th edition)",
      mla: "MLA (9th edition)",
      chicago: "Chicago (17th edition)",
      harvard1: "Harvard",
      vancouver: "Vancouver",
      ieee: "IEEE",
    };

    return labels[styleID] || styleID;
  }

  /**
   * Copy citation to clipboard
   * @param itemID - The item ID
   * @param style - Citation style (default: "apa")
   * @returns Promise resolving to success status
   */
  async copyCitation(itemID: number, style: string = this.DEFAULT_STYLE): Promise<boolean> {
    try {
      const citation = await this.makeCitation(itemID, style);
      if (!citation) {
        return false;
      }

      const clipboard = Zotero.getMainWindow()?.navigator.clipboard;
      if (clipboard) {
        await clipboard.writeText(citation);
        log(`Copied citation for item ${itemID} to clipboard`);
        return true;
      }

      return false;
    } catch (e) {
      log(`Failed to copy citation for item ${itemID}:`, e);
      return false;
    }
  }

  /**
   * Copy bibliography to clipboard
   * @param itemIDs - Array of item IDs
   * @param style - Citation style (default: "apa")
   * @returns Promise resolving to success status
   */
  async copyBibliography(itemIDs: number[], style: string = this.DEFAULT_STYLE): Promise<boolean> {
    try {
      const bibliography = await this.makeBibliography(itemIDs, style);
      if (!bibliography) {
        return false;
      }

      const clipboard = Zotero.getMainWindow()?.navigator.clipboard;
      if (clipboard) {
        await clipboard.writeText(bibliography);
        log(`Copied bibliography for ${itemIDs.length} items to clipboard`);
        return true;
      }

      return false;
    } catch (e) {
      log("Failed to copy bibliography:", e);
      return false;
    }
  }

  /**
   * Copy in-text citation to clipboard
   * @param itemIDs - Array of item IDs
   * @returns Promise resolving to success status
   */
  async copyInTextCitation(itemIDs: number[]): Promise<boolean> {
    try {
      const citation = await this.makeInTextCitation(itemIDs, "author-date");
      if (!citation) {
        return false;
      }

      const clipboard = Zotero.getMainWindow()?.navigator.clipboard;
      if (clipboard) {
        await clipboard.writeText(citation);
        log(`Copied in-text citation for ${itemIDs.length} items to clipboard`);
        return true;
      }

      return false;
    } catch (e) {
      log("Failed to copy in-text citation:", e);
      return false;
    }
  }

  /**
   * Preview citation without copying
   * @param itemID - The item ID
   * @param style - Citation style (default: "apa")
   * @returns Formatted citation string
   */
  previewCitation(itemID: number, style: string = this.DEFAULT_STYLE): string {
    // Synchronous preview - may not always work due to async nature
    const item = Zotero.Items.get(itemID);
    if (!item) {
      return "";
    }

    try {
      const result = (Zotero as any).Cite.makeBibliography(
        [item],
        style,
        undefined,
        false,
        true
      );

      if (result && result.length > 0 && result[0][1] && result[0][1].length > 0) {
        return result[0][1][0];
      }
    } catch (e) {
      log(`Failed to preview citation for item ${itemID}:`, e);
    }

    return this.formatCitationFallback(item, style);
  }

  /**
   * Preview bibliography without copying
   * @param itemIDs - Array of item IDs
   * @param style - Citation style (default: "apa")
   * @returns Formatted bibliography string
   */
  previewBibliography(itemIDs: number[], style: string = this.DEFAULT_STYLE): string {
    const items = itemIDs.map(id => Zotero.Items.get(id)).filter(Boolean) as Zotero.Item[];

    if (items.length === 0) {
      return "";
    }

    try {
      const result = (Zotero as any).Cite.makeBibliography(
        items,
        style,
        undefined,
        false,
        true
      );

      if (result && result.length > 0 && result[0][1]) {
        return result[0][1].join("\n\n");
      }
    } catch (e) {
      log("Failed to preview bibliography:", e);
    }

    // Fallback
    return items.map(item => this.formatCitationFallback(item, style)).join("\n\n");
  }

  /**
   * Export citations in specified format
   * @param itemIDs - Array of item IDs
   * @param style - Citation style
   * @param format - Export format (html, text, or rtf)
   * @returns Promise resolving to formatted citation string
   */
  async exportCitations(
    itemIDs: number[],
    style: string,
    format: ExportFormat = "text"
  ): Promise<string> {
    try {
      const items = await Zotero.Items.getAsync(itemIDs);
      if (items.length === 0) {
        return "";
      }

      // Use Zotero's QuickCopy for different formats
      const QuickCopy = (Zotero as any).QuickCopy;
      if (QuickCopy && QuickCopy.getContentFromItems) {
        const result = await QuickCopy.getContentFromItems(items, style, format);
        if (result && result.length > 0) {
          return result.map((r: any) => r[1]).join("\n\n");
        }
      }

      // Fallback to makeBibliography
      const bibliography = await this.makeBibliography(itemIDs, style);

      if (format === "html") {
        return `<div class="citations">\n${bibliography.split("\n\n").map(c => `  <p>${c}</p>`).join("\n")}\n</div>`;
      }

      return bibliography;
    } catch (e) {
      log("Failed to export citations:", e);
      return "";
    }
  }

  /**
   * Generate citation report for multiple items
   * @param items - Array of items with their citations
   * @returns Promise resolving to formatted report string
   */
  async generateCitationReport(
    items: Array<{ item: Zotero.Item; citation: string }>
  ): Promise<string> {
    const report: CitationReportItem[] = [];

    for (const { item, citation } of items) {
      const creators = item.getCreators() || [];
      const authors = creators.slice(0, 3).map((c: any) => {
        const lastName = c.lastName || "";
        const firstName = c.firstName || "";
        return `${lastName}, ${firstName}`;
      }).join("; ");

      report.push({
        item,
        citation,
        metadata: {
          title: item.getField("title") || "",
          creators: authors,
          year: this.extractYear(item.getField("date") || ""),
          type: item.getField("itemType") || "",
        },
      });
    }

    // Format report as markdown
    const lines: string[] = [];
    lines.push("# Citation Report\n");
    lines.push(`Generated: ${new Date().toLocaleString()}\n`);
    lines.push(`Total Items: ${report.length}\n`);
    lines.push("---\n");

    for (let i = 0; i < report.length; i++) {
      const entry = report[i];
      lines.push(`## ${i + 1}. ${entry.metadata.title}\n`);
      lines.push(`**Citation:** ${entry.citation}\n`);
      lines.push(`**Authors:** ${entry.metadata.creators}\n`);
      lines.push(`**Year:** ${entry.metadata.year}\n`);
      lines.push(`**Type:** ${entry.metadata.type}\n`);
      lines.push("");
    }

    return lines.join("\n");
  }

  /**
   * Add custom CSL style
   * @param name - Style name
   * @param cslContent - CSL XML content
   * @returns Promise resolving to success status
   */
  async addCustomStyle(name: string, cslContent: string): Promise<boolean> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.install) {
        // Create a temporary file for the style
        const tempFile = Zotero.getTempDirectory();
        const tempPath = tempFile.path;
        const styleFile = PathUtils.join(tempPath, `${name}.csl`);

        await IOUtils.writeUTF8(styleFile, cslContent);

        await Styles.install(styleFile);

        // Clean up temp file
        await IOUtils.remove(styleFile);

        // Cache the custom style metadata
        this.customStylesCache.set(name, {
          name,
          cslContent,
          installedAt: new Date().toISOString(),
        });

        // Clear styles cache
        this.stylesCache = null;

        log(`Successfully installed custom style: ${name}`);
        return true;
      }

      log("Styles.install API not available");
      return false;
    } catch (e) {
      log(`Failed to add custom style ${name}:`, e);
      return false;
    }
  }

  /**
   * Remove custom style
   * @param name - Style name
   * @returns Promise resolving to success status
   */
  async removeCustomStyle(name: string): Promise<boolean> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.remove) {
        await Styles.remove(name);

        // Remove from cache
        this.customStylesCache.delete(name);

        // Clear styles cache
        this.stylesCache = null;

        log(`Successfully removed custom style: ${name}`);
        return true;
      }

      log("Styles.remove API not available");
      return false;
    } catch (e) {
      log(`Failed to remove custom style ${name}:`, e);
      return false;
    }
  }

  /**
   * Clean citation format
   * @param citation - Citation string to clean
   * @returns Cleaned citation string
   */
  cleanCitation(citation: string): string {
    return citation
      .replace(/\s+/g, " ")  // Normalize whitespace
      .replace(/\s+([.,;:])/, "$1")  // Remove space before punctuation
      .replace(/&amp;/g, "&")  // Unescape HTML entities
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .trim();
  }

  /**
   * Format multiple citations with separator
   * @param citations - Array of citation strings
   * @param separator - Separator string
   * @returns Formatted citations string
   */
  formatMultipleCitations(citations: string[], separator: string = "; "): string {
    return citations
      .filter(c => c && c.trim())
      .map(c => this.cleanCitation(c))
      .join(separator);
  }

  /**
   * Get bibliography entries for items
   * @param itemIDs - Array of item IDs
   * @param style - Citation style (default: "apa")
   * @returns Promise resolving to array of bibliography entries
   */
  async getBibliographyEntries(
    itemIDs: number[],
    style: string = this.DEFAULT_STYLE
  ): Promise<BibliographyEntry[]> {
    const entries: BibliographyEntry[] = [];

    for (const itemID of itemIDs) {
      const citation = await this.makeCitation(itemID, style);
      const inTextCitation = await this.makeInTextCitation([itemID], "author-date");

      entries.push({
        itemID,
        citation,
        inTextCitation,
      });
    }

    return entries;
  }

  /**
   * Search styles by name or title
   * @param query - Search query
   * @returns Promise resolving to matching styles
   */
  async searchStyles(query: string): Promise<CitationStyle[]> {
    const allStyles = await this.getAvailableStyles();
    const lowerQuery = query.toLowerCase();

    return allStyles.filter(style =>
      style.name.toLowerCase().includes(lowerQuery) ||
      style.title.toLowerCase().includes(lowerQuery) ||
      style.id.toLowerCase().includes(lowerQuery)
    );
  }

  // ============================================================================
  // Private Helper Methods
  // ============================================================================

  /**
   * Extract year from date string
   * @param dateStr - Date string
   * @returns Year string or empty string
   */
  private extractYear(dateStr: string): string {
    const match = dateStr.match(/\d{4}/);
    return match ? match[0] : "";
  }

  /**
   * Format citation as fallback when Zotero.Cite fails
   * @param item - Zotero item
   * @param style - Citation style
   * @returns Formatted citation string
   */
  private formatCitationFallback(item: Zotero.Item, style: string): string {
    try {
      const creators = item.getCreators() || [];
      const authors = creators.slice(0, 3).map((c: any) => {
        const lastName = c.lastName || "";
        const firstName = c.firstName || "";
        const initials = firstName ? ` ${firstName.split(" ").map((n: string) => n[0]).join(".")}.` : "";
        return `${lastName}${initials}`;
      }).join(", ");

      const year = this.extractYear(item.getField("date") || "");
      const title = item.getField("title") || "";
      const itemType = item.getField("itemType") || "";

      switch (style.toLowerCase()) {
        case "mla":
          const mlaAuthors = creators.slice(0, 3).map((c: any) => {
            const lastName = c.lastName || "";
            const firstName = c.firstName || "";
            return `${firstName} ${lastName}`;
          }).join(", ");
          return `${mlaAuthors.length > 3 ? `${mlaAuthors.split(", ")[0]} et al.` : mlaAuthors}. "${title}." ${year}.`;

        case "chicago":
          const chicagoAuthors = creators.slice(0, 3).map((c: any) => {
            const lastName = c.lastName || "";
            const firstName = c.firstName || "";
            return `${lastName}, ${firstName}`;
          }).join(", ");
          return `${chicagoAuthors}. "${title}." ${year}.`;

        case "harvard1":
          return `${authors} (${year}) ${title}.`;

        case "vancouver":
          const vancAuthors = creators.slice(0, 6).map((c: any) => c.lastName || "").join(", ");
          return `${vancAuthors}${creators.length > 6 ? " et al" : ""}. ${title}. ${year};`;

        case "ieee":
          const ieeeAuthors = creators.slice(0, 6).map((c: any) => {
            const initials = c.firstName ? c.firstName.split(" ").map((n: string) => n[0].toUpperCase()).join(". ") + "." : "";
            const lastName = c.lastName || "";
            return `${initials} ${lastName}`;
          }).join(", ");
          return `${ieeeAuthors}, "${title}," ${year}.`;

        default: // APA
          return `${authors} (${year}). ${title}.`;
      }
    } catch (e) {
      log("Failed to format fallback citation:", e);
      return "";
    }
  }

  /**
   * Format author-date citation
   * @param citationData - Citation data array
   * @returns Formatted in-text citation string
   */
  private formatAuthorDate(citationData: Array<{
    itemID: number;
    authors: string[];
    year: string;
    title: string;
  }>): string {
    if (citationData.length === 1) {
      const data = citationData[0];
      const author = data.authors.length > 0 ? data.authors[0].split(",")[0].trim() : "";
      return `(${author}, ${data.year})`;
    }

    const parts = citationData.map(data => {
      const author = data.authors.length > 0 ? data.authors[0].split(",")[0].trim() : "";
      return `${author} ${data.year}`;
    });

    return `(${parts.join("; ")})`;
  }

  /**
   * Format numeric citation
   * @param citationData - Citation data array
   * @returns Formatted in-text citation string
   */
  private formatNumeric(citationData: Array<{
    itemID: number;
    authors: string[];
    year: string;
    title: string;
  }>): string {
    if (citationData.length === 1) {
      return "[1]";
    }

    return `[1-${citationData.length}]`;
  }

  /**
   * Format note citation
   * @param citationData - Citation data array
   * @returns Formatted in-text citation string
   */
  private formatNote(citationData: Array<{
    itemID: number;
    authors: string[];
    year: string;
    title: string;
  }>): string {
    if (citationData.length === 1) {
      const data = citationData[0];
      const author = data.authors.length > 0 ? data.authors[0] : "Unknown";
      return `${author}, ${data.title}`;
    }

    const parts = citationData.map(data => {
      const author = data.authors.length > 0 ? data.authors[0] : "Unknown";
      return `${author}, ${data.title}`;
    });

    return parts.join("; ");
  }
}

// Singleton instance
const citeManager = new CiteManager();

// Export
export default citeManager;
export { CiteManager };
