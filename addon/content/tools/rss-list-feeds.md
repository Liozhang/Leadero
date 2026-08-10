---
id: rss-list-feeds
name: List RSS Subscriptions
description: List all RSS feed subscriptions with item counts and last update info.
category: feeds
---

List all RSS feed subscriptions with summary statistics.

**What it returns**:
For each feed:
- `key`: Feed identifier (for update/delete operations)
- `name`: Display name
- `url`: Feed URL
- `itemCount`: Total number of articles collected
- `unreadCount`: Number of unread articles
- `lastUpdate`: Timestamp of last successful update (or null)
- `lastError`: Error message if last update failed (or null)

**Side Effects**:
- ✨ **Creates**: None
- 🔄 **Updates**: None
- 🗑️ **Deletes**: None

**Example Dialogue**:
```
User: 我有哪些 RSS 订阅？
AI: [calls rss-list-feeds]

Returns:
{
  "count": 3,
  "feeds": [
    {
      "key": "arxiv-cs-cv",
      "name": "arXiv cs.CV",
      "url": "http://export.arxiv.org/rss/cs.CV",
      "itemCount": 150,
      "unreadCount": 12,
      "lastUpdate": 1699123456789,
      "lastError": null
    },
    ...
  ]
}
```

**Usage Notes**:
- Feed keys from this list are used with `rss-update-feed` and other operations
- `unreadCount` helps identify feeds with pending reading
