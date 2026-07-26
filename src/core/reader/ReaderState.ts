/**
 * Zotero Reader TabInfo Integration
 *
 * Save and restore reading state.
 * Note: Zotero 9 does not expose Reader.getTabInfo/setTabInfo as public API.
 * This module uses an in-memory cache as the primary storage mechanism.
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

export interface ExtendedTabInfo {
  // Built-in Zotero TabInfo properties
  key?: string;
  itemID?: number;
  aiState?: AIReadingState;
}

class ReaderStateManager {
  private stateCache: Map<string, ExtendedTabInfo> = new Map();

  async getReadingState(readerInstanceID: string): Promise<ExtendedTabInfo | null> {
    return this.stateCache.get(readerInstanceID) || null;
  }

  async saveReadingState(
    readerInstanceID: string,
    updates: Partial<ExtendedTabInfo>
  ): Promise<boolean> {
    try {
      const currentState = await this.getReadingState(readerInstanceID) || {};

      const newState: ExtendedTabInfo = {
        ...currentState,
        ...updates,
      };

      this.stateCache.set(readerInstanceID, newState);
      return true;
    } catch (_e) {
      this.stateCache.set(readerInstanceID, updates as ExtendedTabInfo);
      return false;
    }
  }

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

  async getAIState(readerInstanceID: string): Promise<AIReadingState | null> {
    const tabInfo = await this.getReadingState(readerInstanceID);
    return tabInfo?.aiState || null;
  }

  async recordInteraction(
    readerInstanceID: string,
    interactionType: "highlight" | "note" | "question" | "analysis"
  ): Promise<void> {
    const aiState = await this.getAIState(readerInstanceID);

    if (!aiState) {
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
        updates.notesAdded = (aiState.notesAdded ?? 0) + 1;
        break;
      case "question":
        updates.questionsAsked = (aiState.questionsAsked ?? 0) + 1;
        break;
      case "analysis": {
        updates.aiAnalysisComplete = true;
        // Recalculate progress based on interactions
        const totalInteractions =
          (aiState.highlightedSections?.length ?? 0) +
          (aiState.notesAdded ?? 0) +
          (aiState.questionsAsked ?? 0);
        updates.aiProgress = Math.min(1, totalInteractions / 10); // Assume 10 interactions = complete
        break;
      }
    }

    await this.updateAIState(readerInstanceID, updates);
  }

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

  async getProgress(readerInstanceID: string): Promise<number> {
    const aiState = await this.getAIState(readerInstanceID);
    return aiState?.aiProgress ?? 0;
  }

  async setProgress(readerInstanceID: string, progress: number): Promise<void> {
    await this.updateAIState(readerInstanceID, {
      aiProgress: Math.max(0, Math.min(1, progress)),
      lastAIInteraction: Date.now(),
    });
  }

  async getHighlights(readerInstanceID: string): Promise<
    Array<{ page: number; text: string; timestamp: number }>
  > {
    const aiState = await this.getAIState(readerInstanceID);
    return aiState?.highlightedSections || [];
  }

  async clearAIState(readerInstanceID: string): Promise<boolean> {
    return await this.saveReadingState(readerInstanceID, {
      aiState: undefined,
    });
  }

  getAllStates(): Map<string, ExtendedTabInfo> {
    return new Map(this.stateCache);
  }

  exportState(readerInstanceID: string): string | null {
    const state = this.stateCache.get(readerInstanceID);
    return state ? JSON.stringify(state) : null;
  }

  importState(readerInstanceID: string, stateJSON: string): boolean {
    try {
      const state = JSON.parse(stateJSON) as ExtendedTabInfo;
      this.stateCache.set(readerInstanceID, state);
      return true;
    } catch (_e) {
      return false;
    }
  }

  getCurrentReaderID(): string | null {
    try {
      const Reader = (Zotero as any).Reader;
      const tabID = (Zotero as any).Zotero_Tabs?.selectedID;
      if (Reader && tabID && Reader.getByTabID) {
        const reader = Reader.getByTabID(tabID);
        if (reader) {
          // Use tabID as the reader instance identifier
          return String(tabID);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] getCurrentReaderID error: " + e);
    }
    return null;
  }

  async getCurrentReaderState(): Promise<ExtendedTabInfo | null> {
    const readerID = this.getCurrentReaderID();
    if (!readerID) return null;
    return await this.getReadingState(readerID);
  }

  cleanup(maxAge: number = 7 * 24 * 60 * 60 * 1000): void {
    const now = Date.now();
    const toDelete: string[] = [];

    for (const [id, state] of this.stateCache) {
      const lastInteraction = state.aiState?.lastAIInteraction ?? 0;
      if (now - lastInteraction > maxAge) {
        toDelete.push(id);
      }
    }

    for (const id of toDelete) {
      this.stateCache.delete(id);
    }

    if (toDelete.length > 0) {
      // IDs were already deleted from cache above
    }
  }
}

const readerStateManager = new ReaderStateManager();

export default readerStateManager;
export { ReaderStateManager };
