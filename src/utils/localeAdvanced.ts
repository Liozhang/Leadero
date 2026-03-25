/**
 * Zotero Locale API Integration
 *
 * Multi-language support and formatting
 */

import { log } from "./logger";

/**
 * Locale manager
 */
class LocaleManager {
  /**
   * Get current locale
   */
  getCurrentLocale(): string {
    return Zotero.locale || "en-US";
  }

  /**
   * Format date according to locale
   */
  formatDate(
    date: Date | string,
    options?: Intl.DateTimeFormatOptions | string,
    locale?: string
  ): string {
    try {
      const dateObj = typeof date === "string" ? new Date(date) : date;
      const loc = locale || this.getCurrentLocale();

      if (typeof options === "string") {
        // Preset format
        return dateObj.toLocaleDateString(loc, {
          year: "numeric",
          month: "long",
          day: "numeric",
        });
      }

      return dateObj.toLocaleDateString(loc, options);
    } catch (e) {
      log("Failed to format date:", e);
      return String(date);
    }
  }

  /**
   * Format number according to locale
   */
  formatNumber(
    num: number,
    options?: Intl.NumberFormatOptions
  ): string {
    const locale = this.getCurrentLocale();
    return num.toLocaleString(locale, options);
  }

  /**
   * Get localized string
   */
  getLocalizedString(
    key: string,
    args?: Record<string, string>
  ): string {
    try {
      // Try Zotero's localization system first
      const localized = Zotero.getString(`${addon.data.config.addonRef}-${key}`);
      if (localized) {
        let result = localized;
        // Replace placeholders if args provided
        if (args) {
          for (const [k, v] of Object.entries(args)) {
            result = result.replace(`{{${k}}}`, v);
          }
        }
        return result;
      }
    } catch (e) {
      // Ignore
    }

    // Fallback to simple key lookup
    return key;
  }

  /**
   * Format reading time
   */
  formatReadingTime(minutes: number): string {
    const locale = this.getCurrentLocale();

    if (minutes < 1) {
      return `${Math.round(minutes * 60)} sec read`;
    }

    if (locale.startsWith("zh")) {
      if (minutes < 60) {
        return `${Math.round(minutes)}分钟阅读`;
      }
      return `${Math.round(minutes / 60)}小时阅读`;
    }

    if (minutes < 60) {
      return `${Math.round(minutes)} min read`;
    }
    return `${Math.round(minutes / 60)} hr read`;
  }

  /**
   * Format file size
   */
  formatFileSize(bytes: number): string {
    const units = ["B", "KB", "MB", "GB"];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(1)} ${units[unitIndex]}`;
  }

  /**
   * Get localized date format
   */
  getDateFormat(): Intl.DateTimeFormatOptions {
    const locale = this.getCurrentLocale();

    // Common formats by locale
    if (locale.startsWith("zh")) {
      return {
        year: "numeric",
        month: "long",
        day: "numeric",
      };
    }

    return {
      year: "numeric",
      month: "short",
      day: "numeric",
    };
  }
}

// Singleton instance
const localeManager = new LocaleManager();

// Export
export default localeManager;
export { LocaleManager };
