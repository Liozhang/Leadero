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
import { BaseWindowBridge, restoreUndefined } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

export class BrainWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'brainBridge');
  }

  protected async handleRequest(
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
        case 'brain.setHidden': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          await store.setHidden(payload?.id, !!payload?.hidden);
          result = { success: true };
          break;
        }
        case 'brain.getNetwork': {
          const { default: relationBuilder } = await import('../../core/brain/RelationBuilder');
          result = await relationBuilder.expandNetwork(
            payload?.seedConcepts || [],
            payload?.depth ?? 2,
            payload?.maxNodes ?? 30,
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
          const { default: brainHandlers } = await import('../../core/tool/builtin/handlers/brain');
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
          result = resolveAllLocaleKeys();
          break;
        }
        case 'lens.createInquiry': {
          if (!payload?.question || typeof payload.question !== 'string') {
            error = 'question (string) is required';
            break;
          }
          const { default: lensStore } = await import(
            '../../core/brain/domainLens/DomainLensStore'
          );
          const id = await lensStore.createInquiry({
            question: payload.question,
            scopeType: payload?.scopeType,
            scope: payload?.scope ?? {},
          });
          result = { id };
          break;
        }
        case 'lens.listInquiries': {
          const { default: lensStore } = await import(
            '../../core/brain/domainLens/DomainLensStore'
          );
          result = { items: await lensStore.listInquiries() };
          break;
        }
        case 'lens.getInquiry': {
          if (payload?.id == null) {
            error = 'id is required';
            break;
          }
          const { default: lensStore } = await import(
            '../../core/brain/domainLens/DomainLensStore'
          );
          result = await lensStore.getInquiry(payload.id);
          break;
        }
        case 'lens.deleteInquiry': {
          if (payload?.id == null) {
            error = 'id is required';
            break;
          }
          const { default: lensStore } = await import(
            '../../core/brain/domainLens/DomainLensStore'
          );
          await lensStore.deleteInquiry(payload.id);
          result = { ok: true };
          break;
        }
        case 'lens.updateInquiryStatus': {
          if (payload?.id == null || !payload?.status) {
            error = 'id and status are required';
            break;
          }
          const { default: lensStore } = await import(
            '../../core/brain/domainLens/DomainLensStore'
          );
          await lensStore.updateInquiryStatus(payload.id, payload.status);
          result = { ok: true };
          break;
        }
        case 'lens.addExternalSource': {
          const { default: lensStore } = await import(
            '../../core/brain/domainLens/DomainLensStore'
          );
          const id = await lensStore.addExternalSource({
            sourceKind: payload?.sourceKind,
            ref: payload?.ref,
            title: payload?.title,
            rawText: payload?.rawText ?? '',
          });
          result = { id };
          break;
        }
        case 'lens.ingestExternalSource': {
          const { default: adapter } = await import(
            '../../core/brain/domainLens/LensExternalSourceAdapter'
          );
          result = await adapter.ingest(payload?.id);
          break;
        }
        case 'lens.getAggregateCounts': {
          const { default: aggregator } = await import(
            '../../core/brain/domainLens/LensAggregator'
          );
          result = await aggregator.getAggregateCounts(payload?.inquiryId);
          break;
        }
        case 'lens.getContradictions': {
          const { default: aggregator } = await import(
            '../../core/brain/domainLens/LensAggregator'
          );
          result = { items: await aggregator.getContradictions(payload?.inquiryId) };
          break;
        }
        case 'lens.getConsensus': {
          const { default: aggregator } = await import(
            '../../core/brain/domainLens/LensAggregator'
          );
          result = { items: await aggregator.getConsensus(payload?.inquiryId) };
          break;
        }
        case 'lens.getOpenIssues': {
          const { default: aggregator } = await import(
            '../../core/brain/domainLens/LensAggregator'
          );
          result = { items: await aggregator.getOpenIssues(payload?.inquiryId) };
          break;
        }
        case 'lens.getCrossDomain': {
          const { default: aggregator } = await import(
            '../../core/brain/domainLens/LensAggregator'
          );
          result = { items: await aggregator.getCrossDomain(payload?.inquiryId) };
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
}
