/**
 * Paper Structure Parser — Parse PDF markdown into structured sections.
 *
 * Detects standard academic sections (Abstract, Introduction, Methods, etc.)
 * from markdown headings using multilingual regex patterns. Supports optional
 * AI validation for boundary confirmation and key sentence extraction.
 */

export interface PaperSection {
  id: string;
  name: string;
  startPage: number;
  endPage: number;
  startChar: number;
  endChar: number;
  headingText: string;
  text: string;
  keySentences: string[];
  wordCount: number;
}

export interface PaperStructure {
  itemId: number;
  title: string;
  totalPages: number;
  totalWords: number;
  sections: PaperSection[];
  parseMethod: "markdown-headings" | "ai-validated" | "heuristic";
  confidence: number;
}

// ── Multilingual section heading patterns ──────────────────────────

const SECTION_PATTERNS: Record<string, RegExp[]> = {
  abstract: [
    /^#{1,3}\s*(abstract|摘要|要旨)/i,
    /^\s*(abstract|摘要|要旨)\s*$/im,
  ],
  introduction: [
    /^#{1,3}\s*(introduction|引言|介绍|背景)/i,
    /^#{1,3}\s*1[.\s]/,
  ],
  methods: [
    /^#{1,3}\s*(method|approach|methodology|材料与方法|研究方法|实验方法|experimental)/i,
  ],
  results: [
    /^#{1,3}\s*(result|finding|结果|实验结果|实验与分析)/i,
  ],
  discussion: [
    /^#{1,3}\s*(discuss|分析|讨论|分析与讨论)/i,
  ],
  conclusion: [
    /^#{1,3}\s*(conclusion|总结|结论|结语|结论与展望)/i,
  ],
  references: [
    /^#{1,3}\s*(refer|bibliography|参考文献|引用文献|引用)/i,
  ],
};

const SECTION_DISPLAY_NAMES: Record<string, string> = {
  abstract: "Abstract",
  introduction: "Introduction",
  methods: "Methods",
  results: "Results",
  discussion: "Discussion",
  conclusion: "Conclusion",
  references: "References",
};

const SECTION_ORDER = ["abstract", "introduction", "methods", "results", "discussion", "conclusion", "references"];

// ── Heading detection ─────────────────────────────────────────────

interface DetectedHeading {
  sectionId: string;
  lineIndex: number;
  charOffset: number;
  headingText: string;
  confidence: number;
}

function detectSectionsByHeadings(
  markdown: string,
  requestedSections?: string[],
): DetectedHeading[] {
  const lines = markdown.split("\n");
  const headings: DetectedHeading[] = [];
  const targets = requestedSections || SECTION_ORDER;
  let charOffset = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const lineEnd = charOffset + line.length;

    for (const sectionId of targets) {
      const patterns = SECTION_PATTERNS[sectionId];
      if (!patterns) continue;

      for (const pattern of patterns) {
        if (pattern.test(line)) {
          headings.push({
            sectionId,
            lineIndex: i,
            charOffset,
            headingText: line.replace(/^#+\s*/, "").trim(),
            confidence: 0.9,
          });
          break;
        }
      }
    }

    charOffset = lineEnd + 1; // +1 for newline
  }

  return headings;
}

// ── Section splitting ─────────────────────────────────────────────

function splitMarkdownBySections(
  markdown: string,
  detectedHeadings: DetectedHeading[],
  totalPages: number,
): PaperSection[] {
  if (detectedHeadings.length === 0) {
    return [];
  }

  const totalChars = markdown.length;
  const lines = markdown.split("\n");
  const sections: PaperSection[] = [];

  for (let h = 0; h < detectedHeadings.length; h++) {
    const heading = detectedHeadings[h];
    const nextHeading = h + 1 < detectedHeadings.length ? detectedHeadings[h + 1] : null;

    // Extract text between this heading and the next
    const startLine = heading.lineIndex + 1;
    const endLine = nextHeading ? nextHeading.lineIndex : lines.length;
    const sectionLines = lines.slice(startLine, endLine);
    const text = sectionLines.join("\n").trim();

    const startChar = heading.charOffset;
    const endChar = nextHeading ? nextHeading.charOffset : totalChars;

    // Approximate page mapping
    const startPage = Math.max(1, Math.round((startChar / totalChars) * totalPages) + 1);
    const endPage = Math.min(totalPages, Math.round((endChar / totalChars) * totalPages) + 1);

    const words = text.split(/\s+/).filter(Boolean);

    sections.push({
      id: heading.sectionId,
      name: SECTION_DISPLAY_NAMES[heading.sectionId] || heading.sectionId,
      startPage,
      endPage: Math.max(startPage, endPage),
      startChar,
      endChar,
      headingText: heading.headingText,
      text,
      keySentences: [],
      wordCount: words.length,
    });
  }

  return sections;
}

