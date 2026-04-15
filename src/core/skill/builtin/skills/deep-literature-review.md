---
id: deep-literature-review
name: Deep Literature Review
description: Conduct a comprehensive literature review on a topic by searching, reading, and synthesizing multiple papers.
allowed-tools: [search-library, search-academic-literature, get-item, get-pdf-text, extract-paper-keywords, summarize-paper, create-note]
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

1. Use `search-library` to find relevant papers in the user's Zotero library related to the topic.
2. Use `search-academic-literature` to find additional papers from academic databases if the library results are insufficient.
3. For each relevant paper:
   a. Use `get-item` to retrieve metadata.
   b. Use `summarize-paper` to generate a concise summary.
   c. Use `extract-paper-keywords` to identify key terms and concepts.
4. Synthesize the findings across all papers, identifying:
   - Common themes and research trends
   - Key methodological approaches
   - Consensus and disagreements in the field
   - Research gaps and future directions
5. Use `create-note` to save the literature review as a structured note with sections: Introduction, Methodology Review, Key Findings, Gaps, and References.
