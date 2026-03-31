import EmbeddingsManager from "../ai/EmbeddingsManager";
import { log, logError } from "../../utils/logger";

interface AnnotationInput {
  id: number;
  text: string;
  itemId: number;
  pageLabel?: string;
}

interface ClusterResult {
  clusters: Array<{
    id: number;
    label: string;
    annotations: Array<{
      id: number;
      text: string;
      itemId: number;
      pageLabel?: string;
      similarity: number;
    }>;
    avgSimilarity: number;
    size: number;
  }>;
}

class AnnotationClusterer {
  private static _instance: AnnotationClusterer;

  static getInstance(): AnnotationClusterer {
    if (!AnnotationClusterer._instance) {
      AnnotationClusterer._instance = new AnnotationClusterer();
    }
    return AnnotationClusterer._instance;
  }

  async clusterByTopic(
    annotations: AnnotationInput[],
    threshold = 0.7,
    maxClusters = 20
  ): Promise<ClusterResult> {
    // Filter out empty-text annotations
    const valid = annotations.filter(
      (a) => a.text && a.text.trim().length > 0
    );

    if (valid.length === 0) {
      return { clusters: [] };
    }

    // Generate embeddings
    const embeddings: Map<number, number[]> = new Map();
    for (const ann of valid) {
      try {
        const embedding = await EmbeddingsManager.embedText(ann.text);
        embeddings.set(ann.id, embedding);
      } catch (e) {
        logError("Failed to embed annotation", ann.id, e);
      }
    }

    const embeddableIds = valid.filter((a) => embeddings.has(a.id));
    if (embeddableIds.length === 0) {
      return { clusters: [] };
    }

    // Precompute pairwise similarity matrix
    const n = embeddableIds.length;
    const similarityMatrix: number[][] = Array.from({ length: n }, () =>
      new Array(n).fill(0)
    );

    for (let i = 0; i < n; i++) {
      const a = embeddings.get(embeddableIds[i].id)!;
      similarityMatrix[i][i] = 1;
      for (let j = i + 1; j < n; j++) {
        const b = embeddings.get(embeddableIds[j].id)!;
        const sim = this.cosineSimilarity(a, b);
        similarityMatrix[i][j] = sim;
        similarityMatrix[j][i] = sim;
      }
    }

    // Agglomerative clustering
    // Each cluster is a set of indices into embeddableIds
    let clusters: Set<number>[] = embeddableIds.map((_, i) => new Set([i]));

    while (clusters.length > 1 && clusters.length > maxClusters) {
      // Find the pair of clusters with highest average similarity
      let bestI = -1;
      let bestJ = -1;
      let bestSim = -Infinity;

      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          let totalSim = 0;
          let count = 0;
          for (const ai of clusters[i]) {
            for (const aj of clusters[j]) {
              totalSim += similarityMatrix[ai][aj];
              count++;
            }
          }
          const avgSim = count > 0 ? totalSim / count : 0;
          if (avgSim > bestSim) {
            bestSim = avgSim;
            bestI = i;
            bestJ = j;
          }
        }
      }

      // Stop if best similarity is below threshold
      if (bestSim < threshold) break;

      // Merge clusters bestI and bestJ
      const merged = new Set([...clusters[bestI], ...clusters[bestJ]]);
      clusters.splice(bestJ, 1);
      clusters.splice(bestI, 1);
      clusters.push(merged);
    }

    // Build results
    const result: ClusterResult = { clusters: [] };

    for (let ci = 0; ci < clusters.length; ci++) {
      const memberIndices = Array.from(clusters[ci]);
      const members = memberIndices.map((idx) => embeddableIds[idx]);

      // Compute average pairwise similarity within cluster
      let totalSim = 0;
      let simCount = 0;
      for (let i = 0; i < memberIndices.length; i++) {
        for (let j = i + 1; j < memberIndices.length; j++) {
          totalSim += similarityMatrix[memberIndices[i]][memberIndices[j]];
          simCount++;
        }
      }
      const avgSimilarity = simCount > 0 ? totalSim / simCount : 1;

      // Find 3 most representative annotations (highest avg similarity to others)
      const representativeScores = memberIndices.map((idx) => {
        if (memberIndices.length === 1) return 1;
        let s = 0;
        for (const other of memberIndices) {
          if (other !== idx) s += similarityMatrix[idx][other];
        }
        return s / (memberIndices.length - 1);
      });

      const sortedByRep = memberIndices
        .map((idx, i) => ({ idx, score: representativeScores[i] }))
        .sort((a, b) => b.score - a.score);

      const top3 = sortedByRep.slice(0, 3).map((r) => embeddableIds[r.idx]);
      const label = this.extractLabel(top3.map((a) => a.text));

      const annotations = members.map((m, mi) => ({
        id: m.id,
        text: m.text,
        itemId: m.itemId,
        pageLabel: m.pageLabel,
        similarity: representativeScores[mi],
      }));

      result.clusters.push({
        id: ci,
        label,
        annotations,
        avgSimilarity,
        size: members.length,
      });
    }

    // Sort clusters by size descending
    result.clusters.sort((a, b) => b.size - a.size);
    // Reassign ids after sort
    result.clusters.forEach((c, i) => (c.id = i));

    return result;
  }

  private extractLabel(texts: string[]): string {
    // Extract common keywords from the most representative annotations
    const stopWords = new Set([
      "the",
      "a",
      "an",
      "is",
      "are",
      "was",
      "were",
      "be",
      "been",
      "being",
      "have",
      "has",
      "had",
      "do",
      "does",
      "did",
      "will",
      "would",
      "could",
      "should",
      "may",
      "might",
      "shall",
      "can",
      "to",
      "of",
      "in",
      "for",
      "on",
      "with",
      "at",
      "by",
      "from",
      "as",
      "into",
      "through",
      "during",
      "before",
      "after",
      "above",
      "below",
      "between",
      "out",
      "off",
      "over",
      "under",
      "again",
      "further",
      "then",
      "once",
      "here",
      "there",
      "when",
      "where",
      "why",
      "how",
      "all",
      "both",
      "each",
      "few",
      "more",
      "most",
      "other",
      "some",
      "such",
      "no",
      "nor",
      "not",
      "only",
      "own",
      "same",
      "so",
      "than",
      "too",
      "very",
      "just",
      "because",
      "but",
      "and",
      "or",
      "if",
      "while",
      "about",
      "up",
      "that",
      "this",
      "these",
      "those",
      "it",
      "its",
      "which",
      "what",
      "their",
      "they",
      "we",
      "our",
      "he",
      "she",
      "his",
      "her",
    ]);

    const wordFreq: Map<string, number> = new Map();
    const docFreq: Map<string, number> = new Map();

    for (const text of texts) {
      const words = text
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 1 && !stopWords.has(w));
      const seen = new Set<string>();
      for (const word of words) {
        wordFreq.set(word, (wordFreq.get(word) || 0) + 1);
        if (!seen.has(word)) {
          docFreq.set(word, (docFreq.get(word) || 0) + 1);
          seen.add(word);
        }
      }
    }

    // Score words by document frequency (prefer words appearing in multiple texts)
    const scored = Array.from(wordFreq.entries())
      .map(([word, freq]) => ({
        word,
        score: (docFreq.get(word) || 0) * 2 + freq,
      }))
      .sort((a, b) => b.score - a.score);

    const keywords = scored.slice(0, 5).map((s) => s.word);
    return keywords.length > 0 ? keywords.join(" / ") : "Untitled Cluster";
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
    log("AnnotationClusterer destroyed");
  }
}

export default AnnotationClusterer.getInstance();
