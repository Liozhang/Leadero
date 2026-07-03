// Polyfill Web Streams API (TransformStream/ReadableStream/WritableStream).
// ai@7's eventsource-parser (SSE parsing) extends TransformStream at module top-level;
// Zotero SpiderMonkey lacks these globals, so the polyfill MUST load before ai@7.
import "web-streams-polyfill/polyfill";
import Addon from "./addon";
import { config } from "../package.json";

// @ts-expect-error - Zotero is a global in Zotero environment
if (!Zotero[config.addonInstance]) {
  _globalThis.addon = new Addon();
  // @ts-expect-error - Plugin instance is not typed
  Zotero[config.addonInstance] = _globalThis.addon;
}
