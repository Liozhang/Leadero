/**
 * Zotero Collections API Integration
 *
 * Collection management including creation, bulk operations, and AI organization
 */

import { log } from "../../utils/logger";

/**
 * Collection info
 */
export interface CollectionInfo {
  id: number;
  name: string;
  parentID: number;
  level: number;
  childCount: number;
  itemCount: number;
}

/**
 * Collection tree node
 */
export interface CollectionTreeNode extends CollectionInfo {
  children: CollectionTreeNode[];
}

/**
 * Collections manager
 */
class CollectionsManager {
  /**
   * Create a new collection
   */
  async createCollection(
    name: string,
    parentID?: number,
    libraryID?: number
  ): Promise<number> {
    try {
      const collection = new Zotero.Collection();
      collection.name = name;
      // parentID can be false for root collections
      (collection as any).parentID = parentID !== undefined ? parentID : false;

      await collection.saveTx();
      log(`Created collection "${name}" with ID ${collection.id}`);
      return collection.id;
    } catch (e) {
      log(`Failed to create collection "${name}":`, e);
      throw e;
    }
  }

  /**
   * Get collection by ID
   */
  async getCollection(collectionID: number): Promise<Zotero.Collection | null> {
    try {
      return await Zotero.Collections.getAsync(collectionID);
    } catch (e) {
      log(`Failed to get collection ${collectionID}:`, e);
      return null;
    }
  }

  /**
   * Get collection info
   */
  async getCollectionInfo(collectionID: number): Promise<CollectionInfo | null> {
    const collection = await this.getCollection(collectionID);
    if (!collection) return null;

    const childItems = await collection.getChildItems();
    const childCollections = await collection.getChildCollections();

    return {
      id: collection.id,
      name: collection.name,
      parentID: collection.parentID || 0,
      level: this.calculateCollectionLevel(collection),
      childCount: childCollections.length,
      itemCount: childItems.length,
    };
  }

  /**
   * Calculate collection nesting level
   */
  private calculateCollectionLevel(collection: Zotero.Collection): number {
    let level = 0;
    let current = collection;

    while (current.parentID) {
      level++;
      const parent = (Zotero.Collections.get(current.parentID) as Zotero.Collection);
      if (!parent) break;
      current = parent;
    }

    return level;
  }

  /**
   * Get all collections as a tree
   */
  async getCollectionTree(
    libraryID?: number
  ): Promise<CollectionTreeNode[]> {
    try {
      // Use getUserLibraryID to get collections
      const libID = libraryID || Zotero.Libraries.userLibraryID;
      const collections = await (Zotero as any).Collections.getAll(libID) || [];

      // Build tree structure
      const nodeMap = new Map<number, CollectionTreeNode>();
      const rootNodes: CollectionTreeNode[] = [];

      // First pass: create nodes
      for (const collection of collections) {
        const node: CollectionTreeNode = {
          id: collection.id,
          name: collection.name,
          parentID: collection.parentID || 0,
          level: 0,
          childCount: 0,
          itemCount: 0,
          children: [],
        };
        nodeMap.set(collection.id, node);
      }

      // Second pass: build hierarchy
      for (const [id, node] of nodeMap) {
        if (node.parentID === 0) {
          rootNodes.push(node);
        } else {
          const parent = nodeMap.get(node.parentID);
          if (parent) {
            parent.children.push(node);
            parent.childCount++;
          }
        }
      }

      return rootNodes;
    } catch (e) {
      log("Failed to get collection tree:", e);
      return [];
    }
  }

  /**
   * Search collections by name
   */
  async searchCollections(
    query: string,
    libraryID?: number
  ): Promise<CollectionInfo[]> {
    try {
      const libID = libraryID || Zotero.Libraries.userLibraryID;
      const collections = await (Zotero as any).Collections.getAll(libID) || [];

      const queryLower = query.toLowerCase();
      const results: CollectionInfo[] = [];

      for (const collection of collections) {
        if (collection.name.toLowerCase().includes(queryLower)) {
          const info = await this.getCollectionInfo(collection.id);
          if (info) {
            results.push(info);
          }
        }
      }

      return results;
    } catch (e) {
      log(`Failed to search collections for "${query}":`, e);
      return [];
    }
  }

  /**
   * Add items to collection
   */
  async addItemsToCollection(
    collectionID: number,
    itemIDs: number[]
  ): Promise<boolean> {
    try {
      const collection = await this.getCollection(collectionID);
      if (!collection) {
        log(`Collection ${collectionID} not found`);
        return false;
      }

      await collection.addItems(itemIDs);
      log(`Added ${itemIDs.length} items to collection ${collectionID}`);
      return true;
    } catch (e) {
      log(`Failed to add items to collection ${collectionID}:`, e);
      return false;
    }
  }

  /**
   * Remove items from collection
   */
  async removeItemsFromCollection(
    collectionID: number,
    itemIDs: number[]
  ): Promise<boolean> {
    try {
      const collection = await this.getCollection(collectionID);
      if (!collection) return false;

      await collection.removeItems(itemIDs);
      log(`Removed ${itemIDs.length} items from collection ${collectionID}`);
      return true;
    } catch (e) {
      log(`Failed to remove items from collection ${collectionID}:`, e);
      return false;
    }
  }

  /**
   * Move items between collections
   */
  async moveItems(
    itemIDs: number[],
    fromCollectionID: number,
    toCollectionID: number
  ): Promise<boolean> {
    try {
      // Add to target collection
      await this.addItemsToCollection(toCollectionID, itemIDs);

      // Remove from source collection
      await this.removeItemsFromCollection(fromCollectionID, itemIDs);

      log(`Moved ${itemIDs.length} items from collection ${fromCollectionID} to ${toCollectionID}`);
      return true;
    } catch (e) {
      log(`Failed to move items:`, e);
      return false;
    }
  }

