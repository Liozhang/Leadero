---
id: paper-gap-analysis
name: Research Gap Analysis
description: Analyze a set of papers to identify research gaps, contradictions, and opportunities for future work.
allowed-tools: [search-library, get-item, get-pdf-text, find-research-gaps, create-note]
when_to_use: When the user wants to identify research gaps, contradictions across papers, or opportunities for new research
arguments:
  - name: topic
    description: The research topic or domain to analyze for gaps
    required: true
context: inline
---

## Steps

1. Use `search-library` to find papers related to the topic in the user's library.
2. For each relevant paper (up to 10):
   - Use `get-item` to retrieve metadata
   - Use `get-pdf-text` to get full text if available
3. Use `find-research-gaps` on the collected papers to identify:
   - Underexplored research questions
   - Methodological limitations
   - Contradictory findings
   - Topics with few citations but high potential
4. Organize the findings into a structured gap analysis:
   - Summary of current research landscape
   - Identified gaps (prioritized by potential impact)
   - Suggested research directions for each gap
5. Use `create-note` to save the analysis as a note with clear sections.
