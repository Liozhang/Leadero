---
id: rss-subscribe
name: Subscribe to RSS Feed
description: Subscribe to a new RSS/Atom feed. New articles will be automatically added to your Zotero library.
category: feeds
---

Subscribe to a new RSS/Atom feed. The system will immediately fetch the feed and add any new articles as Zotero items.

**Important Rules**:
1. URL must start with `http://` or `https://`
2. If no name is provided, use the domain from the URL as the default name
3. `refreshHours` recommendations:
   - High-frequency news: 1-6 hours
   - Academic journals: 24 hours (default)
   - Low-frequency blogs: 168 hours (1 week)
4. Duplicate subscription returns an error - do not subscribe twice
5. After successful subscription, the feed key is returned for future operations

**Side Effects**:
- ✨ **Creates**: New `Zotero.Feed` entry in database
- 🔄 **Updates**: None (feed metadata only)
- 🗑️ **Deletes**: None
- 📎 **Attachments**: None (articles added on update, not at subscribe time)

**Example Dialogue**:
```
User: 订阅 arXiv 的 cs.CV 分类
AI: [calls rss-subscribe]
   url: "http://export.arxiv.org/rss/cs.CV"
   name: "arXiv cs.CV"
   refreshHours: 24

User: 订阅我的博客
AI: [calls rss-subscribe]
   url: "https://myblog.com/feed"
   name: "My Blog" (optional, extracted from URL if omitted)
```

**Error Handling**:
- If URL already exists → return error with existing feed name and key
- If URL invalid → return "Feed URL must start with http:// or https://"
- If refreshHours out of range → return error

**Return Format**:
```json
{
  "success": true,
  "data": {
    "message": "Subscribed to feed \"arXiv cs.CV\"",
    "feed": {
      "key": "abc123def",
      "name": "arXiv cs.CV",
      "url": "http://export.arxiv.org/rss/cs.CV",
      "refreshInterval": 24
    }
  }
}
```
