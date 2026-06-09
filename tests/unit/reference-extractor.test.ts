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

// ── Value-Level Tests (P2b) ─────────────────────────────────────

const PAPER_DOI_CLEANUP = `
References
[1] Smith J. Deep learning methods. JMLR. 2023. DOI: 10.5555/jmlr.2023.001.
[2] Chen Y. Attention is all you need. NeurIPS. 2017. https://doi.org/10.5555/neurips.2017;
`;

const PAPER_VANCOUVER = `
References
1. Smith J, Jones A. Deep learning for medical imaging. Radiology. 2020;310(2):567-580.
2. Brown T, Wang C. Transformer networks for NLP. Nature Medicine. 2021;27(1):100-110.
`;

const PAPER_IEEE = `
References
[1] A. Smith, "Deep Learning for Computer Vision," in Proc. IEEE/CVF Conf. Computer Vision and Pattern Recognition, 2020, pp. 1234-1245.
[2] B. Jones, "Attention Mechanisms in Neural Networks," IEEE Trans. Pattern Anal. Mach. Intell., vol. 43, no. 5, pp. 1500-1515, 2021.
`;

const PAPER_CHINESE_GBT = `
参考文献
[1] 张三, 李四. 基于深度学习的文本分类方法. 计算机学报, 2020, 43(5): 123-135.
[2] 王五, 赵六. 自然语言处理技术研究进展. 中文信息学报, 2019, 33(2): 1-15.
`;

// Simulates pdf.js output where "References" is on its own line but entries are
// joined across pages into very long lines with no breaks between entries.
const LONG_LINE_TEXT = `${"The paper discusses various approaches to machine learning and deep learning. ".repeat(100)}
References
${"[1] Smith J. Machine learning basics. Nature. 2020. [2] Jones A. Deep learning survey. Science. 2021. ".repeat(10)}
[3] Brown T. Neural networks. Cell. 2022.
`;

const DENSITY_TEXT = `
Discussion
We evaluated our method on several benchmarks. The results show significant improvement.
1. Smith J. First reference on topic. J Alpha. 2020.
2. Jones A. Second reference on topic. J Beta. 2021.
3. Brown T. Third reference on the topic. J Gamma. 2022.
4. Wilson K. Fourth reference. J Delta. 2023.
5. Davis L. Fifth reference. J Epsilon. 2024.
6. Clark M. Sixth reference. J Zeta. 2025.
`;

describe("extractReferences — value-level", () => {
  it("should extract exact DOI without trailing punctuation", () => {
    const refs = extractReferences(PAPER_DOI_CLEANUP);
    const r1 = refs.find(r => r.text.includes("Smith J"));
    expect(r1).to.exist;
    expect(r1!.doi).to.equal("10.5555/jmlr.2023.001");
  });

  it("should extract DOI without trailing semicolon", () => {
    const refs = extractReferences(PAPER_DOI_CLEANUP);
    const r2 = refs.find(r => r.text.includes("Chen Y"));
    expect(r2).to.exist;
    expect(r2!.doi).to.equal("10.5555/neurips.2017");
  });

  it("should extract APA reference values correctly", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    const r1 = refs[0];
    expect(r1.authors).to.equal("Smith, J., & Jones, A.");
    expect(r1.year).to.equal("2020");
    expect(r1.title).to.equal("Deep Learning for NLP");
  });

  it("should extract second reference year correctly", () => {
    const refs = extractReferences(PAPER_WITH_REFS);
    expect(refs[1].year).to.equal("2019");
  });

  it("should extract Vancouver source and year", () => {
    const refs = extractReferences(PAPER_VANCOUVER);
    const r1 = refs[0];
    expect(r1).to.exist;
    expect(r1.source).to.equal("Radiology");
    expect(r1.year).to.equal("2020");
  });

  it("should extract Vancouver title", () => {
    const refs = extractReferences(PAPER_VANCOUVER);
    const r1 = refs[0];
    expect(r1).to.exist;
    expect(r1.title).to.include("Deep learning");
  });

  it("should extract IEEE quoted title", () => {
    const refs = extractReferences(PAPER_IEEE);
    const r1 = refs[0];
    expect(r1).to.exist;
    expect(r1.title).to.equal("Deep Learning for Computer Vision");
  });

  it("should extract second IEEE quoted title", () => {
    const refs = extractReferences(PAPER_IEEE);
    const r2 = refs[1];
    expect(r2).to.exist;
    expect(r2.title).to.equal("Attention Mechanisms in Neural Networks");
  });

  it("should extract Chinese GB/T 7714 source as journal name", () => {
    const refs = extractReferences(PAPER_CHINESE_GBT);
    const r1 = refs[0];
    expect(r1).to.exist;
    expect(r1.source).to.equal("计算机学报");
  });

  it("should extract Chinese GB/T 7714 year", () => {
    const refs = extractReferences(PAPER_CHINESE_GBT);
    const r1 = refs[0];
    expect(r1.year).to.equal("2020");
  });

  it("should extract Chinese second reference values", () => {
    const refs = extractReferences(PAPER_CHINESE_GBT);
    const r2 = refs[1];
    expect(r2).to.exist;
    expect(r2.source).to.equal("中文信息学报");
    expect(r2.year).to.equal("2019");
  });

  it("should extract Chinese original fixture with value assertions", () => {
    const refs = extractReferences(CHINESE_PAPER);
    expect(refs.length).to.be.greaterThan(0);
    const r1 = refs[0];
    expect(r1.year).to.equal("2020");
  });
});

describe("extractReferences — resplitLongLines fallback", () => {
  it("should find references in long-line text (entries joined across pages)", () => {
    // "References" header is on its own line, but entries are joined into
    // very long lines — resplitLongLines should split them apart
    const refs = extractReferences(LONG_LINE_TEXT);
    expect(refs.length).to.be.greaterThan(0);
  });
});

describe("extractReferences — density detection fallback", () => {
  it("should detect references by entry density without header", () => {
    // No "References" or "参考文献" header, but 6 consecutive numbered entries
    const refs = extractReferences(DENSITY_TEXT);
    expect(refs.length).to.be.greaterThanOrEqual(5);
  });
});
