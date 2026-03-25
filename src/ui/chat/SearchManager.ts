/**
 * Search Manager - Advanced search functionality
 *
 * Handles:
 * - Search history (stored in Zotero.Prefs)
 * - Advanced search filters (time range, role, soul)
 * - Search result highlighting
 * - Search across all sessions
 */

import { log, logError } from "../../utils/logger";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";

/**
 * Search history entry
 */
interface SearchHistoryEntry {
  query: string;
  timestamp: number;
  resultCount: number;
}

/**
 * Advanced search options
 */
export interface AdvancedSearchOptions {
  query: string;
  soulId?: string;
  role?: "user" | "assistant" | "system" | "error";
  startTime?: number;
  endTime?: number;
}

/**
 * Search result with highlighting
 */
export interface SearchResult {
  messageId: string;
  sessionId: string;
  soulId: string;
  role: string;
  content: string;
  highlightedContent: string;
  timestamp: number;
  score: number;
}

/**
 * Search Manager class
 */
class SearchManager {
  private searchHistory: SearchHistoryEntry[] = [];
  private maxHistorySize = 20;
  private currentQuery = "";
  private currentResults: SearchResult[] = [];
  private currentMatchIndex = -1;

  /**
   * Initialize the search manager
   */
  async initialize(): Promise<void> {
    await this.loadSearchHistory();
    log("SearchManager initialized");
  }

  /**
   * Load search history from preferences
   */
  private async loadSearchHistory(): Promise<void> {
    try {
      const historyJson = Zotero.Prefs.get("extensions.zoteroclaw.searchHistory") as string;
      if (historyJson) {
        this.searchHistory = JSON.parse(historyJson);
      }
    } catch (e) {
      logError("Failed to load search history:", e);
      this.searchHistory = [];
    }
  }

  /**
   * Save search history to preferences
   */
  private async saveSearchHistory(): Promise<void> {
    try {
      Zotero.Prefs.set(
        "extensions.zoteroclaw.searchHistory",
        JSON.stringify(this.searchHistory.slice(0, this.maxHistorySize))
      );
    } catch (e) {
      logError("Failed to save search history:", e);
    }
  }

  /**
   * Add a query to search history
   */
  async addToHistory(query: string, resultCount: number): Promise<void> {
    if (!query.trim()) return;

    // Remove existing entry with same query
    this.searchHistory = this.searchHistory.filter((h) => h.query !== query);

    // Add new entry at the beginning
    this.searchHistory.unshift({
      query,
      timestamp: Date.now(),
      resultCount,
    });

    // Trim to max size
    if (this.searchHistory.length > this.maxHistorySize) {
      this.searchHistory = this.searchHistory.slice(0, this.maxHistorySize);
    }

    await this.saveSearchHistory();
  }

  /**
   * Get search history
   */
  getHistory(): SearchHistoryEntry[] {
    return [...this.searchHistory];
  }

  /**
   * Clear search history
   */
  async clearHistory(): Promise<void> {
    this.searchHistory = [];
    await this.saveSearchHistory();
    log("Search history cleared");
  }

  /**
   * Remove a specific history entry
   */
  async removeFromHistory(query: string): Promise<void> {
    this.searchHistory = this.searchHistory.filter((h) => h.query !== query);
    await this.saveSearchHistory();
  }

  /**
   * Simple search (for backward compatibility)
   */
  async search(query: string, soulId?: string): Promise<SearchResult[]> {
    this.currentQuery = query;
    const messages = await chatHistoryStore.searchMessages(query, soulId, 100);

    // Add to history
    await this.addToHistory(query, messages.length);

    this.currentResults = this.processResults(messages, query);
    return this.currentResults;
  }

  /**
   * Advanced search with filters
   */
  async searchAdvanced(options: AdvancedSearchOptions): Promise<SearchResult[]> {
    this.currentQuery = options.query;
    const messages = await chatHistoryStore.searchMessagesAdvanced({
      query: options.query,
      soulId: options.soulId,
      role: options.role,
      startTime: options.startTime,
      endTime: options.endTime,
      limit: 100,
    });

    // Add to history
    await this.addToHistory(options.query, messages.length);

    this.currentResults = this.processResults(messages, options.query);
    return this.currentResults;
  }

