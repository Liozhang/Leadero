/**
 * Zotero 8 Reader TabInfo Integration
 *
 * Save and restore reading state using Reader TabInfo API
 */

import { log } from "../../utils/logger";

/**
 * AI reading state stored in TabInfo
 */
export interface AIReadingState {
  aiProgress: number; // 0-1
  lastAIInteraction: number; // timestamp
  aiAnalysisComplete: boolean;
  highlightedSections: Array<{
    page: number;
    text: string;
    timestamp: number;
  }>;
  notesAdded: number;
  questionsAsked: number;
}

/**
 * Extended TabInfo with AI state
 */
export interface ExtendedTabInfo {
  // Built-in Zotero TabInfo properties
  key?: string;
  itemID?: number;
  // Custom AI state
  aiState?: AIReadingState;
}

/**
 * Reader state manager
 */
class ReaderStateManager {
  private stateCache: Map<string, ExtendedTabInfo> = new Map();

  /**
   * Get reading state for a reader instance
   */
  async getReadingState(readerInstanceID: string): Promise<ExtendedTabInfo | null> {
    try {
      const Reader = (Zotero as any).Reader;

      // Check if getTabInfo is available (Zotero 8+)
      if (Reader && Reader.getTabInfo) {
        const tabInfo = await Reader.getTabInfo(readerInstanceID);
        if (tabInfo) {
          // Cache the result
          this.stateCache.set(readerInstanceID, tabInfo);
          return tabInfo as ExtendedTabInfo;
        }
      }

      // Fallback: return cached state or null
      return this.stateCache.get(readerInstanceID) || null;
    } catch (e) {
      log(`Failed to get reading state for ${readerInstanceID}:`, e);
      return this.stateCache.get(readerInstanceID) || null;
    }
  }

  /**
   * Save reading state for a reader instance
   */
  async saveReadingState(
    readerInstanceID: string,
    updates: Partial<ExtendedTabInfo>
  ): Promise<boolean> {
    try {
      const Reader = (Zotero as any).Reader;

      // Get current state
      let currentState = await this.getReadingState(readerInstanceID) || {};

      // Merge updates
      const newState: ExtendedTabInfo = {
        ...currentState,
        ...updates,
      };

      // Check if setTabInfo is available (Zotero 8+)
      if (Reader && Reader.setTabInfo) {
        await Reader.setTabInfo(readerInstanceID, newState);
      }

      // Update cache
      this.stateCache.set(readerInstanceID, newState);

      log(`Saved reading state for ${readerInstanceID}`);
      return true;
    } catch (e) {
      log(`Failed to save reading state for ${readerInstanceID}:`, e);

      // Still update cache
      this.stateCache.set(readerInstanceID, updates as ExtendedTabInfo);
      return false;
    }
  }

  /**
   * Update AI-specific reading state
   */
  async updateAIState(
    readerInstanceID: string,
    aiUpdates: Partial<AIReadingState>
  ): Promise<boolean> {
    const currentState = await this.getReadingState(readerInstanceID);

    const currentAIState = currentState?.aiState || {
      aiProgress: 0,
      lastAIInteraction: Date.now(),
      aiAnalysisComplete: false,
      highlightedSections: [],
      notesAdded: 0,
      questionsAsked: 0,
    };

    const newAIState: AIReadingState = {
      ...currentAIState,
      ...aiUpdates,
    };

    return await this.saveReadingState(readerInstanceID, {
      aiState: newAIState,
    });
  }

  /**
   * Get AI state for a reader
   */
  async getAIState(readerInstanceID: string): Promise<AIReadingState | null> {
    const tabInfo = await this.getReadingState(readerInstanceID);
    return tabInfo?.aiState || null;
  }

  /**
   * Record AI interaction
   */
  async recordInteraction(
    readerInstanceID: string,
    interactionType: "highlight" | "note" | "question" | "analysis"
  ): Promise<void> {
    const aiState = await this.getAIState(readerInstanceID);

    if (!aiState) {
      // Initialize new state
      await this.updateAIState(readerInstanceID, {
        aiProgress: 0,
        lastAIInteraction: Date.now(),
        aiAnalysisComplete: false,
        highlightedSections: [],
        notesAdded: 0,
        questionsAsked: 0,
      });
      return;
    }

    const updates: Partial<AIReadingState> = {
      lastAIInteraction: Date.now(),
    };

    switch (interactionType) {
      case "highlight":
        updates.highlightedSections = aiState.highlightedSections || [];
        updates.notesAdded = aiState.notesAdded;
        updates.questionsAsked = aiState.questionsAsked;
        break;
      case "note":
        updates.notesAdded = (aiState.notesAdded || 0) + 1;
        break;
      case "question":
        updates.questionsAsked = (aiState.questionsAsked || 0) + 1;
        break;
      case "analysis":
        updates.aiAnalysisComplete = true;
        // Recalculate progress based on interactions
        const totalInteractions =
          (aiState.highlightedSections?.length || 0) +
          (aiState.notesAdded || 0) +
          (aiState.questionsAsked || 0);
        updates.aiProgress = Math.min(1, totalInteractions / 10); // Assume 10 interactions = complete
        break;
    }

    await this.updateAIState(readerInstanceID, updates);
  }

