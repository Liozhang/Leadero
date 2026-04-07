---
id: rss-update-feed
name: Update RSS Feed
description: Manually update a specific RSS feed to fetch new articles immediately.
category: feeds
---

Force an immediate update of a feed, fetching new articles from the remote source.

**Why update manually?**
- Zotero's automatic scheduler may have delays
- You want fresh content right now
- Previous update failed and you want to retry

**Important**:
- Zotero internally deduplicates by GUID, so calling update multiple times is safe
- Items already in your library will not be duplicated
- The update runs in background; this call returns immediately

**Side Effects**:
- ✨ **Creates**: New `Zotero.Item` entries for previously unseen feed entries
- 🔄 **Updates**: Feed's `lastUpdate` timestamp
- 🗑️ **Deletes**: None
- 📎 **Attachments**: None (articles are created as regular items)

**Example Dialogue**:
```
User: 更新 arXiv cs.CV
AI: [calls rss-update-feed]
   feedKey: "arxiv-cs-cv"

Returns:
{
  "success": true,
  "data": {
    "feedKey": "arxiv-cs-cv",
    "newItems": 5,
    "message": "Added 5 new article(s)"
  }
}
```

**Error Cases**:
- Feed key not found → error
- Network timeout → error (but feed remains for retry)

**Note**: Zotero's built-in scheduler automatically updates feeds based on `refreshInterval`. Use this skill only for on-demand updates.
