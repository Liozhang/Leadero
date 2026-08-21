/**
 * Zotero.Cite API Integration
 *
 * Comprehensive citation and bibliography management
 */

import { isNumericStyle } from "./cslStyleUtils";

export type CitationFormat = "author-date" | "numeric" | "note";

export type ExportFormat = "html" | "text" | "rtf";

export interface CitationStyle {
  id: string;
  name: string;
  title: string;
  category?: string;
  fields?: string[];
}

export interface CitationResult {
  citation: string;
  style: string;
  format: ExportFormat;
}

export interface BibliographyEntry {
  itemID: number;
  citation: string;
  inTextCitation?: string;
}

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
  private readonly DEFAULT_STYLE = "apa";

  private customStylesCache: Map<string, CustomStyleMetadata> = new Map();

  private stylesCache: CitationStyle[] | null = null;

  /** Timestamp when stylesCache was populated — used for 5-minute TTL */
  private stylesCacheTimestamp = 0;

  /**
   * Generate a single citation for an item using Zotero's CSL engine
   * @param itemID - The item ID
   * @param style - Citation style (default: "apa")
   * @returns Promise resolving to the formatted citation string
   */
  async makeCitation(itemID: number, style: string = this.DEFAULT_STYLE): Promise<string> {
    const item = Zotero.Items.get(itemID);
    if (!item) return "";

    try {
      const Styles = Zotero.Styles;
      if (!Styles) return this.formatCitationFallback(item, style);

      const zStyle = Styles.get(style);
      if (!zStyle) return this.formatCitationFallback(item, style);

      const locale = Zotero.locale || 'en-US';
      const cslEngine = zStyle.getCiteProc(locale, 'text', { cache: true });

      try {
        cslEngine.updateItems([item.id]);
        const citation = cslEngine.previewCitationCluster(
          { citationItems: [{ id: item.id }], properties: {} },
          [], [], 'text'
        );
        return citation || this.formatCitationFallback(item, style);
      } finally {
        cslEngine.free();
      }
    } catch (_e) {
      return this.formatCitationFallback(item, style);
    }
  }

  /**
   * Generate bibliography for multiple items using Zotero's CSL engine
   * @param itemIDs - Array of item IDs
   * @param style - Citation style (default: "apa")
   * @returns Promise resolving to formatted bibliography string
   */
  async makeBibliography(itemIDs: number[], style: string = this.DEFAULT_STYLE): Promise<string> {
    const items = itemIDs.map(id => Zotero.Items.get(id)).filter(Boolean) as Zotero.Item[];
    if (items.length === 0) return "";

    try {
      const Styles = Zotero.Styles;
      if (!Styles) return this.concatenateFallback(items, style);

      const zStyle = Styles.get(style);
      if (!zStyle) return this.concatenateFallback(items, style);

      const locale = Zotero.locale || 'en-US';
      const cslEngine = zStyle.getCiteProc(locale, 'text', { cache: true });

      try {
        const text = Zotero.Cite.makeFormattedBibliographyOrCitationList(
          cslEngine, items, 'text'
        );
        return text || this.concatenateFallback(items, style);
      } finally {
        cslEngine.free();
      }
    } catch (e) {
      // Log the underlying failure so callers can distinguish a real CSL
      // bibliography from the simplified fallback. Without this log the
      // fallback was completely silent, which made production support
      // effectively blind to CSL engine failures.
      Zotero.debug(`[Leadero] CiteManager bibliography CSL failed, using fallback: ${e}`);
      return this.concatenateFallback(items, style);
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
    } catch (_e) {
      return "";
    }
  }

  /**
   * Get all available citation styles
   * @returns Promise resolving to array of available styles
   */
  async getAvailableStyles(): Promise<CitationStyle[]> {
    try {
      // Return cached styles if available and not expired (5-minute TTL)
      if (this.stylesCache && (Date.now() - this.stylesCacheTimestamp) < 5 * 60 * 1000) {
        return this.stylesCache;
      }

      const Styles = Zotero.Styles;
      if (Styles && Styles.getVisible) {
        const styles = await Styles.getVisible();

        this.stylesCache = styles.map((s: any) => ({
          id: s.styleID || s,
          name: s.title || s,
          title: s.title || s,
          category: s.category,
          fields: s.field || undefined,
        }));
        this.stylesCacheTimestamp = Date.now();

        return this.stylesCache || [];
      }

      this.stylesCache = [
        { id: "apa", name: "APA", title: "American Psychological Association" },
        { id: "mla", name: "MLA", title: "Modern Language Association" },
        { id: "chicago", name: "Chicago", title: "Chicago Manual of Style" },
        { id: "harvard1", name: "Harvard", title: "Harvard Referencing" },
        { id: "vancouver", name: "Vancouver", title: "Vancouver Style" },
        { id: "ieee", name: "IEEE", title: "IEEE Citation Style" },
      ];
      this.stylesCacheTimestamp = Date.now();

      return this.stylesCache;
    } catch (_e) {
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
      const Styles = Zotero.Styles;
      if (Styles && Styles.get) {
        const style = Styles.get(styleID);
        if (style && style.format) {
          return Object.keys(style.format);
        }
      }

      return ["html", "text"];
    } catch (_e) {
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
      gb7714: "GB/T 7714-2015",
      "gb7714-2015": "GB/T 7714-2015",
      "gb7714-2015-numeric": "GB/T 7714-2015 (Numeric)",
      "gb7714-2015-author-date": "GB/T 7714-2015 (Author-Date)",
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
        return true;
      }

      return false;
    } catch (_e) {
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
        return true;
      }

      return false;
    } catch (_e) {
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
        return true;
      }

      return false;
    } catch (_e) {
      return false;
    }
  }

  /**
   * Preview citation without copying (synchronous)
   * @param itemID - The item ID
   * @param style - Citation style (default: "apa")
   * @returns Formatted citation string
   */
  previewCitation(itemID: number, style: string = this.DEFAULT_STYLE): string {
    const item = Zotero.Items.get(itemID);
    if (!item) return "";

    try {
      const Styles = Zotero.Styles;
      if (!Styles) return this.formatCitationFallback(item, style);

      const zStyle = Styles.get(style);
      if (!zStyle) return this.formatCitationFallback(item, style);

      const locale = Zotero.locale || 'en-US';
      const cslEngine = zStyle.getCiteProc(locale, 'text', { cache: true });

      try {
        cslEngine.updateItems([item.id]);
        const citation = cslEngine.previewCitationCluster(
          { citationItems: [{ id: item.id }], properties: {} },
          [], [], 'text'
        );
        return citation || this.formatCitationFallback(item, style);
      } finally {
        cslEngine.free();
      }
    } catch (_e) {
      return this.formatCitationFallback(item, style);
    }
  }

  /**
   * Preview bibliography without copying (synchronous)
   * @param itemIDs - Array of item IDs
   * @param style - Citation style (default: "apa")
   * @returns Formatted bibliography string
   */
  previewBibliography(itemIDs: number[], style: string = this.DEFAULT_STYLE): string {
    const items = itemIDs.map(id => Zotero.Items.get(id)).filter(Boolean) as Zotero.Item[];
    if (items.length === 0) return "";

    try {
      const Styles = Zotero.Styles;
      if (!Styles) return this.concatenateFallback(items, style);

      const zStyle = Styles.get(style);
      if (!zStyle) return this.concatenateFallback(items, style);

      const locale = Zotero.locale || 'en-US';
      const cslEngine = zStyle.getCiteProc(locale, 'text', { cache: true });

      try {
        const text = Zotero.Cite.makeFormattedBibliographyOrCitationList(
          cslEngine, items, 'text'
        );
        return text || this.concatenateFallback(items, style);
      } finally {
        cslEngine.free();
      }
    } catch (e) {
      // Log the underlying failure so callers can distinguish a real CSL
      // bibliography from the simplified fallback. Without this log the
      // fallback was completely silent, which made production support
      // effectively blind to CSL engine failures.
      Zotero.debug(`[Leadero] CiteManager bibliography CSL failed, using fallback: ${e}`);
      return this.concatenateFallback(items, style);
    }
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

      const Styles = Zotero.Styles;
      if (!Styles) return await this.makeBibliography(itemIDs, style);

      const zStyle = Styles.get(style);
      if (!zStyle) return await this.makeBibliography(itemIDs, style);

      const locale = Zotero.locale || 'en-US';
      const cslFormat = format === 'html' ? 'html' : format === 'rtf' ? 'rtf' : 'text';
      const cslEngine = zStyle.getCiteProc(locale, cslFormat, { cache: true });

      try {
        return Zotero.Cite.makeFormattedBibliographyOrCitationList(
          cslEngine, items, cslFormat
        );
      } finally {
        cslEngine.free();
      }
    } catch (e) {
      Zotero.debug(`[Leadero] CiteManager exportCitations failed: ${e}`);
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
          type: (item as any).itemType || "",
        },
      });
    }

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
      const Styles = Zotero.Styles;
      if (Styles && Styles.install) {
        // Zotero 7+ uses object format: {string: cslContent}
        await Styles.install({ string: cslContent }, name, true);

        // Cache the custom style metadata
        this.customStylesCache.set(name, {
          name,
          cslContent,
          installedAt: new Date().toISOString(),
        });

        this.stylesCache = null;

        return true;
      }

      return false;
    } catch (_e) {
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
      // M-21: `Zotero.Styles.remove` does not exist (verified against Zotero 7
      // styles.js) — deletion is an INSTANCE method: `Zotero.Styles.get(id).remove()`.
      // The old guard was therefore always false and this silently no-oped.
      const Styles = Zotero.Styles;
      const style = Styles?.get?.(name);
      if (Styles && style && typeof style.remove === "function") {
        await style.remove();

        this.customStylesCache.delete(name);

        this.stylesCache = null;

        return true;
      }

      Zotero.debug(`[Leadero] removeCustomStyle: style not found: ${name}`);
      return false;
    } catch (_e) {
      Zotero.debug(`[Leadero] removeCustomStyle error: ${_e}`);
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
  // ============================================================================

  /**
   * Concatenate fallback citations for multiple items
   */
  private concatenateFallback(items: Zotero.Item[], style: string): string {
    return items
      .map(item => this.formatCitationFallback(item, style))
      .filter(c => c)
      .join("\n\n");
  }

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
      // FIX: itemType is a Zotero property, NOT a field — getField("itemType")
      // always returns "". Must use item.itemType directly.
      const itemType = (item as any).itemType || "";
      const pubTitle = item.getField("publicationTitle") || "";
      const vol = item.getField("volume") || "";
      const issue = item.getField("issue") || "";
      const pages = item.getField("pages") || "";

      switch (style.toLowerCase()) {
        case "mla": {
          // FIX: check creators.length (array), not mlaAuthors.length (string chars)
          if (creators.length > 3) {
            const first = creators[0];
            return `${first.firstName || ""} ${first.lastName || ""} et al. "${title}." ${pubTitle ? `${pubTitle}, ` : ""}${vol ? `vol. ${vol}, ` : ""}no. ${issue || ""}, ${year}.`;
          }
          const mlaAuthors = creators.slice(0, 3).map((c: any) => `${c.firstName || ""} ${c.lastName || ""}`).join(", ");
          return `${mlaAuthors}. "${title}." ${pubTitle ? `${pubTitle}, ` : ""}${vol ? `vol. ${vol}, ` : ""}no. ${issue || ""}, ${year}.`;
        }

        case "chicago": {
          const chicagoAuthors = creators.slice(0, 3).map((c: any) => `${c.lastName || ""}, ${c.firstName || ""}`).join(", ");
          return `${chicagoAuthors}. "${title}." ${pubTitle} ${vol ? `${vol}` : ""}${issue ? `, no. ${issue}` : ""} (${year})${pages ? `: ${pages}` : ""}.`;
        }

        case "harvard1":
          return `${authors} (${year}) ${title}. ${pubTitle ? `${pubTitle}, ` : ""}${vol ? `${vol}` : ""}${issue ? `(${issue})` : ""}${pages ? `, pp. ${pages}` : ""}.`;

        case "vancouver": {
          const vancAuthors = creators.slice(0, 6).map((c: any) => c.lastName || "").join(", ");
          return `${vancAuthors}${creators.length > 6 ? " et al" : ""}. ${title}. ${pubTitle ? `${pubTitle}. ` : ""}${year};${vol ? `${vol}` : ""}${issue ? `(${issue})` : ""}${pages ? `:${pages}` : ""}.`;
        }

        case "ieee": {
          const ieeeAuthors = creators.slice(0, 6).map((c: any) => {
            const initials = c.firstName ? c.firstName.split(" ").map((n: string) => n[0].toUpperCase()).join(". ") + "." : "";
            const lastName = c.lastName || "";
            return `${initials} ${lastName}`;
          }).join(", ");
          return `${ieeeAuthors}, "${title}," ${pubTitle ? `${pubTitle}, ` : ""}${vol ? `vol. ${vol}, ` : ""}no. ${issue || ""}, pp. ${pages || ""}, ${year}.`;
        }

        case "gb7714":
        case "gb7714-2015":
        case "gb7714-2015-numeric":
        case "gb7714-2015-author-date": {
          // FIX: add "等" suffix when >3 authors (GB/T 7714 requirement)
          const gbAuthors = creators.slice(0, 3).map((c: any) => c.lastName || "").join(", ")
            + (creators.length > 3 ? ", 等" : "");
          const location = [vol, issue ? `(${issue})` : "", pages ? `:${pages}` : ""].filter(Boolean).join("");
          const gbType = itemType === "journalArticle" ? "[J]" : itemType === "conferencePaper" ? "[C]" : "[M]";
          return `${gbAuthors}. ${title}${gbType}. ${pubTitle}, ${year}${location ? `, ${location}` : ""}.`;
        }

        default: // APA
          return `${authors} (${year}). ${title}. ${pubTitle ? `${pubTitle}, ` : ""}${vol ? `${vol}` : ""}${issue ? `(${issue})` : ""}${pages ? `, ${pages}` : ""}.`;
      }
    } catch (_e) {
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

  /**
   * Batch in-text citation resolution for multiple items in one CSL engine pass.
   *
   * - Numeric styles (IEEE / Vancouver / GB/T 7714 numeric): citeproc's single-item
   *   `previewCitationCluster` cannot produce correct document-wide ordering, so the
   *   caller-supplied first-appearance order assigns `[1] [2] …`.
   * - Author-date styles (APA etc.): one `getCiteProc` engine → `updateItems(all)` →
   *   per-item `previewCitationCluster`; engine freed once.
   * - Engine unavailable / per-item failure: falls back to `makeCitation` (which itself
   *   falls back to `formatCitationFallback`, covering the gb7714 family).
   *
   * @param orderedIds itemIds in first-appearance order (drives numeric numbering)
   * @returns map { itemId → formatted in-text string }. Missing items are omitted.
   */
  async resolveCitations(
    orderedIds: number[],
    style: string = this.DEFAULT_STYLE,
  ): Promise<Record<number, string>> {
    const out: Record<number, string> = {};
    if (!orderedIds?.length) return out;

    const items = orderedIds.map((id) => Zotero.Items.get(id));
    const present = orderedIds
      .map((id, i) => ({ id, item: items[i] }))
      .filter((e) => e.item);
    if (present.length === 0) return out;

    // Numeric styles: number by first-appearance order of PRESENT items.
    if (isNumericStyle(style)) {
      present.forEach((e, i) => {
        out[e.id] = `[${i + 1}]`;
      });
      return out;
    }

    // Author-date: single CSL engine over all present items.
    try {
      const Styles = Zotero.Styles;
      const zStyle = Styles?.get?.(style);
      if (Styles && zStyle) {
        const cslEngine = zStyle.getCiteProc(Zotero.locale || "en-US", "text", {
          cache: true,
        });
        try {
          cslEngine.updateItems(present.map((e) => e.id));
          for (const e of present) {
            try {
              const s = cslEngine.previewCitationCluster(
                { citationItems: [{ id: e.id }], properties: {} },
                [],
                [],
                "text",
              );
              out[e.id] = s || (await this.makeCitation(e.id, style));
            } catch (err) {
              Zotero.debug("[Leadero] CiteManager: " + err);
              out[e.id] = await this.makeCitation(e.id, style);
            }
          }
          return out;
        } finally {
          cslEngine.free();
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] CiteManager: " + e);
      /* fall through to per-item makeCitation */
    }

    for (const e of present) {
      try {
        out[e.id] = await this.makeCitation(e.id, style);
      } catch (err) {
        Zotero.debug("[Leadero] CiteManager: " + err);
        /* omit unresolved */
      }
    }
    return out;
  }
}

const citeManager = new CiteManager();

export default citeManager;
export { CiteManager };
