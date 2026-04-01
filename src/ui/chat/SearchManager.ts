/**
 * Search Manager - Advanced search functionality
 *
 * Handles:
 * - Search history (stored in Zotero.Prefs)
 * - Advanced search filters (time range, role, soul)
 * - Search result highlighting
 * - Search across all sessions
 */

import chatHistoryStore from "../../core/memory/ChatHistoryStore";

interface SearchHistoryEntry {
  query: string;
  timestamp: number;
  resultCount: number;
}

export interface AdvancedSearchOptions {
  query: string;
  soulId?: string;
  role?: "user" | "assistant" | "system" | "error";
  startTime?: number;
  endTime?: number;
}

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

class SearchManager {
  private searchHistory: SearchHistoryEntry[] = [];
  private maxHistorySize = 20;
  private currentQuery = "";
  private currentResults: SearchResult[] = [];
  private currentMatchIndex = -1;

  async initialize(): Promise<void> {
    await this.loadSearchHistory();
  }

  private async loadSearchHistory(): Promise<void> {
    try {
      const historyJson = Zotero.Prefs.get("extensions.zoteroclaw.searchHistory") as string;
      if (historyJson) {
        this.searchHistory = JSON.parse(historyJson);
      }
    } catch (e) {
      this.searchHistory = [];
    }
  }

  private async saveSearchHistory(): Promise<void> {
    try {
      Zotero.Prefs.set(
        "extensions.zoteroclaw.searchHistory",
        JSON.stringify(this.searchHistory.slice(0, this.maxHistorySize))
      );
    } catch (e) {
    }
  }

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

    if (this.searchHistory.length > this.maxHistorySize) {
      this.searchHistory = this.searchHistory.slice(0, this.maxHistorySize);
    }

    await this.saveSearchHistory();
  }

  getHistory(): SearchHistoryEntry[] {
    return [...this.searchHistory];
  }

  async clearHistory(): Promise<void> {
    this.searchHistory = [];
    await this.saveSearchHistory();
  }

  async removeFromHistory(query: string): Promise<void> {
    this.searchHistory = this.searchHistory.filter((h) => h.query !== query);
    await this.saveSearchHistory();
  }

  async search(query: string, soulId?: string): Promise<SearchResult[]> {
    this.currentQuery = query;
    const messages = await chatHistoryStore.searchMessages(query, soulId, 100);

    await this.addToHistory(query, messages.length);

    this.currentResults = this.processResults(messages, query);
    return this.currentResults;
  }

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

    await this.addToHistory(options.query, messages.length);

    this.currentResults = this.processResults(messages, options.query);
    return this.currentResults;
  }

  async searchSessions(query: string, soulId?: string): Promise<any[]> {
    return await chatHistoryStore.searchSessions(query, soulId);
  }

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

  private highlightMatches(content: string, query: string): string {
    if (!query.trim()) return this.escapeHtml(content);

    const terms = query.split(/\s+/).filter((t) => t.length > 0);
    if (terms.length === 0) return this.escapeHtml(content);

    let result = this.escapeHtml(content);
    const termsLower = terms.map((t) => t.toLowerCase());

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

  private calculateScore(content: string, queryLower: string): number {
    const contentLower = content.toLowerCase();
    let score = 0;

    if (contentLower === queryLower) {
      score += 100;
    }

    if (contentLower.startsWith(queryLower)) {
      score += 50;
    }

    const occurrences = (contentLower.match(new RegExp(queryLower, "g")) || []).length;
    score += occurrences * 10;

    // Prefer shorter content (more relevant)
    score += Math.max(0, 20 - content.length / 100);

    return score;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  getCurrentResults(): SearchResult[] {
    return [...this.currentResults];
  }

  nextMatch(): number {
    if (this.currentResults.length === 0) return -1;
    this.currentMatchIndex = (this.currentMatchIndex + 1) % this.currentResults.length;
    return this.currentMatchIndex;
  }

  previousMatch(): number {
    if (this.currentResults.length === 0) return -1;
    this.currentMatchIndex =
      (this.currentMatchIndex - 1 + this.currentResults.length) % this.currentResults.length;
    return this.currentMatchIndex;
  }

  getCurrentMatch(): { index: number; total: number; result: SearchResult | null } {
    return {
      index: this.currentMatchIndex + 1,
      total: this.currentResults.length,
      result: this.currentResults[this.currentMatchIndex] || null,
    };
  }

  clearSearch(): void {
    this.currentQuery = "";
    this.currentResults = [];
    this.currentMatchIndex = -1;
  }
}

const searchManager = new SearchManager();

export default searchManager;
export { SearchManager, SearchHistoryEntry, AdvancedSearchOptions, SearchResult };
