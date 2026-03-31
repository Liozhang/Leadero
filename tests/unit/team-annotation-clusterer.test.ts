/**
 * Unit tests for AnnotationClusterer module:
 * - clusterByTopic (empty input, single/multiple annotations, threshold, maxClusters)
 * - extractLabel (Chinese/English keywords, no valid text, TF-IDF scoring)
 * - cosineSimilarity
 */

import "../setup";
import { expect } from "chai";
import testUtils from "../setup";

// Mock EmbeddingsManager before importing
import EmbeddingsManager from "../../src/core/ai/EmbeddingsManager";

function mockEmbedText(text: string): number[] {
  const dim = 64;
  const result: number[] = [];
  for (let i = 0; i < dim; i++) {
    const charCode = text.charCodeAt(i % text.length) || 0;
    result.push(Math.sin(charCode * (i + 1)) * 0.5 + 0.5);
  }
  const norm = Math.sqrt(result.reduce((s, v) => s + v * v, 0));
  return result.map((v) => v / (norm || 1));
}

(EmbeddingsManager as any).embedText = async (text: string): Promise<number[]> => {
  return mockEmbedText(text);
};

import AnnotationClustererModule from "../../src/core/team/AnnotationClusterer";

describe("AnnotationClusterer", () => {
  // ============================================================
  // clusterByTopic
  // ============================================================
  describe("clusterByTopic", () => {
    it("should return empty clusters for empty input", async () => {
      const result = await (AnnotationClustererModule as any).clusterByTopic([]);
      expect(result.clusters).to.deep.equal([]);
    });

    it("should return empty clusters for annotations with empty text", async () => {
      const result = await (AnnotationClustererModule as any).clusterByTopic([
        { id: 1, text: "", itemId: 10 },
        { id: 2, text: "   ", itemId: 10 },
        { id: 3, text: null, itemId: 10 },
      ]);
      expect(result.clusters).to.deep.equal([]);
    });

    it("should create single cluster for single annotation", async () => {
      const result = await (AnnotationClustererModule as any).clusterByTopic([
        { id: 1, text: "Neural networks are powerful function approximators", itemId: 10 },
      ]);
      expect(result.clusters).to.have.length(1);
      expect(result.clusters[0].size).to.equal(1);
      expect(result.clusters[0].avgSimilarity).to.equal(1);
      expect(result.clusters[0].annotations).to.have.length(1);
      expect(result.clusters[0].annotations[0].id).to.equal(1);
    });

    it("should cluster similar annotations together", async () => {
      // Use identical text → should be in one cluster
      // With maxClusters=1, the loop will merge all into one cluster
      const result = await (AnnotationClustererModule as any).clusterByTopic(
        [
          { id: 1, text: "Neural networks can learn complex patterns from data", itemId: 10 },
          { id: 2, text: "Neural networks can learn complex patterns from data", itemId: 10 },
          { id: 3, text: "Neural networks can learn complex patterns from data", itemId: 10 },
        ],
        0.7,
        1,
      );
      // Identical text → same embedding → should cluster together
      expect(result.clusters).to.have.length(1);
      expect(result.clusters[0].size).to.equal(3);
    });

    it("should create separate clusters for dissimilar annotations", async () => {
      const result = await (AnnotationClustererModule as any).clusterByTopic(
        [
          { id: 1, text: "Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda", itemId: 10 },
          { id: 2, text: "Neural network training requires backpropagation and gradient descent", itemId: 11 },
          { id: 3, text: "The quantum state is represented by a wave function in Hilbert space", itemId: 12 },
        ],
        0.99, // Very high threshold → won't merge
        10,
      );
      // With very high threshold, each annotation stays in its own cluster
      expect(result.clusters.length).to.be.greaterThan(1);
    });

    it("should respect maxClusters parameter", async () => {
      const annotations = [];
      for (let i = 0; i < 20; i++) {
        annotations.push({
          id: 100 + i,
          text: `Unique topic number ${i} with very different content alpha${i} beta${i} gamma${i}`,
          itemId: 10,
        });
      }

      const result = await (AnnotationClustererModule as any).clusterByTopic(
        annotations,
        0.1,
        3,
      );
      expect(result.clusters.length).to.be.at.most(3);
    });

    it("should handle embedding failure gracefully", async () => {
      // Temporarily make embedText throw for certain inputs
      const origEmbed = (EmbeddingsManager as any).embedText;
      (EmbeddingsManager as any).embedText = async (text: string) => {
        if (text.includes("fail")) throw new Error("Embedding failed");
        return mockEmbedText(text);
      };

      const result = await (AnnotationClustererModule as any).clusterByTopic([
        { id: 1, text: "This will fail to embed", itemId: 10 },
        { id: 2, text: "Normal text that embeds fine", itemId: 10 },
      ]);

      // At least one valid annotation → non-empty result
      expect(result.clusters.length).to.be.greaterThan(0);
      expect(result.clusters[0].size).to.be.at.least(1);

      (EmbeddingsManager as any).embedText = origEmbed;
    });

    it("should return empty clusters when all embeddings fail", async () => {
      const origEmbed = (EmbeddingsManager as any).embedText;
      (EmbeddingsManager as any).embedText = async () => {
        throw new Error("All embeddings fail");
      };

      const result = await (AnnotationClustererModule as any).clusterByTopic([
        { id: 1, text: "Some text", itemId: 10 },
      ]);

      expect(result.clusters).to.deep.equal([]);
      (EmbeddingsManager as any).embedText = origEmbed;
    });

    it("should sort clusters by size descending", async () => {
      const result = await (AnnotationClustererModule as any).clusterByTopic(
        [
          { id: 1, text: "Neural network deep learning", itemId: 10 },
          { id: 2, text: "Neural network deep learning", itemId: 10 },
          { id: 3, text: "Neural network deep learning", itemId: 10 },
          { id: 4, text: "Quantum physics wave function", itemId: 11 },
          { id: 5, text: "Quantum physics wave function", itemId: 11 },
        ],
        0.5,
        10,
      );

      for (let i = 1; i < result.clusters.length; i++) {
        expect(result.clusters[i].size).to.be.at.most(result.clusters[i - 1].size);
      }
    });

    it("should include annotation metadata in results", async () => {
      const result = await (AnnotationClustererModule as any).clusterByTopic([
        { id: 42, text: "Important finding", itemId: 10, pageLabel: "5" },
      ]);

      expect(result.clusters[0].annotations[0].id).to.equal(42);
      expect(result.clusters[0].annotations[0].text).to.equal("Important finding");
      expect(result.clusters[0].annotations[0].itemId).to.equal(10);
      expect(result.clusters[0].annotations[0].pageLabel).to.equal("5");
    });
  });

  // ============================================================
  // extractLabel
  // ============================================================
  describe("extractLabel", () => {
    it("should extract English keywords", () => {
      const label = (AnnotationClustererModule as any).extractLabel([
        "Neural networks learn complex patterns from training data",
        "Deep neural networks require large training datasets",
      ]);
      expect(label).to.be.a("string");
      expect(label.length).to.be.greaterThan(0);
      // Should contain "neural" and "networks" or "training"
      expect(label.toLowerCase()).to.not.equal("untitled cluster");
    });

    it("should handle Chinese text", () => {
      const label = (AnnotationClustererModule as any).extractLabel([
        "深度学习模型需要大量训练数据",
        "神经网络训练的优化方法",
      ]);
      expect(label).to.be.a("string");
      expect(label.length).to.be.greaterThan(0);
    });

    it("should return 'Untitled Cluster' for no valid keywords", () => {
      const label = (AnnotationClustererModule as any).extractLabel([
        "is the a an",
        "of in for on with at by from",
      ]);
      expect(label).to.equal("Untitled Cluster");
    });

    it("should return 'Untitled Cluster' for empty input", () => {
      const label = (AnnotationClustererModule as any).extractLabel([]);
      expect(label).to.equal("Untitled Cluster");
    });

    it("should prefer words appearing in multiple texts (TF-IDF-like)", () => {
      const label = (AnnotationClustererModule as any).extractLabel([
        "The transformer architecture uses self-attention mechanisms for sequence modeling",
        "Transformer models have revolutionized natural language processing tasks",
        "Attention mechanisms in transformers enable parallel processing of sequences",
      ]);
      // "transformer" and "attention" appear across multiple texts → should be in label
      expect(label.toLowerCase()).to.include("transformer");
    });
  });

  // ============================================================
  // cosineSimilarity
  // ============================================================
  describe("cosineSimilarity", () => {
    it("should return 1 for identical vectors", () => {
      const v = [1, 0, 0, 0];
      const sim = (AnnotationClustererModule as any).cosineSimilarity(v, v);
      expect(sim).to.be.approximately(1, 0.001);
    });

    it("should return 0 for orthogonal vectors", () => {
      const a = [1, 0, 0];
      const b = [0, 1, 0];
      const sim = (AnnotationClustererModule as any).cosineSimilarity(a, b);
      expect(sim).to.be.approximately(0, 0.001);
    });

    it("should return -1 for opposite vectors", () => {
      const a = [1, 0, 0];
      const b = [-1, 0, 0];
      const sim = (AnnotationClustererModule as any).cosineSimilarity(a, b);
      expect(sim).to.be.approximately(-1, 0.001);
    });

    it("should handle zero vectors without NaN", () => {
      const a = [0, 0, 0];
      const b = [1, 2, 3];
      const sim = (AnnotationClustererModule as any).cosineSimilarity(a, b);
      expect(sim).to.be.a("number");
      expect(isNaN(sim)).to.be.false;
    });
  });

  // ============================================================
  // destroy
  // ============================================================
  describe("destroy", () => {
    it("should not throw", () => {
      AnnotationClustererModule.destroy();
    });
  });
});
