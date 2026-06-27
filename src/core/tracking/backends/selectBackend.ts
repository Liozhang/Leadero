/**
 * selectBackend — pick the right backend for a Zotero Item.
 *
 * Decision order:
 *   1. computerProgram + github.com URL → RepoBackend
 *   2. Otherwise → TranslatorBackend (Translator covers most academic sites)
 *   3. If TranslatorBackend returns null on first fetch → ScrapeBackend (fallback)
 *
 * Step 3 is handled inside ChangeTracker; selectBackend itself returns the
 * "primary" backend to try first.
 *
 * @module core/tracking/backends/selectBackend
 */

import type { ResourceBackend, ZoteroItemRef } from './ResourceBackend';
import { RepoBackend } from './RepoBackend';
import { TranslatorBackend } from './TranslatorBackend';
import { ScrapeBackend } from './ScrapeBackend';

export function selectBackend(item: ZoteroItemRef): ResourceBackend {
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
