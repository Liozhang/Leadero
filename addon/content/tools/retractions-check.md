---
id: retractions-check
name: Check Item for Retraction
description: Check if a specific item has been retracted by querying the Retraction Watch Database.
category: maintenance
---

Check whether a specific Zotero item has been officially retracted.

**How it works**:
Zotero queries the Retraction Watch Database (local cache) by:
1. **DOI** (exact match) — most reliable
2. **PMID** (PubMed ID) — for biomedical papers
3. **URL** — exact match
4. **Title** — fuzzy match (least reliable)

**Parameters**:
- `itemId`: Zotero item ID to check

**Return**:
```json
{
  "success": true,
  "data": {
    "isRetracted": true/false,
    "reason": "Data falsification",  // if retracted
    "source": "Retraction Watch",    // if retracted
    "itemId": 12345
  }
}
```

**Side Effects**:
- ✨ **Creates**: None
- 🔄 **Updates**: None
- 🗑️ **Deletes**: None

**Example Dialogue**:
```
User: 检查这篇论文是否被撤回
AI: [needs itemId - asks user or gets from context]

User: 检查 ID 为 12345 的论文
AI: [calls retractions-check]
   itemId: 12345

Returns retracted:
{
  "isRetracted": true,
  "reason": "Data falsification",
  "source": "Retraction Watch Database"
}

AI: "这篇论文已被撤回，原因：数据造假（来源：Retraction Watch Database）"

Returns not retracted:
{
  "isRetracted": false
}
```

**Important Notes**:
- Retraction data is cached locally; it's updated automatically by Zotero in the background
- If the retraction database is not yet downloaded, this returns `isRetracted: false` (conservative default)
- A "false" result means "no retraction record found", not "guaranteed not retracted"

**Use Cases**:
- Before citing a paper, verify it hasn't been retracted
- Bulk scanning of library (see `retractions-scan-library`)
- Pre-import check (via `retractions-lookup` by DOI/PMID)
