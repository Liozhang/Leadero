/**
 * BrainWindowBridge - Communication bridge for Brain Dashboard iframe
 *
 * Simplified version of ChatWindowBridge, handles brain API + locale routing.
 * Protocol matches PostMessageBridge expectations:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }   (payload wraps result/error)
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/brain/BrainWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { getPref } from '../../utils/prefs';
import { restoreUndefined, replaceUndefined } from '../../bridge/PostMessageBridge';

/** All locale keys used by Brain Dashboard React UI */
const BRAIN_LOCALE_KEYS: string[] = [
  // Navigation
  'brain-nav-overview', 'brain-nav-concepts', 'brain-nav-insights',
  // Stats footer
  'brain-stats-concepts', 'brain-stats-relations', 'brain-stats-domains',
  // Overview
  'brain-loading', 'brain-overview-title', 'brain-overview-desc',
  'brain-stat-total', 'brain-stat-recent-new', 'brain-stat-relations', 'brain-stat-domains-count',
  'brain-stat-processed', 'brain-stat-total-items', 'brain-stat-abstract',
  'brain-progress-label', 'brain-recent-extractions', 'brain-no-extractions', 'brain-browse-all',
  // Level names
  'brain-level-L1', 'brain-level-L2', 'brain-level-L3', 'brain-level-L4', 'brain-level-L5',
  // Concept Browser
  'brain-concepts-title', 'brain-concepts-desc', 'brain-search-placeholder', 'brain-all-domains',
  'brain-no-concepts', 'brain-no-concepts-desc', 'brain-confidence', 'brain-source', 'brain-ignore',
  'brain-ignore-title', 'brain-ignore-confirm', 'brain-ignore-exclude-future',
  'brain-cancel', 'brain-confirm-remove',
  // Network Graph
  'brain-seed-label', 'brain-seed-selected',
  'brain-seed-search-placeholder', 'brain-seed-search-empty',
  'brain-generating', 'brain-generate-graph', 'brain-network-empty-title', 'brain-network-empty-desc',
  'brain-network-error',
  // Content Manager
  'brain-export', 'brain-total-count',
  'brain-col-concept', 'brain-col-domain', 'brain-col-level',
  // Pagination
  'brain-prev-page', 'brain-next-page',
  // Digest
  'brain-generate-digest', 'brain-digest-empty-title', 'brain-digest-empty-desc',
  'brain-digest-overview', 'brain-digest-summary',
  'brain-digest-overview-title',
  // Insights
  'brain-insights-title', 'brain-insights-desc',
  'brain-insights-opt-network', 'brain-insights-opt-browser',
  'brain-view-card', 'brain-view-table', 'brain-selected-count', 'brain-remove-selected',
  // Insights — Browser Time Filter
  'brain-filter-time-all', 'brain-filter-time-7d', 'brain-filter-time-30d',
  // Insights — Browser Group By
  'brain-group-by-level', 'brain-group-by-domain',
  // Concept Detail
  'brain-detail-keywords', 'brain-detail-created',
  'brain-detail-relations', 'brain-detail-no-relations',
  // Extraction Panel
  'brain-extraction-title', 'brain-extraction-start', 'brain-extraction-stop',
  'brain-extraction-mode-all', 'brain-extraction-mode-collection',
  'brain-extraction-mode-unprocessed', 'brain-extraction-progress',
  'brain-extraction-complete', 'brain-extraction-no-items',
  'brain-extraction-running', 'brain-extraction-cancel',
  'brain-extraction-processed-count', 'brain-extraction-unprocessed-count',
  'brain-extraction-failed-count', 'brain-extraction-new-concepts',
  'brain-extraction-not-enabled',
  'brain-extraction-already-running', 'brain-extraction-queue-busy',
  'brain-extraction-no-agent-model',
  'brain-extraction-error',
  // Item / Collection filters
  'brain-filter-all', 'brain-filter-item', 'brain-filter-collection',
  // SearchableSelect
  'searchable-select-no-match',
];

export class BrainWindowBridge {
  private win: Window | null = null;
  private iframeWindow: Window | null = null;
  private destroyed = false;

  initialize(win: Window): void {
    this.win = win;
    (win as any).__brainBridge = this;
  }

