/**
 * SemanticWindowBridge — Communication bridge for Semantic Search iframe.
 *
 * Follows TrackingWindowBridge pattern. Handles semantic search API + locale routing.
 * Protocol:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }   (payload wraps { success, data/error })
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/semantic/SemanticWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { restoreUndefined, replaceUndefined } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';
import type { FluentMessageId } from '../../../typings/i10n';

/** All locale keys used by Semantic Search React UI */
const SEMANTIC_LOCALE_KEYS: string[] = [
  // Tabs
  'semantic-tab-search', 'semantic-tab-similar', 'semantic-tab-duplicates',
  // Search
  'semantic-placeholder', 'semantic-btn-search', 'semantic-btn-clear',
  'semantic-searching', 'semantic-search-failed',
  'semantic-threshold-label', 'semantic-limit-label',
  'semantic-scope-fulltext', 'semantic-scope-metadata',
  'semantic-build-index', 'semantic-build-cancel', 'semantic-build-confirm',
  'semantic-build-confirm-label', 'semantic-build-cancel-confirm',
  'semantic-rebuild-confirm-label',
  'semantic-building', 'semantic-build-done', 'semantic-build-failed',
  'semantic-rebuild', 'semantic-model-changed-warning',
  // Results
  'semantic-results-header-search', 'semantic-results-header-similar',
  'semantic-results-header-duplicates', 'semantic-results-count',
  'semantic-results-label', 'semantic-empty-hint', 'semantic-no-results',
  // Onboarding
  'semantic-onboarding-title', 'semantic-onboarding-desc',
  // Similar
  'semantic-no-active-pane', 'semantic-no-item-selected',
  // Duplicates
  'semantic-scan-btn', 'semantic-scan-desc', 'semantic-scanning',
  'semantic-scan-failed', 'semantic-duplicate-groups',
  'semantic-no-duplicates', 'semantic-duplicate-item',
  'semantic-merge-confirm-title', 'semantic-merge-confirm-message',
  // Section filter (fulltext search)
  'semantic-section-any', 'semantic-section-intro', 'semantic-section-method',
  'semantic-section-results', 'semantic-section-discussion', 'semantic-section-conclusion',
  // Shared UI components
  'error-boundary-message', 'error-boundary-retry',
];

export class SemanticWindowBridge {
  private iframeWindow: Window | null = null;
  private destroyed = false;
  // Generation counter for build lifecycle. Each build/rebuild captures its
  // generation at start and compares against this value in its shouldCancel
  // callback. A single boolean was racy: cancelling build #1 then starting
  // build #2 would leave the boolean = true and silently no-op build #2.
  private buildGeneration = 0;
  private cancelGeneration = -1;
  // Throttle progress events to avoid postMessage flooding on large libraries
  private progressThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingProgressEvent: any = null;

  initialize(win: Window): void {
    (win as any).__semanticBridge = this;
  }

