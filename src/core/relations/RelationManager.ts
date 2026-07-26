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
  private cache: Map<string, Map<number, RelationMetadata>> = new Map();

  private cacheKey(itemID: number, predicate: string): string {
    return `${itemID}:${predicate}`;
  }

  /**
   * Build Zotero-native URI for an item via Zotero.URI.getItemURI().
   * Produces: http://zotero.org/users/local/XXX/items/KEY
   */
  private toItemURI(itemId: number): string | null {
    try {
      const item = Zotero.Items.get(itemId);
      if (!item) return null;
      return (Zotero as any).URI.getItemURI(item);
    } catch {
      return null;
    }
  }

  /**
   * Resolve a relation URI to a numeric item ID.
   * Supports both Zotero-native URIs and legacy zotero://items/N format.
   */
  private resolveURIToItemID(uri: string): number | null {
    // Zotero-native URI: http://zotero.org/users/.../items/KEY
    try {
      const parsed = (Zotero as any).URI.getURIItemLibraryKey(uri);
      if (parsed?.libraryID != null && parsed?.key) {
        const item = Zotero.Items.getByLibraryAndKey(parsed.libraryID, parsed.key);
        if (item) return item.id;
      }
    } catch { /* not a Zotero URI */ }

    // Legacy format: zotero://items/N
    const legacyMatch = uri.match(/zotero:\/\/items\/(\d+)/);
    if (legacyMatch) {
      return parseInt(legacyMatch[1], 10);
    }

    return null;
  }

  async addRelation(
    itemID: number,
    relatedItemID: number,
    type: RelationType,
    metadata: Partial<RelationMetadata> = {}
  ): Promise<boolean> {
    try {
      const item = Zotero.Items.get(itemID);
      const targetItem = Zotero.Items.get(relatedItemID);
      if (!item || !targetItem || !item.addRelation) return false;

      const uri = this.toItemURI(relatedItemID);
      if (!uri) return false;

      item.addRelation(type as any, uri);
      await item.save({ skipDateModifiedUpdate: true });

      const cacheKey = this.cacheKey(itemID, type);
      if (!this.cache.has(cacheKey)) {
        this.cache.set(cacheKey, new Map());
      }

      this.cache.get(cacheKey)!.set(relatedItemID, {
        type,
        confidence: metadata.confidence ?? 0.5,
        source: metadata.source || "ai",
        timestamp: metadata.timestamp || Date.now(),
        reason: metadata.reason,
      });

      return true;
    } catch (_e) {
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
    const cacheKey = this.cacheKey(itemID, predicate);
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    try {
      const item = Zotero.Items.get(itemID);
      if (!item || !item.getRelationsByPredicate) return new Map();

      const uris: string[] = item.getRelationsByPredicate(predicate as any) as any;
      const relationMap = new Map<number, RelationMetadata>();

      for (const uri of uris) {
        const relatedItemID = this.resolveURIToItemID(uri);
        if (relatedItemID != null) {
          relationMap.set(relatedItemID, {
            type: predicate as RelationType,
            confidence: 0.5,
            source: "user",
            timestamp: Date.now(),
          });
        }
      }

      this.cache.set(cacheKey, relationMap);
      return relationMap;
    } catch (_e) {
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

      const uri = this.toItemURI(relatedItemID);
      if (!uri) return false;

      if (type) {
        item.removeRelation(type as any, uri);
        await item.save({ skipDateModifiedUpdate: true });
      } else {
        // Remove all relations to this item (match by resolved item ID)
        const allRelations = (item as any).getRelations?.() || {};
        for (const [predicate, objects] of Object.entries(allRelations)) {
          for (const objUri of objects as string[]) {
            const resolvedID = this.resolveURIToItemID(objUri);
            if (resolvedID === relatedItemID) {
              item.removeRelation(predicate as any, objUri);
            }
          }
        }
        await item.save({ skipDateModifiedUpdate: true });
      }

      for (const key of this.cache.keys()) {
        if (key.startsWith(`${itemID}:`)) {
          const map = this.cache.get(key)!;
          if (type) {
            const metadata = map.get(relatedItemID);
            if (metadata && metadata.type === type) {
              map.delete(relatedItemID);
            }
          } else {
            map.delete(relatedItemID);
          }
        }
      }

      return true;
    } catch (_e) {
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
    for (const key of [...this.cache.keys()]) {
      if (key.startsWith(`${itemID}:`)) {
        this.cache.delete(key);
      }
    }
  }
}

export default new RelationManager();
