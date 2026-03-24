/**
 * Zotero Relations API Integration
 *
 * Manages AI-suggested relationships between items
 */

import { log } from "../../utils/logger";

/**
 * Relation types for AI suggestions
 */
export enum RelationType {
  RELATED = "dc:relation",
  SIMILAR = "zoteroclaw:similar",
  CITES = "zoteroclaw:cites",
  CITED_BY = "zoteroclaw:cited-by",
  DISCUSSES = "zoteroclaw:discusses",
}

/**
 * Relation metadata
 */
export interface RelationMetadata {
  type: RelationType;
  confidence: number;
  source: "ai" | "user";
  timestamp: number;
  reason?: string;
}

/**
 * Relation manager
 */
class RelationManager {
  private cache: Map<number, Map<number, RelationMetadata>> = new Map();

  /**
   * Add a relationship between two items
   */
  async addRelation(
    itemID: number,
    relatedItemID: number,
    type: RelationType,
    metadata: Partial<RelationMetadata> = {}
  ): Promise<boolean> {
    try {
      // Add to Zotero Relations
      const Relations = (Zotero as any).Relations;
      if (!Relations) {
        log("Relations API not available");
        return false;
      }

      const uri = `zotero://items/${relatedItemID}`;
      await Relations.add(itemID, type, uri);

      // Store metadata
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

      log(`Added relation: ${itemID} -> ${relatedItemID} (${type})`);
      return true;
    } catch (e) {
      log("Failed to add relation:", e);
      return false;
    }
  }

  /**
   * Get all relations for an item
   */
  async getRelations(itemID: number): Promise<Map<number, RelationMetadata>> {
    // Check cache first
    if (this.cache.has(itemID)) {
      return this.cache.get(itemID)!;
    }

    // Load from Zotero Relations
    const Relations = (Zotero as any).Relations;
    if (!Relations) {
      return new Map();
    }

    try {
      const relations = await Relations.getByPredicate(
        itemID,
        RelationType.RELATED
      );

      const relationMap = new Map<number, RelationMetadata>();

      for (const relation of relations) {
        const uri = relation.object;
        const match = uri.match(/zotero:\/\/items\/(\d+)/);
        if (match) {
          const relatedItemID = parseInt(match[1]);
          relationMap.set(relatedItemID, {
            type: relation.predicate as RelationType,
            confidence: 0.5,
            source: "user",
            timestamp: Date.now(),
          });
        }
      }

      this.cache.set(itemID, relationMap);
      return relationMap;
    } catch (e) {
      log("Failed to get relations:", e);
      return new Map();
    }
  }

  /**
   * Get AI-suggested related items
   */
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

  /**
   * Add multiple AI-suggested relations
   */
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
        RelationType.SIMILAR,
        {
          confidence: suggestion.confidence,
          source: "ai",
          reason: suggestion.reason,
        }
      );
    }
  }

  /**
   * Remove a relation
   */
  async removeRelation(
    itemID: number,
    relatedItemID: number,
    type?: RelationType
  ): Promise<boolean> {
    try {
      const Relations = (Zotero as any).Relations;
      if (!Relations) {
        return false;
      }

      const uri = `zotero://items/${relatedItemID}`;

      if (type) {
        await Relations.remove(itemID, type, uri);
      } else {
        // Remove all relations to this item
        const allRelations = await Relations.get(itemID);
        for (const relation of allRelations) {
          if (relation.object === uri) {
            await Relations.remove(itemID, relation.predicate, uri);
          }
        }
      }

      // Update cache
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

      log(`Removed relation: ${itemID} -> ${relatedItemID}`);
      return true;
    } catch (e) {
      log("Failed to remove relation:", e);
      return false;
    }
  }

  /**
   * Clear all AI-suggested relations for an item
   */
  async clearAIRelations(itemID: number): Promise<void> {
    const relations = await this.getRelations(itemID);

    for (const [relatedID, metadata] of relations) {
      if (metadata.source === "ai") {
        await this.removeRelation(itemID, relatedID, metadata.type);
      }
    }
  }

  /**
   * Find mutually related items (bidirectional relations)
   */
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

  /**
   * Get relation statistics
   */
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

  /**
   * Clear cache
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Clear cache for specific item
   */
  clearItemCache(itemID: number): void {
    this.cache.delete(itemID);
  }
}

// Singleton instance
export default new RelationManager();
