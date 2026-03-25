/**
 * Zotero Styles API Integration
 *
 * Citation style management with enhanced functionality for style retrieval,
 * custom styles, validation, conversion, caching, and search.
 */

import { log } from "../../utils/logger";

/**
 * Style information structure
 */
export interface StyleInfo {
  id: string;
  name: string;
  title: string;
  category: string;
}

/**
 * Style detail structure
 */
export interface StyleDetail {
  csl: string;
  dependencies: string[];
}

/**
 * Validation result for CSL content
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Export format information
 */
export interface ExportFormat {
  format: string;
  label: string;
}

/**
 * Style cache entry
 */
interface StyleCacheEntry {
  csl: string;
  dependencies: string[];
  timestamp: number;
}

/**
 * Style manager with comprehensive style management capabilities
 */
class StylesManager {
  private styleCache: Map<string, StyleCacheEntry> = new Map();
  private readonly CACHE_TTL = 3600000; // 1 hour in milliseconds

  /**
   * Get all available citation styles
   */
  async getAvailableStyles(): Promise<Array<{ id: string; title: string }>> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.getVisible) {
        const styles = await Styles.getVisible();
        return styles.map((s: string) => ({
          id: s,
          title: s,
        }));
      }

      // Fallback to common styles
      return [
        { id: "apa", title: "APA" },
        { id: "mla", title: "MLA" },
        { id: "chicago", title: "Chicago" },
        { id: "harvard1", title: "Harvard" },
        { id: "vancouver", title: "Vancouver" },
      ];
    } catch (e) {
      log("Failed to get available styles:", e);
      return [];
    }
  }

  /**
   * Get all styles with detailed information
   */
  async getAllStyles(): Promise<StyleInfo[]> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.getVisible) {
        const styles = await Styles.getVisible();
        const result: StyleInfo[] = [];

        for (const styleId of styles) {
          const style = await this.getStyleByID(styleId);
          if (style) {
            result.push({
              id: styleId,
              name: this.getStyleName(styleId),
              title: this.getStyleName(styleId),
              category: this.categorizeStyle(styleId),
            });
          }
        }

        return result;
      }

      // Fallback to common styles
      return [
        { id: "apa", name: "APA", title: "APA", category: "social-science" },
        { id: "mla", name: "MLA", title: "MLA", category: "humanities" },
        { id: "chicago", name: "Chicago", title: "Chicago", category: "humanities" },
        { id: "harvard1", name: "Harvard", title: "Harvard", category: "general" },
        { id: "vancouver", name: "Vancouver", title: "Vancouver", category: "science" },
      ];
    } catch (e) {
      log("Failed to get all styles:", e);
      return [];
    }
  }

  /**
   * Get style CSL content and dependencies by ID
   */
  async getStyleByID(styleID: string): Promise<StyleDetail | null> {
    try {
      // Check cache first
      const cached = this.styleCache.get(styleID);
      if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
        return {
          csl: cached.csl,
          dependencies: cached.dependencies,
        };
      }

      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.get) {
        const style = await Styles.get(styleID);
        if (!style) {
          log(`Style ${styleID} not found`);
          return null;
        }

        const csl = await style.getCiteProc("en");
        const dependencies = await this.getStyleDependencies(styleID);

        // Cache the result
        this.styleCache.set(styleID, {
          csl: csl || "",
          dependencies,
          timestamp: Date.now(),
        });

        return {
          csl: csl || "",
          dependencies,
        };
      }

      log("Styles.get API not available");
      return null;
    } catch (e) {
      log(`Failed to get style ${styleID}:`, e);
      return null;
    }
  }

  /**
   * Get styles by category
   */
  async getStylesByCategory(category: string): Promise<Array<{ id: string; name: string }>> {
    try {
      const allStyles = await this.getAllStyles();
      return allStyles
        .filter(style => style.category === category.toLowerCase())
        .map(style => ({
          id: style.id,
          name: style.name,
        }));
    } catch (e) {
      log(`Failed to get styles for category ${category}:`, e);
      return [];
    }
  }

  /**
   * Format citation using specific style
   */
  async formatCitation(
    itemID: number,
    style: string = "apa"
  ): Promise<string> {
    try {
      const QuickCopy = (Zotero as any).QuickCopy;
      if (QuickCopy && QuickCopy.getFormattedBody) {
        return await QuickCopy.getFormattedBody(itemID, style);
      }

      // Fallback: simple format
      const item = Zotero.Items.get(itemID);
      if (!item) return "";

      const creators = item.getCreators?.() || [];
      const authors = creators.slice(0, 2).map((c: any) => {
        const lastName = c.lastName || "";
        const firstNameInitials = c.firstName ? ` ${c.firstName[0]}.` : "";
        return `${lastName}${firstNameInitials}`;
      }).join(", ");

      const year = this.extractYear(item.getField("date") || "");
      const title = item.getField("title") || "";

      switch (style.toLowerCase()) {
        case "mla":
          return `${authors.length > 3 ? `${authors[0]} et al.` : authors}. "${title}."`;
        case "chicago":
          return `${authors}. "${title}."`;
        default: // APA
          return `${authors} (${year}). ${title}.`;
      }
    } catch (e) {
      log(`Failed to format citation for item ${itemID}:`, e);
      return "";
    }
  }

  /**
   * Install a style by ID
   */
  async installStyle(styleID: string): Promise<boolean> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.install) {
        // Install from Zotero style repository
        const styleURL = `https://www.zotero.org/styles/${styleID}`;
        await Styles.install(styleURL);
        log(`Installed style ${styleID} from repository`);

        // Clear cache after installation
        this.clearStyleCache();
        return true;
      }

      log("Styles.install API not available");
      return false;
    } catch (e) {
      log(`Failed to install style ${styleID}:`, e);
      return false;
    }
  }

  /**
   * Uninstall a style by ID
   */
  async uninstallStyle(styleID: string): Promise<boolean> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.remove) {
        await Styles.remove(styleID);
        log(`Uninstalled style ${styleID}`);

        // Remove from cache
        this.styleCache.delete(styleID);
        return true;
      }

      log("Styles.remove API not available");
      return false;
    } catch (e) {
      log(`Failed to uninstall style ${styleID}:`, e);
      return false;
    }
  }

  /**
   * Add a custom CSL style
   */
  async addCustomStyle(cslContent: string): Promise<string> {
    try {
      // Validate the CSL content first
      const validation = this.validateCSL(cslContent);
      if (!validation.valid) {
        throw new Error(`Invalid CSL content: ${validation.errors.join(", ")}`);
      }

      // Extract style ID from CSL content
      const styleIdMatch = cslContent.match(/<style[^>]*id="([^"]+)"/);
      const styleId = styleIdMatch ? styleIdMatch[1] : `custom-${Date.now()}`;

      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.install) {
        // Create a temporary file for the custom style
        const tempPath = PathUtils.join(
          Zotero.getTempDirectory().path,
          `${styleId}.csl`
        );
        await IOUtils.writeUTF8(tempPath, cslContent);

        // Install the custom style
        await Styles.install(tempPath);
        log(`Added custom style ${styleId}`);

        // Clear cache
        this.clearStyleCache();

        return styleId;
      }

      throw new Error("Styles.install API not available");
    } catch (e) {
      log("Failed to add custom style:", e);
      throw e;
    }
  }

  /**
   * Update an existing custom style
   */
  async updateCustomStyle(styleID: string, cslContent: string): Promise<boolean> {
    try {
      // Validate the CSL content first
      const validation = this.validateCSL(cslContent);
      if (!validation.valid) {
        log(`Invalid CSL content for update: ${validation.errors.join(", ")}`);
        return false;
      }

      // Check if style is installed
      if (!this.isStyleInstalled(styleID)) {
        log(`Style ${styleID} is not installed`);
        return false;
      }

      // Uninstall existing version
      await this.uninstallStyle(styleID);

      // Add updated version
      try {
        await this.addCustomStyle(cslContent);
        log(`Updated custom style ${styleID}`);
        return true;
      } catch (e) {
        log(`Failed to reinstall updated style ${styleID}:`, e);
        return false;
      }
    } catch (e) {
      log(`Failed to update custom style ${styleID}:`, e);
      return false;
    }
  }

  /**
   * Validate CSL content
   */
  validateCSL(cslContent: string): ValidationResult {
    const errors: string[] = [];

    // Basic XML structure validation
    if (!cslContent.trim()) {
      errors.push("CSL content is empty");
      return { valid: false, errors };
    }

    // Check for root style element
    if (!cslContent.includes("<style") || !cslContent.includes("</style>")) {
      errors.push("Missing root <style> element");
    }

    // Check for required attributes
    const styleMatch = cslContent.match(/<style[^>]*>/);
    if (styleMatch) {
      const styleTag = styleMatch[0];
      if (!styleTag.includes('version="')) {
        errors.push("Missing version attribute in <style> tag");
      }
      if (!styleTag.includes('default-locale="') && !styleTag.includes("default-locale='")) {
        errors.push("Missing default-locale attribute in <style> tag");
      }
    }

    // Check for required sections
    if (!cslContent.includes("<citation") && !cslContent.includes("<bibliography")) {
      errors.push("Style must define at least <citation> or <bibliography> format");
    }

    // Check for macros section if referenced
    if (cslContent.includes("macro=")) {
      if (!cslContent.includes("<macro")) {
        errors.push("Style references macros but doesn't define any");
      }
    }

    // Basic XML well-formedness check
    const openTags = (cslContent.match(/<[^/][^>]*>/g) || []).length;
    const closeTags = (cslContent.match(/<\/[^>]+>/g) || []).length;
    if (openTags !== closeTags) {
      errors.push("XML tags are not properly balanced");
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Get style dependencies (locale files, dependent styles)
   */
  async getStyleDependencies(styleID: string): Promise<string[]> {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.get) {
        const style = await Styles.get(styleID);
        if (!style) return [];

        // Get dependent locales
        const dependencies: string[] = [];

        // Check if style has locale dependencies
        if (style.locale && typeof style.locale === "function") {
          try {
            const locales = await style.locale();
            if (Array.isArray(locales)) {
              dependencies.push(...locales);
            }
          } catch (e) {
            // Locale function might not exist or throw
          }
        }

        // Check for dependent styles
        if (style.dependencies && Array.isArray(style.dependencies)) {
          dependencies.push(...style.dependencies);
        }

        return dependencies;
      }

      return [];
    } catch (e) {
      log(`Failed to get dependencies for style ${styleID}:`, e);
      return [];
    }
  }

  /**
   * Convert style from old format to new CSL format
   */
  convertFromOldFormat(oldStyle: string): string {
    try {
      // Handle old Zotero style identifiers
      const conversions: Record<string, string> = {
        "chicago-note-bibliography": "chicago-note-biblio-with-ibid",
        "chicago-author-date": "chicago-author-date",
        "mla": "modern-language-association",
        "apa": "american-psychological-association",
        "harvard": "harvard-cite-them-right",
        "vancouver": "vancouver-brackets",
      };

      // Direct mapping
      if (conversions[oldStyle]) {
        return conversions[oldStyle];
      }

      // Handle old numeric suffixes
      const numericMatch = oldStyle.match(/^(.+?)(\d+)$/);
      if (numericMatch) {
        const [, baseStyle, number] = numericMatch;
        // Some old styles used numeric suffixes for variants
        if (baseStyle === "harvard" && number === "1") {
          return "harvard-cite-them-right";
        }
      }

      // Return as-is if no conversion needed
      return oldStyle;
    } catch (e) {
      log(`Failed to convert old style ${oldStyle}:`, e);
      return oldStyle;
    }
  }

  /**
   * Get available export formats for a style
   */
  getExportFormats(styleID: string): ExportFormat[] {
    try {
      // Common export formats supported by Zotero
      const commonFormats: ExportFormat[] = [
        { format: "html", label: "HTML" },
        { format: "rtf", label: "Rich Text Format" },
        { format: "text", label: "Plain Text" },
        { format: "bib", label: "BibTeX" },
        { format: "bibtex", label: "BibTeX" },
        { format: "ris", label: "RIS" },
        { format: "mods", label: "MODS" },
        { format: "json", label: "Zotero JSON" },
        { format: "csv", label: "CSV" },
      ];

      // Style-specific formats could be determined here
      // For now, return common formats
      return commonFormats;
    } catch (e) {
      log(`Failed to get export formats for style ${styleID}:`, e);
      return [
        { format: "html", label: "HTML" },
        { format: "text", label: "Plain Text" },
      ];
    }
  }

  /**
   * Clear the style cache
   */
  clearStyleCache(): void {
    try {
      this.styleCache.clear();
      log("Style cache cleared");
    } catch (e) {
      log("Failed to clear style cache:", e);
    }
  }

  /**
   * Preload multiple styles into cache
   */
  async preloadStyles(styleIDs: string[]): Promise<void> {
    try {
      log(`Preloading ${styleIDs.length} styles into cache`);

      const loadPromises = styleIDs.map(async (styleID) => {
        try {
          await this.getStyleByID(styleID);
        } catch (e) {
          log(`Failed to preload style ${styleID}:`, e);
        }
      });

      await Promise.allSettled(loadPromises);
      log(`Completed preloading styles`);
    } catch (e) {
      log("Failed to preload styles:", e);
    }
  }

  /**
   * Search styles by query string
   */
  async searchStyles(query: string): Promise<Array<{ id: string; name: string; title: string }>> {
    try {
      const allStyles = await this.getAllStyles();
      const queryLower = query.toLowerCase();

      // Search in ID, name, and title
      const results = allStyles.filter(style =>
        style.id.toLowerCase().includes(queryLower) ||
        style.name.toLowerCase().includes(queryLower) ||
        style.title.toLowerCase().includes(queryLower)
      );

      return results.map(style => ({
        id: style.id,
        name: style.name,
        title: style.title,
      }));
    } catch (e) {
      log(`Failed to search styles for "${query}":`, e);
      return [];
    }
  }

  /**
   * Get recommended styles for item type
   */
  getRecommendedStyles(itemType: string): Array<{ id: string; name: string }> {
    try {
      // Define style recommendations based on item types
      const recommendations: Record<string, Array<{ id: string; name: string }>> = {
        // Social Sciences
        "journalArticle": [
          { id: "apa", name: "APA" },
          { id: "chicago-author-date", name: "Chicago (Author-Date)" },
          { id: "harvard-cite-them-right", name: "Harvard" },
        ],
        "conferencePaper": [
          { id: "ieee", name: "IEEE" },
          { id: "apa", name: "APA" },
          { id: "springer-lecture-notes-in-computer-science", name: "Springer LNCS" },
        ],

        // Humanities
        "book": [
          { id: "chicago-note-biblio-with-ibid", name: "Chicago (Note)" },
          { id: "mla", name: "MLA" },
          { id: "harvard-cite-them-right", name: "Harvard" },
        ],
        "bookSection": [
          { id: "chicago-note-biblio-with-ibid", name: "Chicago (Note)" },
          { id: "mla", name: "MLA" },
        ],

        // Sciences
        "thesis": [
          { id: "apa", name: "APA" },
          { id: "vancouver-brackets", name: "Vancouver" },
          { id: "harvard-cite-them-right", name: "Harvard" },
        ],
        "report": [
          { id: "apa", name: "APA" },
          { id: "vancouver-brackets", name: "Vancouver" },
        ],

        // Medical/Health
        "patent": [
          { id: "vancouver-brackets", name: "Vancouver" },
          { id: "ama", name: "AMA" },
        ],

        // Legal
        "case": [
          { id: "apa", name: "APA" },
          { id: "chicago-note-biblio-with-ibid", name: "Chicago (Note)" },
        ],

        // Web/Digital
        "webpage": [
          { id: "apa", name: "APA" },
          { id: "mla", name: "MLA" },
          { id: "harvard-cite-them-right", name: "Harvard" },
        ],
      };

      // Return recommendations for the item type, or default recommendations
      return recommendations[itemType] || [
        { id: "apa", name: "APA" },
        { id: "mla", name: "MLA" },
        { id: "chicago-note-biblio-with-ibid", name: "Chicago" },
      ];
    } catch (e) {
      log(`Failed to get recommended styles for item type ${itemType}:`, e);
      return [
        { id: "apa", name: "APA" },
        { id: "mla", name: "MLA" },
      ];
    }
  }

  /**
   * Get the display name for a style ID
   */
  getStyleName(styleID: string): string {
    try {
      // Common style name mappings
      const names: Record<string, string> = {
        "apa": "APA",
        "apa-6th-edition": "APA 6th Edition",
        "mla": "MLA",
        "mla-7th-edition": "MLA 7th Edition",
        "chicago-author-date": "Chicago (Author-Date)",
        "chicago-note-biblio-with-ibid": "Chicago (Note with Bibliography)",
        "chicago-fullnote-bibliography": "Chicago (Full Note)",
        "harvard-cite-them-right": "Harvard (Cite Them Right)",
        "harvard1": "Harvard",
        "vancouver-brackets": "Vancouver",
        "vancouver": "Vancouver",
        "ieee": "IEEE",
        "ama": "AMA",
        "asa": "ASA",
        "springer-basic": "Springer Basic",
        "springer-lecture-notes-in-computer-science": "Springer LNCS",
        "nature": "Nature",
        "science": "Science",
        "cell": "Cell",
      };

      // Return mapped name if available
      if (names[styleID]) {
        return names[styleID];
      }

      // Format the style ID as a name
      return styleID
        .split("-")
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
    } catch (e) {
      log(`Failed to get name for style ${styleID}:`, e);
      return styleID;
    }
  }

  /**
   * Check if a style is installed
   */
  isStyleInstalled(styleID: string): boolean {
    try {
      const Styles = (Zotero as any).Styles;
      if (Styles && Styles.get) {
        // Try to get the style to check if it exists
        const style = Styles.get(styleID);
        return !!style;
      }

      // Fallback: check against common styles
      const commonStyles = [
        "apa", "mla", "chicago-author-date", "chicago-note-biblio-with-ibid",
        "harvard1", "vancouver", "ieee", "ama", "asa"
      ];
      return commonStyles.includes(styleID);
    } catch (e) {
      log(`Failed to check if style ${styleID} is installed:`, e);
      return false;
    }
  }

  /**
   * Categorize a style into a broad category
   */
  private categorizeStyle(styleID: string): string {
    const socialScience = ["apa", "asa", "apa-6th-edition"];
    const humanities = ["mla", "chicago-note-biblio-with-ibid", "chicago-fullnote-bibliography"];
    const science = ["vancouver", "vancouver-brackets", "ieee", "nature", "science"];
    const medical = ["ama", "vancouver", "vancouver-brackets"];
    const general = ["harvard-cite-them-right", "harvard1", "chicago-author-date"];

    const idLower = styleID.toLowerCase();

    if (socialScience.some(s => idLower.includes(s))) return "social-science";
    if (humanities.some(s => idLower.includes(s))) return "humanities";
    if (science.some(s => idLower.includes(s))) return "science";
    if (medical.some(s => idLower.includes(s))) return "medical";
    if (general.some(s => idLower.includes(s))) return "general";

    return "other";
  }

  /**
   * Format bibliography
   */
  async formatBibliography(
    itemIDs: number[],
    style: string = "apa"
  ): Promise<string> {
    try {
      const QuickCopy = (Zotero as any).QuickCopy;
      if (QuickCopy && QuickCopy.getContentFromItems) {
        const items = await Zotero.Items.getAsync(itemIDs);
        const result = await QuickCopy.getContentFromItems(items, style, "html");
        if (result && result.length > 0) {
          return result.map((r: any) => r[1]).join("\n\n");
        }
      }

      // Fallback
      const citations: string[] = [];
      for (const id of itemIDs) {
        citations.push(await this.formatCitation(id, style));
      }
      return citations.join("\n\n");
    } catch (e) {
      log(`Failed to format bibliography:`, e);
      return "";
    }
  }

  /**
   * Extract year from date string
   */
  private extractYear(dateStr: string): string {
    const match = dateStr.match(/\d{4}/);
    return match ? match[0] : "";
  }
}

// Singleton instance
const stylesManager = new StylesManager();

// Export
export default stylesManager;
export { StylesManager };