  setIframeWindow(iframeWindow: Window): void {
    this.iframeWindow = iframeWindow;
  }

  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      // Dispatch via setTimeout to decouple from postMessage event
      // and catch async errors reliably (same pattern as ChatWindowBridge)
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        this.handleRequest(data.method, payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
      }, 0);
    } else if (type === 'leadero-notify') {
      // PostMessageBridge.notify() sends { type: 'leadero-notify', event, payload }
      this.handleNotify(data.event, restoreUndefined(data.payload));
    }
  }

  private async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'brain.getStats': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.getStats();
          break;
        }
        case 'brain.searchKnowledge': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.searchKnowledge(
            payload?.query || '',
            payload?.filters || {},
            payload?.page || 1,
            payload?.pageSize || 20,
          );
          break;
        }
        case 'brain.getConcept': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.getKnowledge(payload?.id);
          break;
        }
        case 'brain.getConceptDetail': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          const concept = await store.getKnowledge(payload?.id);
          const relations = await store.getRelationsForConcept(payload?.id);
          const enriched = [];
          for (const r of relations) {
            const otherId = r.sourceId === payload?.id ? r.targetId : r.sourceId;
            const other = await store.getKnowledge(otherId);
            enriched.push({ ...r, conceptName: other?.concept || `#${otherId}`, conceptLevel: other?.level || null });
          }
          result = { concept, relations: enriched };
          break;
        }
        case 'brain.deleteKnowledge': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          await store.deleteKnowledge(payload?.ids || []);
          result = { success: true };
          break;
        }
        case 'brain.excludeConcept': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          const concept = await store.getKnowledge(payload?.conceptId);
          if (concept) {
            await store.deleteKnowledge([concept.id]);
            if (payload?.addToExclusion) {
              const { getPrefDynamic, setPrefDynamic } = await import('../../utils/prefs');
              const existing = getPrefDynamic('brain.excludedTags') as string || '';
              const tags = existing ? existing.split('\n') : [];
              if (!tags.includes(concept.concept)) {
                tags.push(concept.concept);
                setPrefDynamic('brain.excludedTags', tags.join('\n'));
              }
            }
          }
          result = { success: true };
          break;
        }
        case 'brain.getNetwork': {
          const { default: relationBuilder } = await import('../../core/brain/RelationBuilder');
          result = await relationBuilder.expandNetwork(
            payload?.seedConcepts || [],
            payload?.depth || 2,
            payload?.maxNodes || 30,
          );
          break;
        }
        case 'brain.exportKnowledge': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.exportKnowledge(payload?.ids, payload?.format || 'json');
          break;
        }
        case 'brain.getAllDomains': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.getAllDomains();
          break;
        }
        case 'brain.getTopConcepts': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.getTopConcepts(payload?.limit || 20);
          break;
        }
        case 'brain.generateDigest': {
          const { default: brainHandlers } = await import('../../core/skill/builtin/handlers/brain');
          result = await brainHandlers.brainGenerateDigest({
            type: payload?.type,
            domain: payload?.domain,
            since: payload?.since,
            page: payload?.page,
            pageSize: payload?.pageSize,
          });
          break;
        }
        case 'brain.getCollections': {
          const cols = await (Zotero as any).Collections.getByLibrary(
            (Zotero as any).Libraries.userLibraryID,
          );
          result = (cols || []).map((c: any) => ({
            id: c.id,
            name: c.name,
            itemCount: c.getChildItems?.()?.length ?? 0,
            parentId: c.parentID ?? null,
          }));
          break;
        }
        case 'brain.getProcessedItems': {
          const { default: storePI } = await import('../../core/brain/AcademicBrainStore');
          const itemIds = await storePI.getAllProcessedItemIds();
          // Resolve to {id, title} for display
          const items: Array<{ id: number; title: string }> = [];
          for (const id of itemIds) {
            try {
              const item = await Zotero.Items.getAsync(id);
              if (item) items.push({ id, title: item.getField('title') || `#${id}` });
            } catch { /* skip */ }
          }
          items.sort((a, b) => a.title.localeCompare(b.title));
          result = items;
          break;
        }
        case 'brain.getCollectionStats': {
          if (!payload?.collectionId) {
            error = 'collectionId is required';
            break;
          }
          const { default: storeCS } = await import('../../core/brain/AcademicBrainStore');
          result = await storeCS.getCollectionStats(payload.collectionId);
          break;
        }
        case 'brain.getBatchCollectionStats': {
          if (!Array.isArray(payload?.collections)) {
            error = 'collections array is required';
            break;
          }
          const { default: storeBatch } = await import('../../core/brain/AcademicBrainStore');
          const batchMap = await storeBatch.getBatchCollectionStats(payload.collections);
          result = Object.fromEntries(batchMap);
          break;
        }
        case 'brain.startExtraction': {
          // Check brain.enabled first — return clear error if disabled
          if (!getPref('brain.enabled')) {
            error = 'brain.notEnabled';
            break;
          }

          // Pre-check: prevent concurrent extraction or queue conflict
          const { default: brainTriggers } = await import('../../core/brain/BrainTriggers');
          if (brainTriggers.isExtracting) {
            error = 'brain.alreadyExtracting';
            break;
          }
          if (brainTriggers.isAutoProcessing) {
            error = 'brain.queueBusy';
            break;
          }

          // Pre-check: ensure AI provider is configured for agent capability
          const { default: modelRouter } = await import('../../core/ai/ModelRouter');
          if (!modelRouter.resolve('agent.agent')) {
            error = 'brain.noAgentModel';
            break;
          }

          // Resolve item IDs — support array of collectionIds to merge into one batch
          let itemIds: number[] = payload?.itemIds || [];
          const collectionIds: number[] = payload?.collectionIds || (payload?.collectionId ? [payload.collectionId] : []);
          if (collectionIds.length > 0) {
            const { default: storeSE } = await import('../../core/brain/AcademicBrainStore');
            for (const cid of collectionIds) {
              const colIds = await storeSE.getCollectionPaperIds(cid);
              itemIds = itemIds.length > 0 ? [...new Set([...itemIds, ...colIds])] : colIds;
            }
          } else if (itemIds.length === 0) {
            // No collectionIds and no itemIds — resolve all library paper IDs
            const { default: storeSE } = await import('../../core/brain/AcademicBrainStore');
            itemIds = await storeSE.getAllLibraryPaperIds();
          }
          if (itemIds.length === 0) {
            result = { jobStarted: false, totalItems: 0 };
            break;
          }

          const totalItems = itemIds.length;

          // Launch in background
          setTimeout(() => {
            brainTriggers.extractItems(itemIds, {
              skipProcessed: payload?.skipProcessed !== false,
              force: payload?.force === true,
              onProgress: (done: number, total: number) => {
                this.sendNotifyToIframe('brain.extractionProgress', { done, total });
              },
            }).then((res) => {
              this.sendNotifyToIframe('brain.extractionComplete', res);
            }).catch((err: any) => {
              this.sendNotifyToIframe('brain.extractionComplete', {
                processed: 0, failed: 0, newConcepts: 0,
                error: err?.message || 'unknown',
              });
            });
          }, 0);

          result = { jobStarted: true, totalItems };
          break;
        }
        case 'brain.cancelExtraction': {
          const { default: brainTriggers2 } = await import('../../core/brain/BrainTriggers');
          result = { success: brainTriggers2.cancelExtraction() };
          break;
        }
        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          const api2 = buildLeaderoAPI();
          const localeMap: Record<string, string> = {};
          for (const key of BRAIN_LOCALE_KEYS) {
            try { localeMap[key] = api2.locale.getString(key); }
            catch { localeMap[key] = key; }
          }
          result = localeMap;
          break;
        }
        default:
          error = `Unknown brain method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }

  private sendResponse(
    id: string | number,
    result: any,
    error: string | null,
    source: Window,
  ): void {
    if (this.destroyed) return;
    try {
      if (source.closed) return;
      // PostMessageBridge resolves with data.payload
      // Always wrap in payload so the caller can read the result
      source.postMessage(
        {
          type: 'leadero-res',
          id,
          payload: replaceUndefined(error
            ? { success: false, error }
            : { success: true, data: result }),
        },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  private handleNotify(_event: string, _payload: any): void {
    // Fire-and-forget notifications from Brain Dashboard
  }

  /**
   * Push a notification to the Brain iframe via postMessage.
   * React subscribes via bridge.on('brain.extractionProgress', handler).
   */
  private sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;
    try {
      const target = this.iframeWindow;
      if (!target || (target as any).closed) return;
      target.postMessage(
        { type: 'leadero-notify', event, payload: replaceUndefined(payload) },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.win = null;
    this.iframeWindow = null;
  }
}
