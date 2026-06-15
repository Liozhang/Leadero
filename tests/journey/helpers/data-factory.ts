/**
 * Journey Data Factory — 用户旅程测试专用数据工厂。
 */

import {
  createTestItem,
  createTestNote,
  createTestCollection,
  trackId,
  type CleanupHandle,
} from "../../helpers/zotero-test-env";

export interface ResearchDataSet {
  papers: number[];
  notes: number[];
  collectionId: number;
}

/** 创建小型研究数据集（3 篇文献 + 1 个集合） */
export async function createResearchDataSet(handle: CleanupHandle): Promise<ResearchDataSet> {
  const papers: number[] = [];
  const notes: number[] = [];

  const p1 = await createTestItem("journalArticle", {
    title: "Attention Is All You Need",
    abstractNote: "We propose the Transformer, a model architecture based solely on attention mechanisms.",
    date: "2017",
    creators: "Vaswani, A.",
  });
  papers.push(p1);
  trackId(handle, "item", p1);

  const p2 = await createTestItem("journalArticle", {
    title: "BERT: Pre-training of Deep Bidirectional Transformers",
    abstractNote: "We introduce BERT, a new language representation model.",
    date: "2019",
    creators: "Devlin, J.",
  });
  papers.push(p2);
  trackId(handle, "item", p2);

  const p3 = await createTestItem("journalArticle", {
    title: "Language Models are Unsupervised Multitask Learners",
    abstractNote: "We demonstrate that language models can be used for multitask learning.",
    date: "2019",
    creators: "Radford, A.",
  });
  papers.push(p3);
  trackId(handle, "item", p3);

  const collectionId = await createTestCollection("Journey Test Collection");

  const n1 = await createTestNote(
    "<p>Transformer 的核心是 self-attention mechanism。</p>",
    p1,
  );
  notes.push(n1);
  trackId(handle, "item", n1);

  return { papers, notes, collectionId };
}
