/**
 * injectIncrementalEvidence — Research backflow (T7).
 *
 * Pulls undigested tracking events for a theme and creates a real Zotero item
 * per event, so the event can become a CITABLE piece of evidence inside Deep
 * Research. This closes the "tracking → research" loop: what the tracking system
 * observed (new publications, page changes, releases) is fed into the research
 * pipeline as high-priority seed evidence, rather than sitting unread.
 *
 * Why real Zotero items? Deep Research's citation verifier (R9,
 * citation-verification.ts:68-88) only accepts `[[itemId:N]]` whose N matches an
 * EvidenceEntry.parentItemId that is a REAL Zotero item. A tracking event about a
 * paper NOT in the user's library has no itemId — so we create one (mirroring
 * EvidenceStore.archiveWebpage's pattern) and return its id for the caller to
 * attach as parentItemId.
 *
 * This module only CREATES items + returns data; the actual EvidenceEntry write
 * is done by EvidenceStore.archiveTrackingEvidence (which bypasses trackSave to
 * keep noteId=0 and avoid the P1 "unread citation" trap).
 *
 * @module core/tracking/injectIncrementalEvidence
 */

import eventStore from './EventStore';
import themeStore from './ThemeStore';
import entityStore from './EntityStore';
import type { TrackingEvent } from './types';

export interface InjectedEvidence {
  /** Real Zotero item id created for this event. Pass 0 if creation failed. */
  zoteroItemId: number;
  title: string;
  /** Substantial text for R10 similarity check (paper title + abstract snippet). */
  excerpt: string;
  source: string;
  /** The tracking event id, to mark digested after injection. */
  eventId: string;
}

export interface InjectionResult {
  injected: InjectedEvidence[];
  eventIds: string[];
}

/**
 * Fetch undigested events for a theme (newer than last research run) and create
 * a Zotero item for each. Caps at 8 to avoid overflowing the 3000-char manifest
 * (EvidenceStore.getManifestSummary truncates, which would push out real evidence).
 *
 * @returns items to inject + event ids to mark digested.
 */
export async function injectIncrementalEvidence(
  themeId: string,
  opts?: { signal?: AbortSignal },
): Promise<InjectionResult> {
  const theme = await themeStore.get(themeId);
  const since = theme?.lastResearchAt ?? 0;

  // Resolve entity ids for this theme, then fetch their undigested events.
  const entityIds = await themeStore.listEntityIds(themeId);
  if (entityIds.length === 0) return { injected: [], eventIds: [] };

  const events = await eventStore.listUndigested({ entityIds, since, limit: 8 });
  if (events.length === 0) return { injected: [], eventIds: [] };

  const injected: InjectedEvidence[] = [];
  const eventIds: string[] = [];

  for (const evt of events) {
    // H-7: honor cancellation between events — the caller aborts on its 60s
    // timeout and then awaits the PARTIAL result (already-created items are
    // finalized; unprocessed events stay undigested for the next run).
    if (opts?.signal?.aborted) break;
    try {
      const itemId = await createItemForEvent(evt);
      if (itemId > 0) {
        injected.push({
          zoteroItemId: itemId,
          title: evt.summary,
          excerpt: buildExcerpt(evt),
          source: `tracking:${evt.changeType}`,
          eventId: evt.id,
        });
        eventIds.push(evt.id);
      }
    } catch (e) {
      // Single-item failure is non-fatal; skip this event.
      Zotero.debug(`[Leadero] injectIncrementalEvidence: item creation failed for event ${evt.id}: ${e}`);
    }
  }

  return { injected, eventIds };
}

/**
 * Create a Zotero item representing a tracking event. Uses 'journalArticle' for
 * publication events (which carry paper metadata), 'webpage' otherwise —
 * mirroring EvidenceStore.archiveWebpage (EvidenceStore.ts:833+).
 *
 * The item is tagged 'leadero-tracking-injected' so it can be distinguished from
 * user-added items and cleaned up if needed.
 */
async function createItemForEvent(evt: TrackingEvent): Promise<number> {
  const paper = evt.detail?.paper;
  const itemType = paper ? 'journalArticle' : 'webpage';

  const item = new Zotero.Item(itemType);
  // setField throws on invalid field names for the item type, so wrap each.
  // 'year' is not a Zotero field — use 'date' for publication year.
  const set = (field: string, value: string) => {
    try { item.setField(field, value); } catch { /* field not valid for type */ }
  };
  set('title', paper?.title || evt.summary);
  if (paper?.doi) set('DOI', paper.doi);
  if (paper?.year) set('date', String(paper.year));
  if (paper?.journalName) set('publicationTitle', paper.journalName);
  if (paper?.url) set('url', paper.url);
  try { item.setTags([{ tag: 'leadero-tracking-injected', type: 0 } as any]); } catch { /* ignore */ }
  await item.saveTx();
  return item.id;
}

/**
 * Build an excerpt with substantial natural-language content for R10 (Jaccard
 * similarity check). Template boilerplate scores too low (<0.1) and gets the
 * citation deleted, so we use the paper title + DOI + context.
 */
function buildExcerpt(evt: TrackingEvent): string {
  const paper = evt.detail?.paper;
  if (paper) {
    const parts = [paper.title];
    if (paper.doi) parts.push(`DOI: ${paper.doi}`);
    if (paper.journalName) parts.push(paper.journalName);
    parts.push(`(tracking-detected new publication for ${evt.changeType})`);
    return parts.join(' ').slice(0, 300);
  }
  // Non-paper events: use the summary itself (it already has substance).
  return evt.summary.slice(0, 300);
}

/**
 * Mark injected events as digested. Called by afterInit after the evidence has
 * been written into EvidenceStore, so the events are never re-injected.
 */
export async function markInjected(eventIds: string[]): Promise<void> {
  if (eventIds.length === 0) return;
  await eventStore.markDigested(eventIds);
}

/**
 * Bump the theme's research cursor forward. Called at the end of a research run
 * so the NEXT run only sees events newer than this one.
 */
export async function advanceThemeCursor(themeId: string): Promise<void> {
  await themeStore.setLastResearchAt(themeId, Date.now());
}
