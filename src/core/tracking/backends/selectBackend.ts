/**
 * selectBackend — pick the right backend for a Zotero Item.
 *
 * Decision order:
 *   1. URL ends with .pdf → ScrapeBackend (Translator can't parse PDFs)
 *   2. computerProgram + github.com URL → RepoBackend
 *   3. Otherwise → TranslatorBackend (Translator covers most academic sites)
 *   4. If primary returns null on fetch → ScrapeBackend (handled by ChangeTracker)
 *
 * @module core/tracking/backends/selectBackend
 */

import type { ResourceBackend, ZoteroItemRef } from './ResourceBackend';
import { RepoBackend } from './RepoBackend';
import { TranslatorBackend } from './TranslatorBackend';
import { ScrapeBackend } from './ScrapeBackend';

export function selectBackend(item: ZoteroItemRef): ResourceBackend {
  // PDFs can't be processed by Translator — go straight to ScrapeBackend.
  if (/\.pdf(\?|$)/i.test(item.url)) {
    return new ScrapeBackend();
  }
  if (
    item.itemType === 'computerProgram' &&
    /^https?:\/\/github\.com\//i.test(item.url)
  ) {
    return new RepoBackend();
  }
  return new TranslatorBackend();
}

export function getFallbackBackend(): ResourceBackend {
  return new ScrapeBackend();
}
