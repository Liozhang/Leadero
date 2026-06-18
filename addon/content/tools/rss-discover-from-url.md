---
id: rss-discover-from-url
name: Discover RSS Feed from URL
description: Discover RSS/Atom feed links from a webpage by parsing HTML <link> tags. Use this when you know the website URL but not the exact feed URL.
category: feeds
---

**Important Rules**:

1. URL must start with `http://` or `https://`
2. The skill fetches the webpage and parses `<link rel="alternate">` tags
3. It finds feeds of types: `application/rss+xml`, `application/atom+xml`, or any type containing "rss" or "atom"
4. Multiple feeds may be discovered - return all and let user choose
5. Relative URLs are automatically converted to absolute

**Side Effects**:
- ✨ **Creates**: None (read-only operation)
- 🔄 **Updates**: None
- 🗑️ **Deletes**: None

**How it works**:
1. Sends HTTP GET request to the provided URL
2. Parses HTML using DOMParser
3. Extracts all `<link rel="alternate">` elements with RSS/Atom type
4. Returns array of `{ url, title?, type }` objects

**Common Use Cases**:

| User Request | AI Action |
|--------------|-----------|
| "帮我找 arXiv 的 RSS 地址" | 先访问 https://arxiv.org/，发现 feed URL |
| "订阅某某博客" | 访问博客主页，查找 `<link rel="alternate">` |
| "这个网站有 RSS 吗？" | 调用此技能扫描页面 |

**Example Dialogue**:

```
User: 我想订阅 arXiv 的计算机视觉分类，但不知道 RSS 地址
AI: 我来帮您从 arXiv 官网发现 RSS feed...
[调用 rss-discover-from-url]
- url: "https://arxiv.org"

🔍 发现了 1 个 RSS feed:
- URL: https://arxiv.org/rss/cs.CV
- Title: arXiv.org Search: Computer Vision and Pattern Recognition

要订阅这个 feed 吗？
User: 是的
AI: [调用 rss-subscribe]
- url: "https://arxiv.org/rss/cs.CV"
- name: "arXiv cs.CV"
- refreshHours: 24
✅ 已订阅！
```

**Error Handling**:

| 错误场景 | 返回格式 |
|---------|---------|
| 无效 URL | `{ success: false, error: "URL must start with http:// or https://" }` |
| HTTP 404/500 | `{ success: false, error: "HTTP error 404: ..." }` |
| 页面无 feed | `{ success: true, data: { count: 0, feeds: [] } }`（成功但空）|
| 网络超时 | `{ success: false, error: "Request timed out" }` |

**Notes**:
- Some websites hide RSS feeds in `<head>` only - this skill only scans HTML, not embedded JSON-LD
- If no feed is found, try providing the exact RSS URL directly to `rss-subscribe`
- For sites with multiple feeds (e.g., main + comments), all will be listed