  setIframeWindow(iframeWindow: Window): void {
    this.iframeWindow = iframeWindow;
  }

  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        this.handleRequest(data.method, payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
      }, 0);
    } else if (type === 'leadero-notify') {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        try { this.handleNotify(data.event, payload); }
        catch (e) { Zotero.debug('[Leadero] Semantic bridge handleNotify error: ' + e); }
      }, 0);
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
        // === Semantic Search ===
        case 'semantic.search': {
          if (!payload?.query) { error = 'semantic.search: missing query'; break; }
          const { default: SemanticSearch } = await import('../../core/search/SemanticSearch');
          const threshold = payload.threshold ?? 0.75;
          const limit = payload.limit ?? 10;
          const useFullText = payload.fulltext ?? false;

          if (useFullText) {
            result = await SemanticSearch.searchFullText(payload.query, {
              threshold,
              limit,
              sectionCategory: payload.sectionCategory,
            });
          } else {
            result = await SemanticSearch.searchByQuery(payload.query, { threshold, limit });
          }
          break;
        }

        case 'semantic.findSimilar': {
          // Auto-detect selected item from Zotero pane if itemID not provided
          let itemID = payload?.itemID;
          if (!itemID) {
            // In a standalone XUL window getActiveZoteroPane() can legitimately
            // return null (no main pane attached). Surface a translated message
            // rather than the raw i10n key so the user sees a real sentence.
            const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
            if (!zoteroPane) {
              error = getString('semantic-no-active-pane' as FluentMessageId);
              break;
            }
            const selected = zoteroPane.getSelectedItems?.() ?? [];
            if (selected.length === 0) {
              error = getString('semantic-no-item-selected' as FluentMessageId);
              break;
            }
            itemID = selected[0].id;
          }
          const { default: SS } = await import('../../core/search/SemanticSearch');
          result = await SS.findSimilarItems(itemID, {
            threshold: payload.threshold ?? 0.80,
            limit: payload.limit ?? 10,
          });
          break;
        }

        case 'semantic.scanDuplicates': {
          const { default: SS2 } = await import('../../core/search/SemanticSearch');
          // Respond immediately, fire-and-forget with progress notifications
          result = { started: true };
          this.sendResponse(id, result, null, source);

          (async () => {
            try {
              const duplicates = await SS2.scanLibraryForDuplicates(
                payload?.threshold ?? 0.90,
                (current: number, total: number) => {
                  this.sendNotifyToIframe('semantic.scanProgress', { current, total });
                },
              );
              // Map DuplicateResult.reason → DuplicateGroup.title so the React
              // DuplicatesTab can render the group heading. SemanticSearch fills
              // `reason` with the item's display name (see scanLibraryForDuplicates),
              // which is exactly what the UI wants in `title`.
              const mapped = duplicates.map((d: { itemID: number; duplicateIDs: number[]; confidence: number; reason: string }) => ({
                itemID: d.itemID,
                duplicateIDs: d.duplicateIDs,
                confidence: d.confidence,
                title: d.reason,
              }));
              this.sendNotifyToIframe('semantic.scanComplete', { results: mapped });
            } catch (e: any) {
              this.sendNotifyToIframe('semantic.scanError', {
                error: e.message ?? String(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        // === Full-Text Index ===
        case 'semantic.buildIndex': {
          const PdfChunkIndexer = await import('../../core/search/PdfChunkIndexer');
          // Respond immediately — progress via notify
          result = { started: true };
          this.sendResponse(id, result, null, source);

          // Starting a new build supersedes any prior in-flight build: bumping
          // buildGeneration makes the older build's shouldCancel closure evaluate
          // true (its captured gen is now less than cancelGeneration).
          const myGen = ++this.buildGeneration;
          this.cancelGeneration = myGen - 1;

          (async () => {
            try {
              const buildResult = await PdfChunkIndexer.default.buildFullLibraryIndex(
                (p: { current: number; total: number }) => {
                  this.sendNotifyToIframe('semantic.buildProgress', {
                    current: p.current,
                    total: p.total,
                  });
                },
                () => this.cancelGeneration >= myGen || this.destroyed,
              );

              const failedDetails = (buildResult.skippedDetails ?? []).filter(
                (d: { reason: string }) => d.reason.startsWith('error:'),
              );
              const failedList =
                failedDetails.length > 0
                  ? failedDetails
                      .slice(0, 5)
                      .map((d: { itemId: number; reason: string }) =>
                        `  • Item ${d.itemId}: ${d.reason.slice(0, 80)}`,
                      )
                      .join('\n') +
                    (failedDetails.length > 5
                      ? `\n  • … and ${failedDetails.length - 5} more`
                      : '')
                  : '';

              this.sendNotifyToIframe('semantic.buildComplete', {
                processed: buildResult.processed,
                skipped: buildResult.skipped,
                errors: buildResult.errors,
                failedList,
              });
            } catch (e: any) {
              this.sendNotifyToIframe('semantic.buildError', {
                error: e.message ?? String(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        case 'semantic.cancelBuild': {
          // Cancel any active build by bumping the cancel marker past the
          // current generation. Builds started after this point get a fresh,
          // higher generation and are unaffected.
          this.cancelGeneration = this.buildGeneration;
          result = { cancelled: true };
          break;
        }

        case 'semantic.rebuildIndex': {
          const { default: EM } = await import('../../core/ai/EmbeddingsManager');
          const PdfChunkStore = await import('../../core/search/PdfChunkStore');
          const PdfChunkIndexer2 = await import('../../core/search/PdfChunkIndexer');
          const model = EM.getModelInfo().name;

          try {
            const rows = await Zotero.DB.queryAsync(
              `SELECT DISTINCT model FROM leadero_pdf_chunks WHERE model != ?`,
              [model],
            );
            for (const r of rows || []) {
              await PdfChunkStore.default.deleteChunksByModel(r.model);
            }
          } catch (e) {
            Zotero.debug(`[Leadero] rebuildIndex cleanup failed: ${e}`);
          }

          // Respond immediately, progress via notify
          result = { started: true };
          this.sendResponse(id, result, null, source);

          // Same supersede semantics as buildIndex.
          const myGen = ++this.buildGeneration;
          this.cancelGeneration = myGen - 1;

          (async () => {
            try {
              const buildResult = await PdfChunkIndexer2.default.buildFullLibraryIndex(
                (p: { current: number; total: number }) => {
                  this.sendNotifyToIframe('semantic.buildProgress', {
                    current: p.current,
                    total: p.total,
                  });
                },
                () => this.cancelGeneration >= myGen || this.destroyed,
              );

              const failedDetails = (buildResult.skippedDetails ?? []).filter(
                (d: { reason: string }) => d.reason.startsWith('error:'),
              );
              const failedList =
                failedDetails.length > 0
                  ? failedDetails
                      .slice(0, 5)
                      .map((d: { itemId: number; reason: string }) =>
                        `  • Item ${d.itemId}: ${d.reason.slice(0, 80)}`,
                      )
                      .join('\n') +
                    (failedDetails.length > 5
                      ? `\n  • … and ${failedDetails.length - 5} more`
                      : '')
                  : '';

              this.sendNotifyToIframe('semantic.buildComplete', {
                processed: buildResult.processed,
                skipped: buildResult.skipped,
                errors: buildResult.errors,
                failedList,
              });
            } catch (e: any) {
              this.sendNotifyToIframe('semantic.buildError', {
                error: e.message ?? String(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        // === Model Info ===
        case 'semantic.getModelInfo': {
          const { default: EM2 } = await import('../../core/ai/EmbeddingsManager');
          const PdfChunkStore2 = await import('../../core/search/PdfChunkStore');
          const info = EM2.getModelInfo();
          const hasStale = await PdfChunkStore2.default.hasStaleChunks(info.name);
          result = { ...info, hasStaleChunks: hasStale };
          break;
        }

        // === Index Status ===
        // Returns { metadataCount, chunkCount } so the Dashboard can show an
        // onboarding card when no index exists yet. Without this the UI cannot
        // tell "no index" apart from "no results" and silently shows an empty
        // state with no guidance.
        case 'semantic.getIndexStatus': {
          const { default: EM3 } = await import('../../core/ai/EmbeddingsManager');
          const PdfChunkStore3 = await import('../../core/search/PdfChunkStore');
          const EmbeddingStore3 = await import('../../core/search/EmbeddingStore');
          const modelName = EM3.getModelInfo().name;
          const [metadataCount, chunkCount] = await Promise.all([
            EmbeddingStore3.default.getEmbeddingCount(modelName),
            PdfChunkStore3.default.countChunks(modelName),
          ]);
          result = { metadataCount, chunkCount };
          break;
        }

        // === Open Item in Zotero ===
        case 'semantic.openItem': {
          if (!payload?.itemID) { error = 'semantic.openItem: missing itemID'; break; }
          const item = Zotero.Items.get(payload.itemID);
          if (!item) { error = 'Item not found'; break; }
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (zoteroPane) {
            zoteroPane.selectItems([payload.itemID]);
          }
          result = { opened: true };
          break;
        }

        // === i18n ===
        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          const api2 = buildLeaderoAPI();
          const localeMap: Record<string, string> = {};
          for (const key of SEMANTIC_LOCALE_KEYS) {
            try { localeMap[key] = api2.locale.getString(key); }
            catch { localeMap[key] = key; }
          }
          result = localeMap;
          break;
        }

        default:
          error = `Unknown semantic method: ${method}`;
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
    // Fire-and-forget notifications from Semantic Search Dashboard
  }

  /**
   * Push a notification to the Semantic iframe via postMessage.
   */
  sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;

    // Throttle high-frequency build/scan progress to prevent postMessage flooding
    if (event === 'semantic.buildProgress' || event === 'semantic.scanProgress') {
      this.pendingProgressEvent = payload;
      if (!this.progressThrottleTimer) {
        this.progressThrottleTimer = setTimeout(() => {
          this.progressThrottleTimer = null;
          const ev = this.pendingProgressEvent;
          this.pendingProgressEvent = null;
          if (ev && !this.destroyed) this.dispatchNotify(event, ev);
        }, 200);
      }
      return;
    }

    this.dispatchNotify(event, payload);
  }

  private dispatchNotify(event: string, payload: any): void {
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
    if (this.progressThrottleTimer) {
      clearTimeout(this.progressThrottleTimer);
      this.progressThrottleTimer = null;
    }
    // Mark cancellation so any in-flight build sees shouldCancel=true via
    // the `this.destroyed` short-circuit in its closure as well.
    this.cancelGeneration = this.buildGeneration;
    this.iframeWindow = null;
  }
}