// ── Heuristic fallback ────────────────────────────────────────────

function heuristicSplit(markdown: string, totalPages: number): PaperSection[] {
  const lines = markdown.split("\n");
  const totalChars = markdown.length;
  const totalWords = markdown.split(/\s+/).filter(Boolean).length;
  const _wordsPerPage = Math.max(1, Math.round(totalWords / totalPages));

  // Heuristic: first ~5% is abstract, last ~15% is references, rest split evenly
  const abstractEnd = Math.min(Math.round(totalWords * 0.05), 500);
  const refsStart = Math.round(totalWords * 0.85);

  let currentWordCount = 0;
  let currentCharOffset = 0;
  let abstractFound = false;
  let refsFound = false;
  const sections: PaperSection[] = [];

  for (let i = 0; i < lines.length; i++) {
    const words = lines[i].split(/\s+/).filter(Boolean);
    currentWordCount += words.length;

    if (!abstractFound && currentWordCount >= abstractEnd && lines[i].trim().length > 0) {
      sections.push({
        id: "abstract",
        name: "Abstract",
        startPage: 1,
        endPage: Math.max(1, Math.round(currentCharOffset / totalChars * totalPages) + 1),
        startChar: 0,
        endChar: currentCharOffset + lines[i].length,
        headingText: "(detected)",
        text: lines.slice(0, i).join("\n").trim(),
        keySentences: [],
        wordCount: currentWordCount,
      });
      abstractFound = true;
    }

    if (!refsFound && currentWordCount >= refsStart) {
      sections.push({
        id: "body",
        name: "Body",
        startPage: sections.length > 0 ? sections[sections.length - 1].endPage : 1,
        endPage: Math.max(1, Math.round(currentCharOffset / totalChars * totalPages) + 1),
        startChar: abstractFound ? sections[0].endChar : 0,
        endChar: currentCharOffset,
        headingText: "(detected)",
        text: "",
        keySentences: [],
        wordCount: currentWordCount - abstractEnd,
      });
      refsFound = true;
    }

    currentCharOffset += lines[i].length + 1;
  }

  // Add references section
  if (refsFound) {
    const bodySection = sections.find(s => s.id === "body");
    if (bodySection) {
      sections.push({
        id: "references",
        name: "References",
        startPage: bodySection.endPage,
        endPage: totalPages,
        startChar: bodySection.endChar,
        endChar: totalChars,
        headingText: "(detected)",
        text: markdown.slice(bodySection.endChar).trim(),
        keySentences: [],
        wordCount: totalWords - refsStart,
      });
      // Fill body text
      bodySection.text = markdown.slice(bodySection.startChar, bodySection.endChar).trim();
    }
  }

  return sections;
}

// ── Main entry point ─────────────────────────────────────────────

export async function parseStructureFromMarkdown(
  itemId: number,
  markdown: string,
  totalPages: number,
  requestedSections?: string[],
): Promise<PaperStructure> {
  const totalWords = markdown.split(/\s+/).filter(Boolean).length;
  const item = Zotero.Items.get(itemId);
  const title = item ? (item.getField("title") || "") : "";

  // Step 1: Try heading-based detection
  const headings = detectSectionsByHeadings(markdown, requestedSections);

  if (headings.length >= 2) {
    const sections = splitMarkdownBySections(markdown, headings, totalPages);
    // Deduplicate by section id (keep first occurrence)
    const seen = new Set<string>();
    const deduped = sections.filter(s => {
      if (seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    });

    return {
      itemId,
      title,
      totalPages,
      totalWords,
      sections: deduped,
      parseMethod: "markdown-headings",
      confidence: Math.min(1, headings.length / SECTION_ORDER.length),
    };
  }

  // Step 2: Fallback to heuristic split
  const sections = heuristicSplit(markdown, totalPages);
  return {
    itemId,
    title,
    totalPages,
    totalWords,
    sections,
    parseMethod: "heuristic",
    confidence: 0.4,
  };
}
