/**
 * HubSemanticHandler — semantic.* RPC handlers extracted from HubWindowBridge.
 */

import type { HubWindowBridge } from "./HubWindowBridge";
import { runFullLibraryBuild } from "../../core/search/runFullLibraryBuild";
import { toErrorMessage } from "../../utils/error";

export async function handleSemanticRequest(
  bridge: HubWindowBridge,
  method: string,
  payload: any,
  id: string | number,
  source: Window,
): Promise<void> {
  let result: any = null;
  let error: string | null = null;

  try {
    switch (method) {
      case "semantic.search": {
        if (!payload?.query) {
          error = "semantic.search: missing query";
          break;
        }
        const { default: SemanticSearch } =
          await import("../../core/search/SemanticSearch");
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
          result = await SemanticSearch.searchByQuery(payload.query, {
            threshold,
            limit,
          });
        }
        break;
      }

      case "semantic.findSimilar": {
        let itemID = payload?.itemID;
        if (!itemID) {
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (!zoteroPane) {
            error = "No active Zotero pane";
            break;
          }
          const selected = zoteroPane.getSelectedItems?.() ?? [];
          if (selected.length === 0) {
            error = "No item selected";
            break;
          }
          itemID = selected[0].id;
        }
        const { default: SS } =
          await import("../../core/search/SemanticSearch");
        result = await SS.findSimilarItems(itemID, {
          threshold: payload.threshold ?? 0.8,
          limit: payload.limit ?? 10,
        });
        break;
      }

      case "semantic.scanDuplicates": {
        const { default: SS2 } =
          await import("../../core/search/SemanticSearch");
        result = { started: true };
        bridge.respond(id, result, null, source);

        (async () => {
          try {
            const duplicates = await SS2.scanLibraryForDuplicates(
              payload?.threshold ?? 0.9,
              (current: number, total: number) => {
                bridge.sendNotifyToIframe("semantic.scanProgress", {
                  current,
                  total,
                });
              },
            );
            const mapped = duplicates.map(
              (d: {
                itemID: number;
                duplicateIDs: number[];
                confidence: number;
                reason: string;
              }) => ({
                itemID: d.itemID,
                duplicateIDs: d.duplicateIDs,
                confidence: d.confidence,
                title: d.reason,
              }),
            );
            bridge.sendNotifyToIframe("semantic.scanComplete", {
              results: mapped,
            });
          } catch (e: any) {
            bridge.sendNotifyToIframe("semantic.scanError", {
              error: toErrorMessage(e),
            });
          }
        })();

        return;
      }

      case "semantic.buildIndex": {
        const PdfChunkIndexer =
          await import("../../core/search/PdfChunkIndexer");
        result = { started: true };
        bridge.respond(id, result, null, source);

        const myGen = ++bridge.buildGeneration;
        bridge.cancelGeneration = myGen - 1;

        void runFullLibraryBuild(
          PdfChunkIndexer.default,
          (event, payload) => bridge.sendNotifyToIframe(event, payload),
          () => bridge.cancelGeneration >= myGen || bridge.isDestroyed(),
        );

        return;
      }

      case "semantic.cancelBuild": {
        bridge.cancelGeneration = bridge.buildGeneration;
        result = { cancelled: true };
        break;
      }

      case "semantic.rebuildIndex": {
        const { default: EM } =
          await import("../../core/ai/EmbeddingsManager");
        const PdfChunkStore = await import("../../core/search/PdfChunkStore");
        const PdfChunkIndexer2 =
          await import("../../core/search/PdfChunkIndexer");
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
          Zotero.debug("[Leadero] " + e);
          /* cleanup failed — non-fatal */
        }

        result = { started: true };
        bridge.respond(id, result, null, source);

        const myGen = ++bridge.buildGeneration;
        bridge.cancelGeneration = myGen - 1;

        void runFullLibraryBuild(
          PdfChunkIndexer2.default,
          (event, payload) => bridge.sendNotifyToIframe(event, payload),
          () => bridge.cancelGeneration >= myGen || bridge.isDestroyed(),
        );

        return;
      }

      case "semantic.getModelInfo": {
        const { default: EM2 } =
          await import("../../core/ai/EmbeddingsManager");
        const PdfChunkStore2 =
          await import("../../core/search/PdfChunkStore");
        // Status read for panel display: if API mode has no embedding model
        // assigned, getModelInfo() throws a localized error. Degrade to an
        // empty shape (panel renders its "configure embedding" state) with a
        // debug note; the actionable error surfaces when the user runs a
        // search/build action.
        let info: { name: string; dimension: number } = { name: '', dimension: 0 };
        try {
          info = EM2.getModelInfo();
        } catch (e) {
          Zotero.debug(`[Leadero] semantic.getModelInfo: ${e}`);
        }
        const hasStale = await PdfChunkStore2.default.hasStaleChunks(
          info.name,
        );
        result = { ...info, hasStaleChunks: hasStale };
        break;
      }

      case "semantic.getIndexStatus": {
        const { default: EM3 } =
          await import("../../core/ai/EmbeddingsManager");
        const PdfChunkStore3 =
          await import("../../core/search/PdfChunkStore");
        const EmbeddingStore3 =
          await import("../../core/search/EmbeddingStore");
        // Same catch-and-degrade as getModelInfo: unconfigured API embedding
        // yields zero counts (nothing indexed) instead of rejecting the RPC.
        let modelName = '';
        try {
          modelName = EM3.getModelInfo().name;
        } catch (e) {
          Zotero.debug(`[Leadero] semantic.getIndexStatus: ${e}`);
        }
        const [metadataCount, chunkCount] = await Promise.all([
          EmbeddingStore3.default.getEmbeddingCount(modelName),
          PdfChunkStore3.default.countChunks(modelName),
        ]);
        result = { metadataCount, chunkCount };
        break;
      }

      case "semantic.openItem": {
        if (!payload?.itemID) {
          error = "semantic.openItem: missing itemID";
          break;
        }
        const item = Zotero.Items.get(payload.itemID);
        if (!item) {
          error = "Item not found";
          break;
        }
        const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
        if (zoteroPane) {
          zoteroPane.selectItems([payload.itemID]);
        }
        result = { opened: true };
        break;
      }
    }
  } catch (e: any) {
    error = toErrorMessage(e);
  }

  bridge.respond(id, result, error, source);
}
