import Addon from "./addon";
import { config } from "../package.json";

// @ts-expect-error - Zotero is a global in Zotero environment
if (!Zotero[config.addonInstance]) {
  _globalThis.addon = new Addon();
  // @ts-expect-error - Plugin instance is not typed
  Zotero[config.addonInstance] = _globalThis.addon;
}

function defineGlobal(name: string): void;
function defineGlobal(name: string, getter: () => any): void;
function defineGlobal(name: string, getter?: () => any) {
  Object.defineProperty(_globalThis, name, {
    get() {
      return getter ? getter() : Zotero.getGlobal(name);
    },
  });
}
