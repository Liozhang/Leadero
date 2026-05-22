---
id: citation-chain-analysis
name: Citation Chain Analysis
description: Analyze the citation chain of a paper to understand its research context, influence, and connections.
allowed-tools: [trace-citation-chain, get-item, get-pdf-text, search-annotations, create-note]
when_to_use: When the user wants to understand the citation context of a paper, trace its intellectual lineage, or find connected research
arguments:
  - name: itemKey
    description: Zotero item ID of the paper to analyze (numeric)
    required: true
context: inline
---

## Steps

1. Use `trace-citation-chain` with the itemId to retrieve:
   - Papers cited by this work (references)
   - Papers that cite this work (citations)
2. Use `get-item` to retrieve metadata for the focal paper.
3. For the most frequently cited references (top 5-10):
   - Use `get-item` to get their metadata
   - Identify common themes and foundational theories
4. For papers that cite this work (top 5-10):
   - Use `get-item` to get their metadata
   - Identify how the focal paper has been built upon or challenged
5. Use `search-annotations` to find any user annotations related to the focal paper and its key references.
6. Synthesize the analysis into a citation network overview:
   - Foundational works the paper builds on
   - How the paper has influenced subsequent research
   - Key clusters of related work
7. Use `create-note` to save the analysis as a child note of the focal paper.
