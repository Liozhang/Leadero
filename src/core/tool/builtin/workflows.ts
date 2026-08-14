/**
 * Builtin workflow content.
 *
 * The canonical source is the .md files in the skills/ subdirectory.
 * This file exports the content as string constants for runtime use.
 * When editing workflows, update both the .md file and this index.
 */

export const translateAndSummarize = `---
id: translate-and-summarize
name: Translate & Summarize
description: Translate a paper's content to a target language and generate a concise summary in that language.
allowed-tools: [get-item, read-document, translate-text, create-note]
when_to_use: When the user wants to both translate and summarize a paper or item
arguments:
  - name: itemKey
    description: Zotero item ID of the paper (numeric)
    required: true
  - name: targetLanguage
    description: Target language code (e.g. zh-CN, en, ja)
    required: false
context: inline
---

## Steps

1. Use \`get-item\` to retrieve the paper's metadata (title, abstract, authors).
2. Use \`read-document\` to extract the full text content of the paper.
3. Use \`translate-text\` to translate the abstract and key sections to the target language.
4. Based on the translated content, compose a concise summary (300-500 words) covering:
   - Research objective
   - Methodology
   - Key findings
   - Significance
5. Use \`create-note\` to save the translated summary as a child note of the item, with a clear title indicating it is a translated summary.`;

export const deepLiteratureReview = `---
id: deep-literature-review
name: Deep Literature Review
description: Conduct a comprehensive literature review on a topic by searching, reading, and synthesizing multiple papers.
allowed-tools: [search-items, search-online-papers, get-item, read-document, extract-paper-keywords, summarize-paper, create-note]
when_to_use: When the user asks for a literature review, survey, or comprehensive analysis of research on a topic
arguments:
  - name: topic
    description: The research topic or question to review
    required: true
  - name: maxPapers
    description: Maximum number of papers to include (default 10)
    required: false
context: inline
---

## Steps

1. Use \`search-items\` to find relevant papers in the user's Zotero library related to the topic.
2. Use \`search-online-papers\` to find additional papers from academic databases if the library results are insufficient.
3. For each relevant paper:
   a. Use \`get-item\` to retrieve metadata.
   b. Use \`summarize-paper\` to generate a concise summary.
   c. Use \`extract-paper-keywords\` to identify key terms and concepts.
4. Synthesize the findings across all papers, identifying:
   - Common themes and research trends
   - Key methodological approaches
   - Consensus and disagreements in the field
   - Research gaps and future directions
5. Use \`create-note\` to save the literature review as a structured note with sections: Introduction, Methodology Review, Key Findings, Gaps, and References.`;

export const citationChainAnalysis = `---
id: citation-chain-analysis
name: Citation Chain Analysis
description: Analyze the citation chain of a paper to understand its research context, influence, and connections.
allowed-tools: [trace-citation-chain, get-item, read-document, search-annotations, create-note]
when_to_use: When the user wants to understand the citation context of a paper, trace its intellectual lineage, or find connected research
arguments:
  - name: itemKey
    description: Zotero item ID of the paper to analyze (numeric)
    required: true
context: inline
---

## Steps

1. Use \`trace-citation-chain\` with the itemId to retrieve:
   - Papers cited by this work (references)
   - Papers that cite this work (citations)
2. Use \`get-item\` to retrieve metadata for the focal paper.
3. For the most frequently cited references (top 5-10):
   - Use \`get-item\` to get their metadata
   - Identify common themes and foundational theories
4. For papers that cite this work (top 5-10):
   - Use \`get-item\` to get their metadata
   - Identify how the focal paper has been built upon or challenged
5. Use \`search-annotations\` to find any user annotations related to the focal paper and its key references.
6. Synthesize the analysis into a citation network overview:
   - Foundational works the paper builds on
   - How the paper has influenced subsequent research
   - Key clusters of related work
7. Use \`create-note\` to save the analysis as a child note of the focal paper.`;

export const batchAnnotate = `---
id: batch-annotate
name: Batch Annotate Papers
description: Batch process multiple papers to extract keywords, score relevance, and update metadata fields.
allowed-tools: [search-items, get-item, extract-paper-keywords, score-paper, modify-items]
when_to_use: When the user wants to process, annotate, or score multiple papers at once (e.g. all papers in a collection, search results)
arguments:
  - name: query
    description: Search query or collection name to select papers
    required: true
  - name: actions
    description: Comma-separated list of actions to perform: keywords, score, tag
    required: false
context: inline
---

## Steps

1. Use \`search-items\` to find papers matching the query.
2. For each paper found:
   a. If "keywords" is in actions:
      - Use \`extract-paper-keywords\` to get keywords
      - Use \`modify-items\` (op: addTags) to apply the keywords as tags
   b. If "score" is in actions:
      - Use \`score-paper\` to calculate a relevance score
      - Use \`modify-items\` (op: normalizeMetadata) to clean the metadata after scoring
   c. If "tag" is in actions:
      - Use \`suggest-tags\` to get tag suggestions
      - Use \`modify-items\` (op: addTags) to apply the suggested tags
3. Report the results: how many papers were processed, any errors encountered.`;

export const paperGapAnalysis = `---
id: paper-gap-analysis
name: Research Gap Analysis
description: Analyze a set of papers to identify research gaps, contradictions, and opportunities for future work.
allowed-tools: [search-items, get-item, read-document, find-research-gaps, create-note]
when_to_use: When the user wants to identify research gaps, contradictions across papers, or opportunities for new research
arguments:
  - name: topic
    description: The research topic or domain to analyze for gaps
    required: true
context: inline
---

## Steps

1. Use \`search-items\` to find papers related to the topic in the user's library.
2. For each relevant paper (up to 10):
   - Use \`get-item\` to retrieve metadata
   - Use \`read-document\` to get full text if available
3. Use \`find-research-gaps\` on the collected papers to identify:
   - Underexplored research questions
   - Methodological limitations
   - Contradictory findings
   - Topics with few citations but high potential
4. Organize the findings into a structured gap analysis:
   - Summary of current research landscape
   - Identified gaps (prioritized by potential impact)
   - Suggested research directions for each gap
5. Use \`create-note\` to save the analysis as a note with clear sections.`;

