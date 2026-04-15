---
id: batch-annotate
name: Batch Annotate Papers
description: Batch process multiple papers to extract keywords, score relevance, and update metadata fields.
allowed-tools: [search-library, get-item, extract-paper-keywords, score-paper, update-item-field, batch-update-item-fields]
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

1. Use `search-library` to find papers matching the query.
2. For each paper found:
   a. If "keywords" is in actions:
      - Use `extract-paper-keywords` to get keywords
      - Use `update-item-field` to add keywords to the paper's extra field or tags
   b. If "score" is in actions:
      - Use `score-paper` to calculate a relevance score
      - Use `update-item-field` to store the score
   c. If "tag" is in actions:
      - Use `suggest-tags` to get tag suggestions
      - Use `update-tags` to apply the suggested tags
3. Report the results: how many papers were processed, any errors encountered.