  /**
   * Search sessions by title or content
   */
  async searchSessions(query: string, soulId?: string): Promise<any[]> {
    return await chatHistoryStore.searchSessions(query, soulId);
  }

  /**
   * Process search results and add highlighting
   */
  private processResults(messages: any[], query: string): SearchResult[] {
    const results: SearchResult[] = [];
    const queryLower = query.toLowerCase();

    for (const msg of messages) {
      const content = msg.content;
      const highlightedContent = this.highlightMatches(content, query);

      // Calculate a simple relevance score
      const score = this.calculateScore(content, queryLower);

      results.push({
        messageId: msg.id,
        sessionId: msg.sessionId,
        soulId: msg.soulId,
        role: msg.role,
        content,
        highlightedContent,
        timestamp: msg.timestamp,
        score,
      });
    }

    // Sort by score (descending)
    results.sort((a, b) => b.score - a.score);

    return results;
  }

  /**
   * Highlight matching terms in content
   */
  private highlightMatches(content: string, query: string): string {
    if (!query.trim()) return this.escapeHtml(content);

    const terms = query.split(/\s+/).filter((t) => t.length > 0);
    if (terms.length === 0) return this.escapeHtml(content);

    let result = this.escapeHtml(content);
    const termsLower = terms.map((t) => t.toLowerCase());

    // Find all match positions
    const matches: { start: number; end: number; term: string }[] = [];

    for (const term of terms) {
      const termLower = term.toLowerCase();
      let pos = 0;
      while ((pos = result.toLowerCase().indexOf(termLower, pos)) !== -1) {
        // Check for overlap with existing matches
        const overlaps = matches.some(
          (m) => pos >= m.start && pos < m.end
        );

        if (!overlaps) {
          matches.push({ start: pos, end: pos + term.length, term });
        }
        pos += term.length;
      }
    }

    // Sort matches by position
    matches.sort((a, b) => a.start - b.start);

    // Apply highlighting from end to start to preserve positions
    for (const match of matches.reverse()) {
      const before = result.substring(0, match.start);
      const matched = result.substring(match.start, match.end);
      const after = result.substring(match.end);
      result = `${before}<mark class="search-highlight">${matched}</mark>${after}`;
    }

    return result;
  }

  /**
   * Calculate relevance score for a result
   */
  private calculateScore(content: string, queryLower: string): number {
    const contentLower = content.toLowerCase();
    let score = 0;

    // Exact match bonus
    if (contentLower === queryLower) {
      score += 100;
    }

    // Starts with query bonus
    if (contentLower.startsWith(queryLower)) {
      score += 50;
    }

    // Count occurrences
    const occurrences = (contentLower.match(new RegExp(queryLower, "g")) || []).length;
    score += occurrences * 10;

    // Prefer shorter content (more relevant)
    score += Math.max(0, 20 - content.length / 100);

    return score;
  }

  /**
   * Escape HTML
   */
  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  /**
   * Get current search results
   */
  getCurrentResults(): SearchResult[] {
    return [...this.currentResults];
  }

  /**
   * Navigate to next match
   */
  nextMatch(): number {
    if (this.currentResults.length === 0) return -1;
    this.currentMatchIndex = (this.currentMatchIndex + 1) % this.currentResults.length;
    return this.currentMatchIndex;
  }

  /**
   * Navigate to previous match
   */
  previousMatch(): number {
    if (this.currentResults.length === 0) return -1;
    this.currentMatchIndex =
      (this.currentMatchIndex - 1 + this.currentResults.length) % this.currentResults.length;
    return this.currentMatchIndex;
  }

  /**
   * Get current match info
   */
  getCurrentMatch(): { index: number; total: number; result: SearchResult | null } {
    return {
      index: this.currentMatchIndex + 1,
      total: this.currentResults.length,
      result: this.currentResults[this.currentMatchIndex] || null,
    };
  }

  /**
   * Clear current search
   */
  clearSearch(): void {
    this.currentQuery = "";
    this.currentResults = [];
    this.currentMatchIndex = -1;
  }
}

// Singleton instance
const searchManager = new SearchManager();

export default searchManager;
export { SearchManager, SearchHistoryEntry, AdvancedSearchOptions, SearchResult };
