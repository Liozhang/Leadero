import { ShortcutContext, ShortcutHandler } from "./types";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import { getSelectedItemIds } from "../modules/menuManager";
import { executeSkill } from "../core/skill/builtin/registry";
import progressWindowManager from "../core/progress/ProgressWindowManager";
import { openChatAndReady } from "./helpers";

import { windowShortcuts } from "./window";
import { batchShortcuts } from "./batch";
import { analysisShortcuts } from "./analysis";
import { annotationShortcuts } from "./annotations";
import { quickActionShortcuts } from "./quickActions";
import { exportShortcuts } from "./export";
import { chatShortcuts } from "./chat";

export const shortcutHandlers: Record<string, ShortcutHandler> = {
  ...windowShortcuts,
  ...batchShortcuts,
  ...analysisShortcuts,
  ...annotationShortcuts,
  ...quickActionShortcuts,
  ...exportShortcuts,
  ...chatShortcuts,

  findPdf: async (_ctx: ShortcutContext) => {
    // TODO: not implemented — registered in ShortcutManager but has no real handler
  },
};

const ctx: ShortcutContext = {
  getSelectedItemIds,
  chatWindowManager,
  executeSkill,
  openChatAndReady,
  progressWindowManager,
};

export async function handleShortcut(type: string): Promise<void> {
  const handler = shortcutHandlers[type];
  if (handler) {
    await handler(ctx);
  }
  // Unknown action types are silently ignored (matching original default behavior)
}
