---
id: rss-list-items
name: List RSS Feed Items
description: List articles from RSS feeds with optional unread filter and limit.
category: feeds
---

List articles (feed items) from one or all RSS feeds.

**Parameters**:
- `feedKey`: Optional. If provided, only items from that feed. If omitted, all feeds.
- `unreadOnly`: Optional. If true, only return unread articles. Default: false.
- `limit`: Optional. Maximum items to return (default 50, max suggested 200).

**Sorting**: Items are sorted by `dateAdded` descending (newest first).

**Side Effects**:
- ✨ **Creates**: None
- 🔄 **Updates**: None (reading status unchanged)
- 🗑️ **Deletes**: None

**Example Dialogue**:
```
User: 列出所有未读的 RSS 文章
AI: [calls rss-list-items]
   unreadOnly: true
   limit: 30

Returns:
{
  "success": true,
  "data": {
    "total": 12,
    "items": [
      {
        "key": "item-xyz",
        "title": "New paper on computer vision",
        "url": "https://arxiv.org/abs/...",
        "abstract": "We propose a novel approach to...",
        "isRead": false,
        "isTranslated": false,
        "dateAdded": 1699123456789,
        "authors": ["Smith, John", "Doe, Jane"]
      },
      ...
    ]
  }
}

User: 列出 arXiv 订阅的文章
AI: [calls rss-list-items]
   feedKey: "arxiv-cs-cv"
   limit: 20
```

**Note on "Mark as Read"**:
Currently there is no `rss-mark-read` skill. To mark items as read, use Zotero's UI or the item's `isRead` property via a future skill.
