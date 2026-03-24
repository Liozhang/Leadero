import { BasicTool } from "zotero-plugin-toolkit";
import Addon from "./addon";
import { config } from "../package.json";

const basicTool = new BasicTool();

// @ts-expect-error - Plugin instance is not typed
if (!basicTool.getGlobal("Zotero")[config.addonInstance]) {
  // Log early in the loading process (using direct Zotero.debug since logger might not be available)
  (basicTool.getGlobal("Zotero")).debug("[ZoteroClaw] index.ts: Creating new Addon instance...");

  _globalThis.addon = new Addon();
  defineGlobal("ztoolkit", () => {
    return _globalThis.addon.data.ztoolkit;
  });
  // @ts-expect-error - Plugin instance is not typed
  Zotero[config.addonInstance] = addon;

  (basicTool.getGlobal("Zotero")).debug("[ZoteroClaw] index.ts: Addon registered to Zotero." + config.addonInstance + " ✓");
} else {
  (basicTool.getGlobal("Zotero")).debug("[ZoteroClaw] index.ts: Plugin instance already exists, skipping registration");
}

function defineGlobal(name: Parameters<BasicTool["getGlobal"]>[0]): void;
function defineGlobal(name: string, getter: () => any): void;
function defineGlobal(name: string, getter?: () => any) {
  Object.defineProperty(_globalThis, name, {
    get() {
      return getter ? getter() : basicTool.getGlobal(name);
    },
  });
}
