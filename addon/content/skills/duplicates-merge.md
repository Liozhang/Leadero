---
id: duplicates-merge
name: Merge Duplicate Items
description: Merge two duplicate items into one. Permanently deletes the secondary item.
category: maintenance
---

**WARNING: This skill is DESTRUCTIVE. The secondary item is permanently deleted.**

Merge two items that represent the same publication. Data is merged as follows:

**Merged FROM secondary TO primary**:
- ✅ Attachments (PDFs, snapshots) → moved to primary
- ✅ Notes → moved to primary
- ✅ Tags → added to primary (automatically deduplicated)
- ✅ Collection memberships → primary added to secondary's collections
- ✅ Relations → merged

**Preserved FROM primary** (secondary's conflicting values are discarded):
- 📌 Title, date, publisher, volume, issue, pages
- 📌 Authors (both sets kept, no conflict)
- 📌 URL, DOI, ISBN, ISSN
- 📌 Custom fields

**Parameters**:
- `primaryItemID`: The item to **keep** (usually the older/more complete entry)
- `secondaryItemID`: The item to **delete** after merging
- `mergeAttachments`: Migrate attachments (default: true)
- `mergeNotes`: Migrate notes (default: true)
- `mergeTags`: Merge tags (default: true)

**Side Effects**:
- ✨ **Creates**: None
- 🔄 **Updates**: Primary item's fields (tags, attachments count, etc.)
- 🗑️ **Deletes**: **Secondary item PERMANENTLY DELETED** (cannot be undone)
- 📎 **Attachments**: Re-parented from secondary to primary
- 🏷️ **Tags**: Added to primary (deduplicated)

**IMPORTANT - MUST CONFIRM WITH USER**:
AI **MUST** show the user:
1. Which two items will be merged (titles + IDs)
2. What will be kept vs. deleted
3. Get explicit confirmation before calling

**Example Dialogue**:
```
User: 合并这些重复项
AI shows: "合并以下两组：
  [A] 标题: 'Attention Is All You Need' (ID: 123, 有 2 个 PDF)
  [B] 标题: 'Attention is all you need' (ID: 456, 有 1 个 PDF)
  将保留 A，B 的附件/标签/笔记将迁移到 A，然后删除 B。确认？"

User: 确认
AI: [calls duplicates-merge]
   primaryItemID: 123
   secondaryItemID: 456
   mergeAttachments: true
   mergeNotes: true
   mergeTags: true

Returns:
{
  "success": true,
  "data": {
    "primaryItemID": 123,
    "message": "Successfully merged item 456 into 123"
  }
}
```

**Atomicity**:
The merge runs inside a database transaction. If any step fails (e.g., attachment move fails), the entire operation rolls back — neither item is modified.

**Cannot Undo**:
There is no `duplicates-unmerge` skill. If you merge incorrectly, you must manually restore from backup.

**Error Cases**:
- primaryItemID === secondaryItemID → error "Cannot merge an item with itself"
- Item not found → error
- Transaction failure → error, no changes made
