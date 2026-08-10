---
id: retractions-scan-library
name: Scan Library for Retracted Items
description: Scan the entire library (or a collection) for retracted papers.
category: maintenance
---

**LONG-RUNNING OPERATION**: Scans all items in a library (or collection) against the Retraction Watch Database. For large libraries (10,000+ items) this may take several minutes.

**Parameters**:
- `libraryID`: Library to scan (default: 0 = personal library)
- `collectionId`: Optional. If provided, only scans items in this collection

**Choose scope**:
- **Full library scan**: Omit `collectionId` → scans everything
- **Collection scan**: Provide `collectionId` → faster, focused scan

**Returns**:
```json
{
  "success": true,
  "data": {
    "total": 10000,           // total items scanned
    "retracted": 15,          // number found retracted
    "items": [                // list of retracted items
      {
        "id": 12345,
        "key": "ABC123",
        "title": "Paper title...",
        "doi": "10.1234/...",
        "pmid": "12345678",
        "reason": "Data falsification",
        "source": "Retraction Watch"
      }
    ],
    "scope": {
      "type": "library" | "collection",
      "libraryID": 0,
      "collectionId": 123  // if type=collection
    }
  }
}
```

**Side Effects**:
- ✨ **Creates**: None (read-only check)
- 🔄 **Updates**: None
- 🗑️ **Deletes**: None

**Example Dialogue**:
```
User: 扫描我的整个图书馆，找出所有撤回的论文
AI: [calls retractions-scan-library]
   libraryID: 0

[After 2-3 minutes...]
Returns:
{
  "total": 8542,
  "retracted": 3,
  "items": [ ... ]
}

AI: "扫描完成。共检查 8542 篇论文，发现 3 篇已撤回：
  1. 'Study on X' (ID: 123) — 原因：数据造假
  2. 'Research on Y' (ID: 456) — 原因：作者争议
  3. 'Analysis of Z' (ID: 789) — 原因：伦理问题
  是否需要我标记这些条目或生成报告？"
```

**Performance Notes**:
- Processes in batches of 100 items to avoid blocking
- Reports progress internally (not exposed to caller)
- For large libraries, consider scanning one collection at a time

**Agent Mode**:
This skill is well-suited for Agent mode where the AI can:
1. Call `retractions-scan-library`
2. Wait for completion (Agent mode allows multi-step execution)
3. Generate a summary report or suggest actions

**Limitations**:
- Only checks items with DOI/PMID/URL/title against Retraction Watch
- Very recent retractions (not yet in cache) may be missed
- Retraction reason may be "Unknown" in some cases
