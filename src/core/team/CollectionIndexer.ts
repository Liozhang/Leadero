/**
 * CollectionIndexer - Builds embedding indexes for Zotero Collections
 *
 * Enables cross-paper Q&A by indexing abstracts + annotations
 * with semantic embeddings.
 */

import EmbeddingsManager from "../ai/EmbeddingsManager";
import EmbeddingStore from "../search/EmbeddingStore";
import { log, logError } from "../../utils/logger";

const EMBEDDING_MODEL = "text-embedding-3-small";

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
    log("CollectionIndexer initialized");
  }

  async buildIndex(
    collectionId: number,
    onProgress?: (current: number, total: number) => void,
  ): Promise<{ processed: number; skipped: number; errors: number }> {
    const collection = await Zotero.Collections.getAsync(collectionId);
    if (!collection) {
      throw new Error(`Collection not found: ${collectionId}`);
    }

    const childItems = collection.getChildItems();
    let processed = 0;
    let skipped = 0;
    let errors = 0;
    const total = childItems.length;

    for (let i = 0; i < childItems.length; i++) {
      const item = childItems[i];

      try {
        // Skip notes and attachments
        if (!item.isRegularItem()) {
          skipped++;
          onProgress?.(i + 1, total);
          continue;
        }

        // Check if abstract already indexed
        const existingEmbedding = await EmbeddingStore.getEmbedding(
          item.id,
          EMBEDDING_MODEL,
        );
        if (existingEmbedding) {
          skipped++;
          onProgress?.(i + 1, total);
          continue;
        }

        // Index abstract
        const abstractText = item.getField("abstractNote");
        if (abstractText && abstractText.trim()) {
          try {
            const abstractEmbedding = await EmbeddingsManager.embedText(
              abstractText,
            );
            await EmbeddingStore.storeEmbedding(
              item.id,
              abstractEmbedding,
              EMBEDDING_MODEL,
              abstractText,
              "abstract",
            );
          } catch (e) {
            logError("Failed to embed abstract for item", item.id, e);
            errors++;
          }
        }

        // Index annotations from PDF attachments
        const attachmentIds = item.getAttachments();
        for (const attachmentId of attachmentIds) {
          try {
            const attachment = Zotero.Items.get(attachmentId);
            if (!attachment || !attachment.isAttachment()) continue;

            // Only process PDF attachments
            const contentType = (attachment as any).attachmentContentType;
            if (contentType !== "application/pdf") continue;

            // Get annotations for this attachment
            const s = new Zotero.Search();
            s.addCondition("itemType", "is", "annotation");
            s.addCondition("parentItemID", "is", String(attachmentId));
            const annotationIds = await s.search();

            for (const annId of annotationIds) {
              try {
                const annotation = Zotero.Items.get(annId);
                if (!annotation) continue;

                const annotationText =
                  (annotation as any).annotationText ||
                  annotation.getField("text") ||
                  "";
                if (!annotationText.trim()) continue;

                // Use composite key for annotation embeddings
                const embedId = `ann_${annId}`;
                const existing = await EmbeddingStore.getEmbedding(
                  annId,
                  EMBEDDING_MODEL,
                );
                if (existing) continue;

                const embedding =
                  await EmbeddingsManager.embedText(annotationText);
                await EmbeddingStore.storeEmbedding(
                  annId,
                  embedding,
                  EMBEDDING_MODEL,
                  annotationText,
                  "annotation",
                );
              } catch (e) {
                logError("Failed to embed annotation", annId, e);
                errors++;
              }
            }
          } catch (e) {
            logError("Failed to process attachment", attachmentId, e);
            errors++;
          }
        }

        processed++;
      } catch (e) {
        logError("Failed to process item", item.id, e);
        errors++;
      }

      onProgress?.(i + 1, total);
    }

    log(
      `CollectionIndexer complete: processed=${processed}, skipped=${skipped}, errors=${errors}`,
    );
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
    const queryEmbedding = await EmbeddingsManager.embedText(query);

    // Collect all embeddings
    const allEmbeddings: Array<{
      itemId: number;
      embedding: number[];
      searchText: string;
      itemType: string;
    }> = [];

    for (const item of childItems) {
      if (!item.isRegularItem()) continue;

      try {
        // Get abstract embedding
        const abstractEmb = await EmbeddingStore.getEmbedding(
          item.id,
          EMBEDDING_MODEL,
        );
        if (abstractEmb) {
          allEmbeddings.push({
            itemId: item.id,
            embedding: abstractEmb,
            searchText: item.getField("abstractNote") || "",
            itemType: "abstract",
          });
        }

        // Get annotation embeddings
        const attachmentIds = item.getAttachments();
        for (const attachmentId of attachmentIds) {
          const attachment = Zotero.Items.get(attachmentId);
          if (!attachment || !attachment.isAttachment()) continue;
          if ((attachment as any).attachmentContentType !== "application/pdf") continue;

          const s = new Zotero.Search();
          s.addCondition("itemType", "is", "annotation");
          s.addCondition("parentItemID", "is", String(attachmentId));
          const annotationIds = await s.search();

          for (const annId of annotationIds) {
            const embedding = await EmbeddingStore.getEmbedding(
              annId,
              EMBEDDING_MODEL,
            );
            if (embedding) {
              const annotation = Zotero.Items.get(annId);
              const text =
                (annotation as any)?.annotationText ||
                annotation?.getField("text") ||
                "";
              allEmbeddings.push({
                itemId: item.id,
                embedding,
                searchText: text,
                itemType: "annotation",
              });
            }
          }
        }
      } catch (e) {
        logError("Failed to retrieve embeddings for item", item.id, e);
      }
    }

    // Compute similarities and rank
    const scored = allEmbeddings
      .map((entry) => ({
        itemId: entry.itemId,
        itemType: entry.itemType,
        searchText: entry.searchText,
        similarity: this.cosineSimilarity(queryEmbedding, entry.embedding),
      }))
      .sort((a, b) => b.similarity - a.similarity);

    return { passages: scored.slice(0, topK) };
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
  }

  destroy(): void {
    this.initialized = false;
    log("CollectionIndexer destroyed");
  }
}

export default CollectionIndexer.getInstance();
