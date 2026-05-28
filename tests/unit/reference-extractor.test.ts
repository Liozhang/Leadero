/**
 * Reference Extractor — unit tests.
 *
 * Pure regex-based reference extraction. Zero external dependencies.
 */

import { expect } from "chai";
import {
  extractReferences,
  hasReferencesSection,
  countReferences,
} from "../../src/core/skill/builtin/atomic/reference-extractor";

const PAPER_WITH_REFS = `
Introduction
This paper presents a novel approach to machine learning.

1. Methodology
We propose using transformer architectures for text analysis.

References
[1] Smith, J., & Jones, A. (2020). Deep Learning for NLP. Journal of AI Research, 15, 123-145. https://doi.org/10.1234/jair.2020.015
[2] Lee, B., Wang, C., and Garcia, M. (2019). Transformer architectures. Proceedings of NeurIPS, 32, 5678-5690.
[3] Brown, T. 2021. Language models are few-shot learners. Advances in Neural Information Processing Systems, 33, 1877-1901. DOI: 10.5555/neurips.2021
`;

const CHINESE_PAPER = `
引言
本文提出了一种新的机器学习方法。

参考文献
[1] 张三, 李四. 基于深度学习的文本分析. 计算机学报, 2020, 43(5): 123-135.
[2] 王五. 自然语言处理综述. 中文信息学报, 2019, 33(2): 1-15.
`;

const PAPER_WITHOUT_REFS = `
Abstract
This paper presents findings on neural networks.

1. Introduction
We studied various approaches.
`;

describe("extractReferences", () => {
  it("should extract numbered references with [N] format", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    expect(refs.length).to.be.greaterThan(0);
    expect(refs[0].index).to.equal(1);
  });

  it("should extract DOI from references", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    const withDoi = refs.find(r => r.doi);
    expect(withDoi).to.exist;
    expect(withDoi!.doi).to.include("10.");
  });

  it("should extract year from references", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    const withYear = refs.find(r => r.year);
    expect(withYear).to.exist;
    expect(withYear!.year).to.match(/^(19|20)\d{2}$/);
  });

  it("should extract authors from references", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    const withAuthors = refs.find(r => r.authors);
    expect(withAuthors).to.exist;
    expect(withAuthors!.authors!.length).to.be.greaterThan(0);
  });

  it("should extract title from references", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    const withTitle = refs.find(r => r.title);
    expect(withTitle).to.exist;
  });

  it("should return empty array when no references section", () => {
    const refs = extractReferences(PAPER_WITHOUT_REFS);
    expect(refs).to.deep.equal([]);
  });

  it("should handle Chinese bibliography headers", () => {
    const refs = extractReferences(CHINESE_PAPER);
    expect(refs.length).to.be.greaterThan(0);
  });

  it("should assign sequential indices", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    for (let i = 0; i < refs.length; i++) {
      expect(refs[i].index).to.equal(i + 1);
    }
  });

  it("should handle dot-number format (1. 2. ...)", () => {
    const text = `
References
1. Smith J. Machine learning fundamentals. Nature. 2020.
2. Jones A. Deep learning. Science. 2021.
3. Brown T. Neural networks. Cell. 2022.
`;
    const refs = extractReferences(text);
    expect(refs.length).to.be.greaterThanOrEqual(3);
  });

  it("should handle parenthesized number format ((1) (2) ...)", () => {
    const text = `
References
(1) Alpha B. First paper. Journal A. 2020.
(2) Beta C. Second paper. Journal B. 2021.
`;
    const refs = extractReferences(text);
    expect(refs.length).to.be.greaterThanOrEqual(2);
  });

  it("should skip entries shorter than 30 chars", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    for (const ref of refs) {
      expect(ref.text.length).to.be.at.least(30);
    }
  });
});

describe("hasReferencesSection", () => {
  it("should return true when References section exists", () => {
    expect(hasReferencesSection(PAPER_WITH_REFS)).to.be.true;
  });

  it("should return true for Chinese 参考文献", () => {
    expect(hasReferencesSection(CHINESE_PAPER)).to.be.true;
  });

  it("should return false when no references section", () => {
    expect(hasReferencesSection(PAPER_WITHOUT_REFS)).to.be.false;
  });

  it("should detect 'Bibliography' header", () => {
    expect(hasReferencesSection("Some text\n\nBibliography\n[1] Entry here.")).to.be.true;
  });

  it("should detect 'Works Cited' header", () => {
    expect(hasReferencesSection("Text\n\nWorks Cited\n[1] Entry.")).to.be.true;
  });
});

describe("countReferences", () => {
  it("should count reference entries accurately", () => {
    const count = countReferences(PAPER_WITH_REFS);
    expect(count).to.equal(3);
  });

  it("should return 0 when no references section", () => {
    expect(countReferences(PAPER_WITHOUT_REFS)).to.equal(0);
  });

  it("should count Chinese references", () => {
    expect(countReferences(CHINESE_PAPER)).to.equal(2);
  });
});
