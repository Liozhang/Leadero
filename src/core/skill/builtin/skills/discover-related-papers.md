---
id: discover-related-papers
name: Discover Related Papers
description: AI-driven discovery of related papers. Analyzes core concepts from a paper, generates multi-dimensional search queries across academic databases, evaluates results with AI scoring, and returns ranked recommendations with relevance reasons.
allowed-tools: [get-item, discover-related-papers, generate-research-suggestions, create-note, search-online-papers]
when_to_use: When the user wants to find related papers, discover new research, expand their reading list, or find papers similar to one they are reading
arguments:
  - name: itemKey
    description: Zotero item ID of the seed paper to discover related work for (numeric)
    required: true
  - name: maxResults
    description: Maximum number of recommended papers to return (default 15)
    required: false
context: inline
---

## Steps

1. Use `get-item` to retrieve the seed paper's metadata (title, authors, abstract, DOI).
2. Use `discover-related-papers` with the item ID to:
   - AI-extract 5-8 core concepts (methods, datasets, frameworks, theories)
   - Generate 3-5 bilingual search queries covering different angles
   - Search across OpenAlex and other databases
   - AI-evaluate results with multi-dimensional scoring (type base + additions - deductions)
   - Filter out papers already in the user's library
3. For each recommended paper (top 10-15), present:
   - Title, authors, year, DOI
   - **Relevance score** (0-100) with AI-generated reason
   - **Core contribution** extracted by AI
   - **Paper type** (research/review/method/tool/dataset)
   - Which search query discovered it
4. If the user wants to explore further:
   - Use `generate-research-suggestions` to identify knowledge gaps in the library
   - Use `search-online-papers` to search for specific follow-up queries
5. Optionally use `create-note` to save the discovery results as a child note of the seed paper, including:
   - Extracted concepts
   - Search queries used
   - Top recommendations with reasons
   - Suggestions for further exploration
