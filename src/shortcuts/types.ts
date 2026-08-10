import chatWindowManager from "../ui/chat/ChatWindowManager";
import { getSelectedItemIds } from "../modules/menuManager";
import { executeTool } from "../core/tool/builtin/registry";
import progressWindowManager from "../core/progress/ProgressWindowManager";

export interface ShortcutContext {
  getSelectedItemIds: typeof getSelectedItemIds;
  chatWindowManager: typeof chatWindowManager;
  executeTool: typeof executeTool;
  openChatAndReady: () => Promise<any>; // opens chat and waits 500ms
  progressWindowManager: typeof progressWindowManager;
}

export type ShortcutHandler = (ctx: ShortcutContext) => Promise<void>;
