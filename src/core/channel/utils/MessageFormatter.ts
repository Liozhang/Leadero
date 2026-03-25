/**
 * MessageFormatter - Cross-platform message formatting
 *
 * Converts Markdown to platform-specific formats.
 * Handles Discord, Slack, Telegram, and generic formatting.
 *
 * @module core/channel/utils/MessageFormatter
 */

/**
 * Cross-platform message formatter
 */
export class MessageFormatter {
  /**
   * Format a message for a specific platform
   *
   * @param markdown - The input markdown text
   * @param platform - The target platform (discord, slack, telegram, etc.)
   * @returns The formatted message
   */
  formatForPlatform(markdown: string, platform: string): string {
    switch (platform) {
      case "slack":
        return this.formatForSlack(markdown);
      case "discord":
        return this.formatForDiscord(markdown);
      case "telegram":
        return this.formatForTelegram(markdown);
      default:
        return markdown;
    }
  }

  /**
   * Format for Slack (mrkdwn format)
   * Slack's mrkdwn is similar to Markdown with some differences
   *
   * @param markdown - The input markdown text
   * @returns Slack-formatted message
   */
  private formatForSlack(markdown: string): string {
    return markdown
      // **bold** → *bold*
      .replace(/\*\*(.+?)\*\*/g, "*$1*")
      // __italic__ → _italic_
      .replace(/__(.+?)__/g, "_$1*")
      // Handle code blocks
      .replace(/```(\w+)?\n([\s\S]+?)```/g, (_, lang, code) => {
        return `\`\`\`${lang || ""}\n${code}\`\`\``;
      });
  }

  /**
   * Format for Discord
   * Discord supports standard Markdown with some extensions
   *
   * @param markdown - The input markdown text
   * @returns Discord-formatted message
   */
  private formatForDiscord(markdown: string): string {
    // Discord uses standard Markdown
    // Just ensure we don't have any incompatible syntax
    return markdown;
  }

  /**
   * Format for Telegram (MarkdownV2)
   * Telegram MarkdownV2 requires escaping special characters
   *
   * @param markdown - The input markdown text
   * @returns Telegram-formatted message
   */
  private formatForTelegram(markdown: string): string {
    // Special characters that need escaping in Telegram MarkdownV2
    const specialChars = [
      "_", "*", "[", "]", "(", ")", "~", "`",
      ">", "#", "+", "-", "=", "|", "{", "}",
      ".", "!",
    ];

    let result = markdown;

    // Escape special characters (but be careful not to escape markdown syntax)
    // This is a simplified version - a full implementation would be more complex
    for (const char of specialChars) {
      // Don't escape if it's part of markdown syntax
      result = result.replace(new RegExp(`\\${char}(?![*_\\[\\]\\(\\)])`, "g"), `\\${char}`);
    }

    return result;
  }

  /**
   * Format a table for a specific platform
   *
   * @param headers - Table headers
   * @param rows - Table rows (2D array)
   * @param platform - The target platform
   * @returns The formatted table
   */
  formatTable(
    headers: string[],
    rows: string[][],
    platform: string
  ): string {
    switch (platform) {
      case "slack":
        return this.formatTableForSlack(headers, rows);
      case "discord":
        return this.formatTableForDiscord(headers, rows);
      case "telegram":
        return this.formatTableForTelegram(headers, rows);
      default:
        return this.formatTableGeneric(headers, rows);
    }
  }

  /**
   * Format a generic markdown table
   *
   * @param headers - Table headers
   * @param rows - Table rows
   * @returns The formatted table
   */
  private formatTableGeneric(headers: string[], rows: string[][]): string {
    // Calculate column widths
    const colWidths = headers.map((h, i) => {
      const maxRowWidth = Math.max(...rows.map(r => (r[i] || "").length));
      return Math.max(h.length, maxRowWidth);
    });

    // Build separator line
    const separator = "|" + colWidths.map(w => "-".repeat(w + 2)).join("|") + "|";

    // Build header row
    const headerRow = "|" + headers.map((h, i) => ` ${h.padEnd(colWidths[i])} `).join("|") + "|";

    // Build data rows
    const dataRows = rows.map(row =>
      "|" + row.map((cell, i) => ` ${(cell || "").padEnd(colWidths[i])} `).join("|") + "|"
    );

    return [headerRow, separator, ...dataRows].join("\n");
  }

  /**
   * Format table for Slack
   * Slack doesn't support native tables, so we use code blocks
   *
   * @param headers - Table headers
   * @param rows - Table rows
   * @returns The formatted table
   */
  private formatTableForSlack(headers: string[], rows: string[][]): string {
    // Use a code block with a simple text table
    const genericTable = this.formatTableGeneric(headers, rows);
    return `"${genericTable}"`;
  }

  /**
   * Format table for Discord
   * Discord doesn't support native tables either
   *
   * @param headers - Table headers
   * @param rows - Table rows
   * @returns The formatted table
   */
  private formatTableForDiscord(headers: string[], rows: string[][]): string {
    // Use code block like Slack
    const genericTable = this.formatTableGeneric(headers, rows);
    return `"${genericTable}"`;
  }

  /**
   * Format table for Telegram
   * Telegram doesn't support tables, use text format
   *
   * @param headers - Table headers
   * @param rows - Table rows
   * @returns The formatted table
   */
  private formatTableForTelegram(headers: string[], rows: string[][]): string {
    // Simple text format
    const lines: string[] = [];

    // Header
    lines.push(headers.join(" | "));

    // Separator
    lines.push(headers.map(() => "---").join(" | "));

    // Rows
    for (const row of rows) {
      lines.push(row.join(" | "));
    }

    return lines.join("\n");
  }

  /**
   * Truncate a message to fit within platform limits
   *
   * @param message - The message to truncate
   * @param platform - The target platform
   * @param maxLength - Maximum length (default varies by platform)
   * @returns The truncated message
   */
  truncateMessage(message: string, platform: string, maxLength?: number): string {
    const defaultLimits: Record<string, number> = {
      discord: 2000,
      slack: 40000,
      telegram: 4096,
    };

    const limit = maxLength || defaultLimits[platform] || 2000;

    if (message.length <= limit) {
      return message;
    }

    return message.substring(0, limit - 3) + "...";
  }

  /**
   * Escape special characters for a platform
   *
   * @param text - The text to escape
   * @param platform - The target platform
   * @returns The escaped text
   */
  escapeText(text: string, platform: string): string {
    switch (platform) {
      case "telegram":
        return this.escapeForTelegram(text);
      default:
        return text;
    }
  }

  /**
   * Escape special characters for Telegram MarkdownV2
   *
   * @param text - The text to escape
   * @returns The escaped text
   */
  private escapeForTelegram(text: string): string {
    const specialChars = [
      "_", "*", "[", "]", "(", ")", "~", "`",
      ">", "#", "+", "-", "=", "|", "{", "}", ".", "!",
    ];

    let result = text;
    for (const char of specialChars) {
      result = result.replace(new RegExp(`\\${char}`, "g"), `\\${char}`);
    }
    return result;
  }
}

// Export singleton instance
export default new MessageFormatter();
