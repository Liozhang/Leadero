/**
 * CollectionIndexer - Builds embedding indexes for Zotero Collections
 *
 * Enables cross-paper Q&A by indexing abstracts + annotations
 * with semantic embeddings.
 */

import EmbeddingsManager from "../ai/EmbeddingsManager";
import EmbeddingStore from "../search/EmbeddingStore";
import { cosineSimilarity } from "../../utils/cosineSimilarity";

class CollectionIndexer {
  private static _instance: CollectionIndexer;
  private initialized = false;

  static getInstance(): CollectionIndexer {
    if (!CollectionIndexer._instance) {
      CollectionIndexer._instance = new CollectionIndexer();
    }
    return CollectionIndexer._instance;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
  }

  async buildIndex(
    collectionId: number,
    onProgress?: (current: number, total: number, fileName?: string) => void,
  ): Promise<{ processed: number; skipped: number; errors: number }> {
    const collection = await Zotero.Collections.getAsync(collectionId);
    if (!collection) {
      throw new Error(`Collection not found: ${collectionId}`);
    }

    // Early check: embedding model must be available.
    // API mode → verify feature config; local mode → verify download.
    const { getPrefDynamic } = await import("../../utils/prefs");
    const embMode = (getPrefDynamic("embedding.mode") as string) || "local";
    if (embMode === "local") {
      const modelName = EmbeddingsManager.getModelInfo().name;
      try {
        const { default: downloadMgr } = await import("../embedding/ModelDownloadManager");
        const downloaded = await downloadMgr.isModelDownloaded(modelName);
        if (!downloaded) {
          throw new Error("Local embedding model not downloaded. Please download it in Settings → AI Models, or switch to an API embedding model.");
        }
      } catch (e: any) {
        if ((e as Error).message?.includes("not downloaded")) throw e;
      }
    } else {
      // API mode: getModelInfo() throws a localized, actionable error if no
      // embedding model is assigned (the throw propagates to the caller's
      // progress window / error handler).
      EmbeddingsManager.getModelInfo();
    }

    const childItems = collection.getChildItems();
    let processed = 0;
    let skipped = 0;
    let errors = 0;
    const total = childItems.length;

    for (let i = 0; i < childItems.length; i++) {
      const item = childItems[i];

      try {
        if (!item.isRegularItem()) {
          skipped++;
          const title = item.getField("title") || "";
          onProgress?.(i + 1, total, title);
          continue;
        }

        // Check if abstract already indexed
        const existingEmbedding = await EmbeddingStore.getEmbedding(
          item.id,
          EmbeddingsManager.getModelInfo().name,
        );
        if (existingEmbedding) {
          skipped++;
          const title = item.getField("title") || "";
          onProgress?.(i + 1, total, title);
          continue;
        }

        const abstractText = item.getField("abstractNote");
        if (abstractText && abstractText.trim()) {
          try {
            const abstractEmbedding = await EmbeddingsManager.embedText(
              abstractText,
            );
            await EmbeddingStore.storeEmbedding(
              item.id,
              abstractEmbedding,
              EmbeddingsManager.getModelInfo().name,
              abstractText,
              "abstract",
            );
          } catch (_e) {
            errors++;
          }
        }

        // Index annotations from PDF attachments
        const attachmentIds = item.getAttachments();
        for (const attachmentId of attachmentIds) {
          try {
            const attachment = Zotero.Items.get(attachmentId);
            if (!attachment || !attachment.isAttachment()) continue;

            if (!attachment.isPDFAttachment()) continue;

            // Get annotations for this attachment
            const annotations = attachment.getAnnotations();

            for (const annotation of annotations) {
              try {
                if (!annotation) continue;

                const annotationText =
                  (annotation as any).annotationText ||
                  annotation.getField("text") ||
                  "";
                if (!annotationText.trim()) continue;

                const annId = annotation.id;
                // Use composite key for annotation embeddings
                const _embedId = `ann_${annId}`;
                const existing = await EmbeddingStore.getEmbedding(
                  annId,
                  EmbeddingsManager.getModelInfo().name,
                );
                if (existing) continue;

                const embedding =
                  await EmbeddingsManager.embedText(annotationText);
                await EmbeddingStore.storeEmbedding(
                  annId,
                  embedding,
                  EmbeddingsManager.getModelInfo().name,
                  annotationText,
                  "annotation",
                );
              } catch (_e) {
                errors++;
              }
            }
          } catch (_e) {
            errors++;
          }
        }

        processed++;
      } catch (_e) {
        errors++;
      }

      const title = item.getField("title") || "";
      onProgress?.(i + 1, total, title);
    }

    return { processed, skipped, errors };
  }

  async retrieve(
    query: string,
    collectionId: number,
    topK = 10,
  ): Promise<{
    passages: Array<{
      itemId: number;
      itemType: string;
      searchText: string;
      similarity: number;
    }>;
  }> {
    const collection = await Zotero.Collections.getAsync(collectionId);
    if (!collection) {
      throw new Error(`Collection not found: ${collectionId}`);
    }

    const childItems = collection.getChildItems();
    const queryEmbedding = await EmbeddingsManager.embedQuery(query);

    const allEmbeddings: Array<{
      itemId: number;
      embedding: Float32Array;
      searchText: string;
      itemType: string;
    }> = [];

    for (const item of childItems) {
      if (!item.isRegularItem()) continue;

      try {
        const abstractEmb = await EmbeddingStore.getEmbedding(
          item.id,
          EmbeddingsManager.getModelInfo().name,
        );
        if (abstractEmb) {
          allEmbeddings.push({
            itemId: item.id,
            embedding: abstractEmb as Float32Array,
            searchText: item.getField("abstractNote") || "",
            itemType: "abstract",
          });
        }

        const attachmentIds = item.getAttachments();
        for (const attachmentId of attachmentIds) {
          const attachment = Zotero.Items.get(attachmentId);
          if (!attachment || !attachment.isPDFAttachment()) continue;

          const annotations = attachment.getAnnotations();

          for (const annotation of annotations) {
            const annId = annotation.id;
            const embedding = await EmbeddingStore.getEmbedding(
              annId,
              EmbeddingsManager.getModelInfo().name,
            );
            if (embedding) {
              const text =
                (annotation as any)?.annotationText ||
                annotation?.getField("text") ||
                "";
              allEmbeddings.push({
                itemId: item.id,
                embedding: embedding as Float32Array,
                searchText: text,
                itemType: "annotation",
              });
            }
          }
        }
      } catch (e) {
        Zotero.debug("[Leadero] Collection retrieve error: " + e);
      }
    }

    const scored = allEmbeddings
      .map((entry) => ({
        itemId: entry.itemId,
        itemType: entry.itemType,
        searchText: entry.searchText,
        similarity: cosineSimilarity(queryEmbedding, entry.embedding),
      }))
      .sort((a, b) => b.similarity - a.similarity);

    return { passages: scored.slice(0, topK) };
  }


  destroy(): void {
    this.initialized = false;
  }
}

export default CollectionIndexer.getInstance();
