/**
 * Zotero Relations API Integration
 *
 * Manages AI-suggested relationships between items
 */

export enum RelationType {
  RELATED = "dc:relation",
  LEADERO_SIMILAR = "leadero:similar",
  LEADERO_CITES = "leadero:cites",
  LEADERO_CITED_BY = "leadero:cited-by",
  LEADERO_DISCUSSES = "leadero:discusses",
}

export interface RelationMetadata {
  type: RelationType;
  confidence: number;
  source: "ai" | "user";
  timestamp: number;
  reason?: string;
}

class RelationManager {
  private cache: Map<number, Map<number, RelationMetadata>> = new Map();

  async addRelation(
    itemID: number,
    relatedItemID: number,
    type: RelationType,
    metadata: Partial<RelationMetadata> = {}
  ): Promise<boolean> {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item || !item.addRelation) return false;

      const uri = `zotero://items/${relatedItemID}`;
      item.addRelation(type as any, uri);
      await item.save({ skipDateModifiedUpdate: true });

      if (!this.cache.has(itemID)) {
        this.cache.set(itemID, new Map());
      }

      this.cache.get(itemID)!.set(relatedItemID, {
        type,
        confidence: metadata.confidence || 0.5,
        source: metadata.source || "ai",
        timestamp: metadata.timestamp || Date.now(),
        reason: metadata.reason,
      });

      return true;
    } catch (e) {
      return false;
    }
  }

  async getRelations(itemID: number): Promise<Map<number, RelationMetadata>> {
    return this.getRelationsByType(itemID, RelationType.RELATED);
  }

  /**
   * Get relations of a specific predicate type for an item.
   * Uses Zotero DataObject API directly (not the Relations singleton).
   */
  async getRelationsByType(
    itemID: number,
    predicate: string,
  ): Promise<Map<number, RelationMetadata>> {
    const cacheKey = `${itemID}:${predicate}`;
    // Check cache (reuse existing getRelations cache key for backward compat)
    if (predicate === RelationType.RELATED && this.cache.has(itemID)) {
      return this.cache.get(itemID)!;
    }

    try {
      const item = Zotero.Items.get(itemID);
      if (!item || !item.getRelationsByPredicate) return new Map();

      const uris: string[] = item.getRelationsByPredicate(predicate as any) as any;
      const relationMap = new Map<number, RelationMetadata>();

      for (const uri of uris) {
        const match = uri.match(/zotero:\/\/items\/(\d+)/);
        if (match) {
          const relatedItemID = parseInt(match[1]);
          relationMap.set(relatedItemID, {
            type: predicate as RelationType,
            confidence: 0.5,
            source: "user",
            timestamp: Date.now(),
          });
        }
      }

      if (predicate === RelationType.RELATED) {
        this.cache.set(itemID, relationMap);
      }
      return relationMap;
    } catch (e) {
      return new Map();
    }
  }

  /**
   * Get all citation relations (cites + cited-by) for an item.
   */
  async getCitationRelations(itemID: number): Promise<{
    cites: Map<number, RelationMetadata>;
    citedBy: Map<number, RelationMetadata>;
  }> {
    const [cites, citedBy] = await Promise.all([
      this.getRelationsByType(itemID, RelationType.LEADERO_CITES),
      this.getRelationsByType(itemID, RelationType.LEADERO_CITED_BY),
    ]);
    return { cites, citedBy };
  }

  async getAIRelated(itemID: number): Promise<number[]> {
    const allRelations = await this.getRelations(itemID);
    const aiRelated: number[] = [];

    for (const [relatedID, metadata] of allRelations) {
      if (metadata.source === "ai" && metadata.confidence > 0.5) {
        aiRelated.push(relatedID);
      }
    }

    return aiRelated.sort((a, b) => {
      const metaA = allRelations.get(a)!;
      const metaB = allRelations.get(b)!;
      return metaB.confidence - metaA.confidence;
    });
  }

  async addAIRelations(
    itemID: number,
    suggestions: Array<{
      relatedItemID: number;
      confidence: number;
      reason?: string;
    }>
  ): Promise<void> {
    for (const suggestion of suggestions) {
      await this.addRelation(
        itemID,
        suggestion.relatedItemID,
        RelationType.LEADERO_SIMILAR,
        {
          confidence: suggestion.confidence,
          source: "ai",
          reason: suggestion.reason,
        }
      );
    }
  }

  async removeRelation(
    itemID: number,
    relatedItemID: number,
    type?: RelationType
  ): Promise<boolean> {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item || !item.removeRelation) return false;

      const uri = `zotero://items/${relatedItemID}`;

      if (type) {
        item.removeRelation(type as any, uri);
        await item.save({ skipDateModifiedUpdate: true });
      } else {
        // Remove all relations to this item
        const allRelations = (item as any).getRelations?.() || {};
        for (const [predicate, objects] of Object.entries(allRelations)) {
          if ((objects as string[]).includes(uri)) {
            item.removeRelation(predicate as any, uri);
          }
        }
        await item.save({ skipDateModifiedUpdate: true });
      }

      const itemRelations = this.cache.get(itemID);
      if (itemRelations) {
        if (type) {
          // Check if metadata matches before removing
          const metadata = itemRelations.get(relatedItemID);
          if (metadata && metadata.type === type) {
            itemRelations.delete(relatedItemID);
          }
        } else {
          itemRelations.delete(relatedItemID);
        }
      }

      return true;
    } catch (e) {
      return false;
    }
  }

  async clearAIRelations(itemID: number): Promise<void> {
    const relations = await this.getRelations(itemID);

    for (const [relatedID, metadata] of relations) {
      if (metadata.source === "ai") {
        await this.removeRelation(itemID, relatedID, metadata.type);
      }
    }
  }

  async findMutualRelations(itemID: number): Promise<number[]> {
    const relations = await this.getRelations(itemID);
    const mutual: number[] = [];

    for (const relatedID of relations.keys()) {
      const reverseRelations = await this.getRelations(relatedID);
      if (reverseRelations.has(itemID)) {
        mutual.push(relatedID);
      }
    }

    return mutual;
  }

  async getStats(itemID: number): Promise<{
    total: number;
    aiSuggested: number;
    userCreated: number;
    mutual: number;
  }> {
    const relations = await this.getRelations(itemID);
    const mutual = await this.findMutualRelations(itemID);

    let aiSuggested = 0;
    let userCreated = 0;

    for (const metadata of relations.values()) {
      if (metadata.source === "ai") {
        aiSuggested++;
      } else {
        userCreated++;
      }
    }

    return {
      total: relations.size,
      aiSuggested,
      userCreated,
      mutual: mutual.length,
    };
  }

  clearCache(): void {
    this.cache.clear();
  }

  clearItemCache(itemID: number): void {
    this.cache.delete(itemID);
  }
}

export default new RelationManager();
