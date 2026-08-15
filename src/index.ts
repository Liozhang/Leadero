// Patch Web Streams API globals before ai@7 loads (see ./polyfills/streams.ts for why
// this is a dedicated module and why we use the ponyfill entry, not /polyfill).
import "./polyfills/streams";
// Patch AbortController before any tool/pipeline code runs (the bootstrap
// loadSubScript scope has no Web platform APIs — see the module header).
import "./polyfills/abortController";
import Addon from "./addon";
import { config } from "../package.json";

// @ts-expect-error - Zotero is a global in Zotero environment
if (!Zotero[config.addonInstance]) {
  _globalThis.addon = new Addon();
  // @ts-expect-error - Plugin instance is not typed
  Zotero[config.addonInstance] = _globalThis.addon;
}
