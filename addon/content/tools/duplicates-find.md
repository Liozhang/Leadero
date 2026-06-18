---
id: duplicates-find
name: Find Duplicate Items
description: Find potential duplicate items in the library based on DOI, ISBN, title similarity, and author matches.
category: maintenance
---

Find groups of items that are likely duplicates. Zotero's algorithm checks:

1. **DOI** - Exact match (highest confidence)
2. **ISBN** - Exact match for books
3. **Title + Year** - Fuzzy similarity (accounts for minor differences like punctuation)

**What it returns**:
For each duplicate set:
- `setID`: Internal duplicate set identifier
- `similarity`: Heuristic score (0-1, higher = more certain)
- `items`: Array of items in this set with basic info (id, title, doi, creators, etc.)

**Side Effects**:
- ✨ **Creates**: None
- 🔄 **Updates**: None
- 🗑️ **Deletes**: None

**Example Dialogue**:
```
User: 检查图书馆里的重复条目
AI: [calls duplicates-find]
   libraryID: 0
   limit: 50

Returns:
{
  "count": 3,
  "sets": [
    {
      "setID": 42,
      "similarity": 0.9,
      "items": [
        { "id": 123, "title": "Attention Is All You Need", "doi": "10.5555/123", "creators": ["Vaswani, Ashish"] },
        { "id": 456, "title": "Attention is all you need", "doi": "10.5555/123", "creators": ["Vaswani, A."] }
      ]
    },
    ...
  ]
}

AI then presents to user: "发现 3 组重复条目。第一组：两篇论文标题略有不同但 DOI 相同。需要合并吗？"
```

**Limitations**:
- Only checks items in the specified library (default: personal library)
- May miss duplicates without DOI/ISBN and with very different titles
- Returns at most `limit` sets (default 50, to avoid overwhelming output)

**Next Step**:
If duplicates are found, use `duplicates-merge` to merge them (permanently deletes the secondary item).
