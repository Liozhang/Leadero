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

/** Max 1 concurrent HiddenBrowser for translator (structural metadata, no need for parallelism). */
const semaphore = new Semaphore(1);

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
  } catch {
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
    let browser: any = null;

    try {
      browser = new HiddenBrowserClass();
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
    } catch {
      return null;
    } finally {
      if (browser) {
        try { browser.destroy(); } catch { /* ignore cleanup errors */ }
      }
      release();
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
