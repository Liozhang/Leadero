/**
 * Zotero Groups API Integration
 *
 * Group collaboration management
 */

import { log } from "../../utils/logger";

/**
 * Group info
 */
export interface GroupInfo {
  id: number;
  name: string;
  description: string;
  owner: string;
  type: "PublicOpen" | "PublicClosed" | "Private";
  memberCount: number;
  isWritable: boolean;
}

/**
 * Groups manager
 */
class GroupsManager {
  /**
   * Get all user's groups
   */
  async getAllGroups(): Promise<GroupInfo[]> {
    try {
      const groups = await Zotero.Groups.getAll();

      return groups.map((g: any) => ({
        id: g.id,
        name: g.name,
        description: g.description || "",
        owner: g.owner,
        type: g.type,
        memberCount: g.memberCount || 0,
        isWritable: g.editable || false,
      }));
    } catch (e) {
      log("Failed to get groups:", e);
      return [];
    }
  }

  /**
   * Get group by ID
   */
  async getGroup(groupID: number): Promise<GroupInfo | null> {
    try {
      const group = await Zotero.Groups.get(groupID);
      if (!group) return null;

      return {
        id: group.id,
        name: group.name,
        description: (group as any).description || "",
        owner: (group as any).owner || "",
        type: (group as any).type || "Private",
        memberCount: (group as any).memberCount || 0,
        isWritable: group.editable || false,
      };
    } catch (e) {
      log(`Failed to get group ${groupID}:`, e);
      return null;
    }
  }

  /**
   * Share items to group
   */
  async shareToGroup(
    itemIDs: number[],
    groupID: number
  ): Promise<boolean> {
    try {
      const group = await Zotero.Groups.get(groupID);
      if (!group) {
        log(`Group ${groupID} not found`);
        return false;
      }

      await (group as any).addItems(itemIDs);
      log(`Shared ${itemIDs.length} items to group ${groupID}`);
      return true;
    } catch (e) {
      log(`Failed to share items to group ${groupID}:`, e);
      return false;
    }
  }

  /**
   * Create new group
   */
  async createGroup(
    name: string,
    type: "PublicOpen" | "PublicClosed" | "Private" = "Private",
    description?: string
  ): Promise<number | null> {
    try {
      const group = new Zotero.Group();
      (group as any).name = name;
      (group as any).type = type;
      if (description) {
        (group as any).description = description;
      }

      await group.saveTx();
      log(`Created group "${name}" with ID ${group.id}`);
      return group.id;
    } catch (e) {
      log(`Failed to create group "${name}":`, e);
      return null;
    }
  }
}

// Singleton instance
const groupsManager = new GroupsManager();

// Export
export default groupsManager;
export { GroupsManager };
