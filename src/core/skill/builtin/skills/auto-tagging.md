---
id: auto-tagging
name: Auto-Tagging
description: Automatically generate and apply relevant tags to papers based on their content.
allowed-tools: [search-library, get-item, suggest-tags, update-tags, batch-update-item-fields]
when_to_use: When the user wants to automatically tag papers, clean up tags, or apply consistent tagging to a set of items
arguments:
  - name: query
    description: Search query or "all" to select papers for tagging
    required: true
context: inline
---

## Steps

1. Use `search-library` to find papers to tag. If query is "all", use a broad search.
2. For each paper (up to 20 at a time to avoid overwhelming):
   a. Use `get-item` to retrieve the paper's metadata and current tags.
   b. Use `suggest-tags` to get tag suggestions based on the paper's content.
   c. Use `update-tags` to apply the suggested tags, merging with existing tags.
3. After processing all papers, report:
   - Number of papers tagged
   - Most common new tags applied
   - Any papers that could not be tagged