  /**
   * Get items in collection (including subcollections)
   */
  async getItemsInCollection(
    collectionID: number,
    recursive: boolean = true
  ): Promise<Zotero.Item[]> {
    try {
      const collection = await this.getCollection(collectionID);
      if (!collection) return [];

      let itemIDs: number[] = [];

      if (recursive) {
        // Get items from all subcollections
        const descendants = await this.getDescendantCollectionIDs(collectionID);
        for (const descID of descendants) {
          const descCollection = await this.getCollection(descID);
          if (descCollection) {
            const items = await descCollection.getChildItems();
            itemIDs.push(...items.map(i => i.id));
          }
        }
      } else {
        // Only direct items
        const items = await collection.getChildItems();
        itemIDs = items.map(i => i.id);
      }

      return await Zotero.Items.getAsync(itemIDs);
    } catch (e) {
      log(`Failed to get items in collection ${collectionID}:`, e);
      return [];
    }
  }

  /**
   * Get descendant collection IDs
   */
  async getDescendantCollectionIDs(collectionID: number): Promise<number[]> {
    const descendants: number[] = [];
    const visited = new Set<number>();

    const traverse = async (id: number) => {
      if (visited.has(id)) return;
      visited.add(id);

      const collection = await this.getCollection(id);
      if (!collection) return;

      const children = await collection.getChildCollections();
      for (const child of children) {
        descendants.push(child.id);
        await traverse(child.id);
      }
    };

    await traverse(collectionID);
    return descendants;
  }

  /**
   * Update collection
   */
  async updateCollection(
    collectionID: number,
    updates: {
      name?: string;
      parentID?: number;
    }
  ): Promise<boolean> {
    try {
      const collection = await this.getCollection(collectionID);
      if (!collection) return false;

      if (updates.name !== undefined) {
        collection.name = updates.name;
      }
      if (updates.parentID !== undefined) {
        collection.parentID = updates.parentID;
      }

      await collection.saveTx();
      log(`Updated collection ${collectionID}`);
      return true;
    } catch (e) {
      log(`Failed to update collection ${collectionID}:`, e);
      return false;
    }
  }

  /**
   * Delete collection
   */
  async deleteCollection(collectionID: number): Promise<boolean> {
    try {
      const collection = await this.getCollection(collectionID);
      if (!collection) return false;

      // Option: move items to parent or delete
      // For now, just delete the collection (items remain in library)
      await collection.eraseTx();
      log(`Deleted collection ${collectionID}`);
      return true;
    } catch (e) {
      log(`Failed to delete collection ${collectionID}:`, e);
      return false;
    }
  }

  /**
   * AI Auto-organize: Create collection and add related items
   */
  async autoOrganizeByTopic(
    topic: string,
    itemIDs: number[],
    parentCollectionID?: number
  ): Promise<number | null> {
    try {
      // Create new collection
      const collectionID = await this.createCollection(
        `AI: ${topic}`,
        parentCollectionID
      );

      // Add items to collection
      await this.addItemsToCollection(collectionID, itemIDs);

      // Add AI-generated tag
      for (const itemID of itemIDs) {
        const item = Zotero.Items.get(itemID);
        if (item) {
          item.addTag(`AI: ${topic}`);
          await item.saveTx();
        }
      }

      log(`Auto-organized ${itemIDs.length} items into collection for topic "${topic}"`);
      return collectionID;
    } catch (e) {
      log(`Failed to auto-organize for topic "${topic}":`, e);
      return null;
    }
  }

  /**
   * Create smart collection (saved search)
   */
  async createSmartCollection(
    name: string,
    conditions: Array<{
      field: string;
      operator: string;
      value: string;
    }>,
    parentID?: number
  ): Promise<number | null> {
    try {
      const search = new Zotero.Search();
      search.name = name;

      for (const condition of conditions) {
        (search as any).addCondition(condition.field, condition.operator, condition.value);
      }

      await search.saveTx();

      // Link to parent collection if specified (Zotero 8+)
      if (parentID !== undefined && search.id) {
        const parent = await this.getCollection(parentID);
        if (parent && (parent as any).setSavedSearch) {
          await (parent as any).setSavedSearch(search.id);
        }
      }

      log(`Created smart collection "${name}"`);
      return search.id;
    } catch (e) {
      log(`Failed to create smart collection "${name}":`, e);
      return null;
    }
  }

  /**
   * Get collection statistics
   */
  async getCollectionStats(collectionID: number): Promise<{
    totalItems: number;
    totalNotes: number;
    totalAttachments: number;
    topTags: Array<{ tag: string; count: number }>;
  }> {
    try {
      const items = await this.getItemsInCollection(collectionID, true);

      let totalNotes = 0;
      let totalAttachments = 0;
      const tagCounts: Record<string, number> = {};

      for (const item of items) {
        if (item.isNote()) totalNotes++;
        if (item.isAttachment()) totalAttachments++;

        const tags = item.getTags();
        for (const tag of tags) {
          tagCounts[tag.tag] = (tagCounts[tag.tag] || 0) + 1;
        }
      }

      const topTags = Object.entries(tagCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([tag, count]) => ({ tag, count }));

      return {
        totalItems: items.length,
        totalNotes,
        totalAttachments,
        topTags,
      };
    } catch (e) {
      log(`Failed to get stats for collection ${collectionID}:`, e);
      return {
        totalItems: 0,
        totalNotes: 0,
        totalAttachments: 0,
        topTags: [],
      };
    }
  }
}

// Singleton instance
const collectionsManager = new CollectionsManager();

// Export
export default collectionsManager;
export { CollectionsManager };