export const autoTagging = `---
id: auto-tagging
name: Auto-Tagging
description: Automatically generate and apply relevant tags to papers based on their content.
allowed-tools: [search-items, get-item, suggest-tags, modify-items]
when_to_use: When the user wants to automatically tag papers, clean up tags, or apply consistent tagging to a set of items
arguments:
  - name: query
    description: Search query or "all" to select papers for tagging
    required: true
context: inline
---

## Steps

1. Use \`search-items\` to find papers to tag. If query is "all", use a broad search.
2. For each paper (up to 20 at a time to avoid overwhelming):
   a. Use \`get-item\` to retrieve the paper's metadata and current tags.
   b. Use \`suggest-tags\` to get tag suggestions based on the paper's content.
   c. Use \`modify-items\` (op: addTags) to apply the suggested tags, merging with existing tags.
3. After processing all papers, report:
   - Number of papers tagged
   - Most common new tags applied
   - Any papers that could not be tagged`;

export const draftPeerReview = `---
id: draft-peer-review
name: Draft Peer Review
description: Generate a comprehensive peer review report for a paper, simulating the review process.
allowed-tools: [get-item, read-document, analyze-paper-figures, create-note]
when_to_use: When the user wants a peer review, critique, or critical analysis of a paper
arguments:
  - name: itemKey
    description: Zotero item ID of the paper to review (numeric)
    required: true
context: inline
---

## Steps

1. Use \`get-item\` to retrieve the paper's metadata (title, authors, journal, year).
2. Use \`read-document\` to extract the full text.
3. Use \`analyze-paper-figures\` to evaluate the quality and clarity of figures and tables.
4. Compose a structured peer review covering:
   - **Summary**: Brief overview of the paper's contribution
   - **Strengths**: Key contributions and well-executed aspects
   - **Weaknesses**: Methodological concerns, unclear explanations, missing controls
   - **Figures & Tables**: Quality assessment of visual elements
   - **Writing Quality**: Clarity, organization, and style
   - **Questions for Authors**: Specific questions that need addressing
   - **Recommendation**: Accept / Minor Revision / Major Revision / Reject
5. Use \`create-note\` to save the review as a child note of the paper.`;

export const formatReview = `---
id: format-review
name: Format Review & Correction
description: Review a paper against formatting specifications, generate a violation report, and export a format-corrected DOCX.
allowed-tools: [list-format-templates, format-review, read-document, get-item, extract-paper-references, export-citations, export-notes, create-note]
when_to_use: When the user wants to check paper formatting against journal guidelines, fix format issues, or convert citation styles
arguments:
  - name: itemKey
    description: Zotero item ID of the paper to review (numeric)
    required: true
  - name: specSource
    description: "Format specification: ieee, apa, springer, elsevier, gb-t7714, custom, or attachment"
    required: false
  - name: specText
    description: Custom format specification text (when specSource=custom)
    required: false
  - name: specPdfItemId
    description: Zotero item ID of the guide document attachment — supports PDF, LaTeX (.tex), or DOCX (.docx) (when specSource=attachment)
    required: false
context: inline
---

## Steps

1. **Prepare**: If the user has not specified a format specification, call \`list-format-templates\` to show available templates. Ask the user to choose one, provide custom text, or specify a Zotero attachment (PDF, LaTeX .tex, or DOCX .docx) as guide.

2. **Collect data**: Call \`format-review\` with the item ID and chosen spec source. This returns the paper's metadata, section structure, and the full specification text.

3. **Pass 1 — Metadata check** (no tool call needed, use returned data):
   - Check title capitalization (Title Case, Sentence case, ALL CAPS per spec)
   - Count abstract words and compare against spec limits
   - Verify required sections exist (Abstract, Introduction, Conclusion, References, etc.)
   - Check section ordering matches the spec

4. **Pass 2 — Section-by-section review**:
   - For each body section, call \`read-document(itemId, startPage, endPage)\` to get section text
   - Check against spec:
     - Heading numbering style (e.g., I. vs 1. vs 一、)
     - Figure/table caption format and position (above/below)
     - Paragraph formatting notes
   - Keep each section review independent to manage token budget
   - If a section exceeds ~4000 words, split by page ranges

5. **Pass 3 — Citations and references**:
   - Call \`extract-paper-references(itemId)\` to get the reference list
   - Check in-text citation format (numeric [1] vs author-year (Smith, 2020) vs footnotes)
   - Check reference entry format against the spec
   - If the spec has a CSL style ID (included in format-review result as \`cslStyleId\`), note that \`export-citations(action=bibliography)\` can produce perfectly formatted references for Zotero library items

6. **Generate violation report**: Output a structured report with compliance score.

7. **Wait for user confirmation**: Ask the user if they want to proceed with generating the corrected version.

8. **Generate corrected version** (if confirmed):
   - For each section, output corrected markdown with formatting changes applied
   - CRITICAL: Only change FORMATTING, never change MEANING. Mark uncertain changes as [UNCERTAIN]
   - For references: if items are in Zotero, use \`export-citations(action=bibliography, itemIds, style=cslStyleId)\`; otherwise manually reformat
   - Call \`export-notes(action=formatted)\` with formatSpec template ID to generate formatted DOCX

9. **Inform user of limitations**: Visual layout (double-column, custom page sizes) needs manual adjustment in Word.`;
