import chatWindowManager from "../ui/chat/ChatWindowManager";
import { getSelectedItemIds } from "../modules/menuManager";
import { executeSkill } from "../core/skill/builtin/registry";

export interface ShortcutContext {
  getSelectedItemIds: typeof getSelectedItemIds;
  chatWindowManager: typeof chatWindowManager;
  executeSkill: typeof executeSkill;
  openChatAndReady: () => Promise<any>; // opens chat and waits 500ms
}

export type ShortcutHandler = (ctx: ShortcutContext) => Promise<void>;
