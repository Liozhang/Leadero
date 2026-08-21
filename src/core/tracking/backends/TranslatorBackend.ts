/**
 * TranslatorBackend — primary backend.
 *
 * Uses Zotero's Translator system to extract structured metadata from
 * the Item's source URL. Hashes the metadata dict for high-precision
 * change detection (immune to ad/timestamp noise that breaks HTML hash).
 *
 * Requires a HiddenBrowser instance to load the page and obtain a
 * rendered document for the translator. Concurrent calls are limited
 * via a semaphore (max 1) to avoid resource contention.
 *
 * @module core/tracking/backends/TranslatorBackend
 */

import type {
  ResourceBackend,
  ZoteroItemRef,
  BackendSnapshot,
  ChangeResult,
} from './ResourceBackend';
import { md5Hash, diffMetadata } from './ResourceBackend';
import { Semaphore } from '../../../utils/Semaphore';
import { withTimeout } from '../../../utils/timeout';

/** Max 1 concurrent HiddenBrowser for translator (structural metadata, no need for parallelism). */
const semaphore = new Semaphore(1);

/** Total fetch timeout — prevents Semaphore(1) being held forever if a page
 *  hangs during load/translate. Mirrors FetchWithBrowser's 20s guard. */
const FETCH_TIMEOUT_MS = 30_000;

/** HiddenBrowser class availability cache */
let _hiddenBrowserClass: any = null;

/**
 * Lazy-load HiddenBrowser class from Zotero's internal module.
 * Returns null if unavailable (e.g., Zotero version too old).
 */
function getHiddenBrowserClass(): any {
  if (_hiddenBrowserClass !== null) return _hiddenBrowserClass;
  try {
    const mod = ChromeUtils.importESModule('chrome://zotero/content/HiddenBrowser.mjs');
    _hiddenBrowserClass = typeof mod.HiddenBrowser === 'function' ? mod.HiddenBrowser : false;
  } catch (e) {
    Zotero.debug("[Leadero] TranslatorBackend: " + e);
    _hiddenBrowserClass = false;
  }
  return _hiddenBrowserClass;
}

/** Stable field order for hash determinism. */
const FIELDS_FOR_HASH = [
  'title',
  'abstractNote',
  'publicationTitle',
  'date',
  'DOI',
  'url',
  'creators',
];

/**
 * Canonicalise raw translator output into a flat string map.
 * Array fields (creators) are serialised deterministically.
 */
function canonicalMetadata(raw: Record<string, any>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of FIELDS_FOR_HASH) {
    if (raw[k] === undefined || raw[k] === null) continue;
    const v = Array.isArray(raw[k])
      ? (raw[k] as unknown[]).map((c: any) => c?.lastName || c?.name || String(c)).join('; ')
      : String(raw[k]);
    out[k] = v;
  }
  return out;
}

export class TranslatorBackend implements ResourceBackend {
  async fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null> {
    const HiddenBrowserClass = getHiddenBrowserClass();
    if (!HiddenBrowserClass) return null;

    const release = await semaphore.acquire();

    try {
      // Wrap the entire load+translate flow in a timeout so a hanging page
      // cannot hold the Semaphore(1) slot forever (the most fragile combo
      // identified in the codebase audit). On timeout, returns null (treated
      // as transient failure → ScrapeBackend fallback).
      //
      // NOTE: withTimeout cannot cancel the underlying HiddenBrowser load (JS
      // promises are uncancellable), so fetchCore owns browser lifecycle
      // (create + destroy in its own finally) to avoid leaking on timeout.
      return await withTimeout(
        this.fetchCore(item, HiddenBrowserClass),
        FETCH_TIMEOUT_MS,
        'TranslatorBackend.fetch',
      );
    } catch (e) {
      Zotero.debug("[Leadero] TranslatorBackend: " + e);
      return null;
    } finally {
      release();
    }
  }

  /** Core fetch+translate logic. Owns the HiddenBrowser lifecycle (destroy in
   *  finally) so it cleans up even if withTimeout races ahead. */
  private async fetchCore(item: ZoteroItemRef, HiddenBrowserClass: any): Promise<BackendSnapshot | null> {
    const browser = new HiddenBrowserClass();
    try {
      const loaded = await browser.load(item.url);
      if (!loaded) return null;

    // Wait for the document to be ready
    await browser.waitForDocument({ allowInteractiveAfter: 2000 });
    // SPA hydration delay — some sites populate content after DOMContentLoaded
    // (React/Vue hydration). Without this, getDocument() captures pre-hydration DOM.
    await new Promise((r) => setTimeout(r, 1000));

    // HiddenBrowser is remote (cross-process) — must use getDocument() to
    // serialize DOM across the boundary. Direct contentDocument access
    // returns null on remote browsers.
    const wrappedDoc = await browser.getDocument();
    if (!wrappedDoc) return null;

    const translate = new (Zotero as any).Translate.Web();
    translate.setDocument(wrappedDoc);

    const translators = await translate.getTranslators();
    if (!translators || translators.length === 0) return null;

    translate.setTranslator(translators[0]);

    // Handle "select" callback for translators that return multiple items
    translate.setHandler('select', (_trans: any, items: any[], callback: any) => {
      for (const i in items) {
        const obj: Record<string, any> = {};
        obj[i] = items[i];
        callback(obj);
        return;
      }
    });

    const items = await translate.translate({
      libraryID: false,
      saveAttachments: false,
    });
    if (!items || items.length === 0) return null;

    const metadata = canonicalMetadata(items[0]);
    const hash = md5Hash(JSON.stringify(metadata));
    return { hash, metadata };
    } finally {
      // Always destroy the HiddenBrowser, even if withTimeout races ahead —
      // JS promises can't be cancelled, so this is the only cleanup path.
      try { browser.destroy(); } catch (e) {         Zotero.debug("[Leadero] TranslatorBackend: " + e);  /* ignore cleanup errors */ }
    }
  }

  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult {
    if (!old.hash || !cur.hash) {
      return { changed: false, changeType: 'metadata' };
    }
    if (old.hash === cur.hash) {
      return { changed: false, changeType: 'metadata' };
    }
    return {
      changed: true,
      changeType: 'metadata',
      fieldChanges: diffMetadata(old.metadata, cur.metadata),
    };
  }
}