  /**
   * Add highlighted section to state
   */
  async addHighlight(
    readerInstanceID: string,
    page: number,
    text: string
  ): Promise<void> {
    const aiState = await this.getAIState(readerInstanceID);

    if (!aiState) {
      await this.updateAIState(readerInstanceID, {
        highlightedSections: [{ page, text, timestamp: Date.now() }],
        lastAIInteraction: Date.now(),
      });
      return;
    }

    const highlights = aiState.highlightedSections || [];
    highlights.push({ page, text, timestamp: Date.now() });

    await this.updateAIState(readerInstanceID, {
      highlightedSections: highlights,
      lastAIInteraction: Date.now(),
    });
  }

  /**
   * Get reading progress
   */
  async getProgress(readerInstanceID: string): Promise<number> {
    const aiState = await this.getAIState(readerInstanceID);
    return aiState?.aiProgress || 0;
  }

  /**
   * Set reading progress
   */
  async setProgress(readerInstanceID: string, progress: number): Promise<void> {
    await this.updateAIState(readerInstanceID, {
      aiProgress: Math.max(0, Math.min(1, progress)),
      lastAIInteraction: Date.now(),
    });
  }

  /**
   * Get all highlights for a reader
   */
  async getHighlights(readerInstanceID: string): Promise<
    Array<{ page: number; text: string; timestamp: number }>
  > {
    const aiState = await this.getAIState(readerInstanceID);
    return aiState?.highlightedSections || [];
  }

  /**
   * Clear AI state for a reader
   */
  async clearAIState(readerInstanceID: string): Promise<boolean> {
    return await this.saveReadingState(readerInstanceID, {
      aiState: undefined,
    });
  }

  /**
   * Get state for all active readers
   */
  getAllStates(): Map<string, ExtendedTabInfo> {
    return new Map(this.stateCache);
  }

  /**
   * Export state for backup
   */
  exportState(readerInstanceID: string): string | null {
    const state = this.stateCache.get(readerInstanceID);
    return state ? JSON.stringify(state) : null;
  }

  /**
   * Import state from backup
   */
  importState(readerInstanceID: string, stateJSON: string): boolean {
    try {
      const state = JSON.parse(stateJSON) as ExtendedTabInfo;
      this.stateCache.set(readerInstanceID, state);
      return true;
    } catch (e) {
      log(`Failed to import state for ${readerInstanceID}:`, e);
      return false;
    }
  }

  /**
   * Get the current reader instance ID
   */
  getCurrentReaderID(): string | null {
    try {
      const Reader = (Zotero as any).Reader;
      if (Reader && Reader._getSelectedReader) {
        const reader = Reader._getSelectedReader();
        if (reader && reader.tab && reader.tab.dataset) {
          return reader.tab.dataset.key || null;
        }
      }
    } catch (e) {
      log("Failed to get current reader ID:", e);
    }
    return null;
  }

  /**
   * Get state for the currently active reader
   */
  async getCurrentReaderState(): Promise<ExtendedTabInfo | null> {
    const readerID = this.getCurrentReaderID();
    if (!readerID) return null;
    return await this.getReadingState(readerID);
  }

  /**
   * Clean up old states
   */
  cleanup(maxAge: number = 7 * 24 * 60 * 60 * 1000): void {
    const now = Date.now();
    const toDelete: string[] = [];

    for (const [id, state] of this.stateCache) {
      const lastInteraction = state.aiState?.lastAIInteraction || 0;
      if (now - lastInteraction > maxAge) {
        toDelete.push(id);
      }
    }

    for (const id of toDelete) {
      this.stateCache.delete(id);
    }

    if (toDelete.length > 0) {
      log(`Cleaned up ${toDelete.length} old reader states`);
    }
  }
}

// Singleton instance
const readerStateManager = new ReaderStateManager();

// Export
export default readerStateManager;
export { ReaderStateManager };
