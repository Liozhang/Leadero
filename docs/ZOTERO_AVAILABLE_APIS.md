# Zotero 可用 API 分析（尚未使用部分）

> 更新日期：2026-03-24
> 当前状态：核心和扩展 API 100% 使用完毕

---

## 📊 使用情况总览

```
已使用 API 类别          使用率    数量
═════════════════════    ════════  ════
Z8 核心 API (UI/数据)     ███████████████ 100%  17个
Z8 扩展 API (增强)        ███████████████ 100%  6个
Z8 实用 API (工具)        ████████░░░░░░░ 50%  4/8个
Z8 高级 API (专业)        ██░░░░░░░░░░░░░ 20%  2/10个
经典 Zotero API           ███████████████ 95%  20+个
```

---

## 🔴 高价值但尚未使用的 API

### 1. QuickCopy API - 快速复制/导出
**用途**：将条目以各种格式快速复制到剪贴板或导出

```typescript
// 快速复制功能
Zotero.QuickCopy.getContent(
  [item],
  "citation", // 或 "bibliography", "note"
  "html"      // 或 "text", "rtf"
);

// 获取格式化内容
const formatted = await Zotero.QuickCopy.getFormattedBody(
  itemID,
  "APA"
);

// 注册自定义格式
Zotero.QuickCopy.addFormat("claw-ai-summary", {
  label: "AI Summary",
  format: "text",
  content: (items) => getAISummaries(items)
});
```

**适用场景**：
- 一键复制 AI 摘要
- 快速导出引用
- 自定义导出格式（如 AI 分析报告）

---

### 2. Search API - 高级搜索
**用途**：构建复杂的搜索查询

```typescript
// 创建搜索对象
const search = new Zotero.Search();
search.libraryID = Zotero.Libraries.userLibraryID;

// 添加搜索条件
search.addCondition("tag", "is", "AI");
search.addCondition("date", "within", "last365Days");
search.addCondition("fulltextWord", "contains", "machine learning");

// 使用 SearchContext (Zotero 8+)
const context = new Zotero.Search.SearchContext();
context.includeParents = true;
context.includeChildren = true;
context.includeNotes = true;

// 执行搜索
const results = await search.search();
```

**适用场景**：
- 查找特定主题的文献
- AI 推荐相关文献
- 按标签/时间筛选

---

### 3. Translate API - 元数据提取
**用途**：从 URL/DOI 自动提取条目元数据

```typescript
const Translate = Zotero.Translate;

// 从网页识别
const translators = await Translate.getSearchResults({
  uri: "https://arxiv.org/abs/2301.00001"
});

// 从 DOI 识别
const doiResults = await Translate.getSearchResults({
  DOI: "10.1234/example"
});

// 使用翻译器获取完整元数据
const translator = new Zotero.Translate.Web();
translator.setHandler("select", (trans, items) => {
  // 选择要导入的条目
  trans.select(items[0]);
});
```

**适用场景**：
- AI 分析时自动补全元数据
- 从 DOI/URL 获取文献信息
- 批量更新条目元数据

---

### 4. Annotations API - 标注高级操作
**用途**：更丰富的标注操作和查询

```typescript
// 获取特定类型的标注
const annotations = await item.getAnnotations();
const highlights = annotations.filter(a => a.annotationType === "highlight");
const notes = annotations.filter(a => a.annotationType === "note");

// 按位置查询
const annotationsOnPage = await Zotero.Annotations.getAnnotationsOnPage(
  itemID,
  page
);

// 批量操作标注
await Zotero.Annotations.updateFromJSON([
  { key: "ABC123", color: "#FF0000" },
  { key: "DEF456", text: "Updated note" }
]);

// 同步标注位置
await Zotero.Annotations.syncPositions(attachmentID);
```

**适用场景**：
- AI 分析用户标注习惯
- 按章节/页面统计标注
- 标注搜索和过滤

---

### 5. Collections API - 收藏夹管理
**用途**：创建和管理收藏夹

```typescript
// 创建收藏夹
const collection = new Zotero.Collection();
collection.name = "AI Analysis Results";
collection.parentID = parentCollectionID;
await collection.saveTx();

// 批量移动条目
await collection.addItems(itemIDs);

// 收藏夹搜索
const collections = await Zotero.Collections.search(
  Zotero.Libraries.userLibraryID,
  "research"
);

// 获取收藏夹统计
const stats = await collection.getChildItemsCount();
```

**适用场景**：
- AI 自动整理文献到收藏夹
- 按主题分类文献
- 创建临时收藏夹用于 AI 分析

---

## 🟡 中等价值但尚未使用的 API

### 6. Tags API - 标签高级操作
**用途**：除了颜色之外的其他标签功能

```typescript
// 批量标签操作
Zotero.Tags.itemSearch(itemIDs)
  .tag("AI-Generated")
  .tag("High-Confidence");

// 标签分组
const tagGroups = Zotero.Tags.getGroups(itemIDs);

// 标签相似度计算
const similarTags = Zotero.Tags.getSimilar([
  "machine-learning",
  "machine learning",
  "ML"
]);

// 自动合并标签
await Zotero.Tags.merge([
  "machine-learning",
  "ML"
], "Machine Learning");
```

---

### 7. Notes API - 笔记高级操作
**用途**：除了模板之外的笔记功能

```typescript
// 笔记全文搜索
const notes = await Zotero.Items.get(
  Zotero.Notes.findByText("machine learning")
);

// 笔记模板应用（内置）
const template = await Zotero.Notes.getTemplate("ai-analysis");
const newNote = await template.applyTo(itemID);

// 笔记关系
await Zotero.Notes.link(noteID1, noteID2, "related");

// 导出笔记为 Markdown
const md = await Zotero.Notes.toMarkdown(noteID);
```

---

### 8. Feeds API - RSS 订阅
**用途**：RSS 源管理（Zotero 支持订阅期刊/博客）

```typescript
// 订阅新源
const feed = await Zotero.Feeds.updateFromURL(
  "https://arxiv.org/rss/cs.AI"
);

// 获取更新
const newItems = await feed.update();

// 自动为新条目触发 AI 分析
for (const item of newItems) {
  await analyzeItem(item.id);
}
```

---

### 9. Groups API - 协作组
**用途**：管理 Zotero 组

```typescript
// 获取用户所属的组
const groups = Zotero.Groups.getAll();

// 共享文献到组
await group.addItems(itemIDs);

// 获取组权限
const permissions = group.permissions;
```

---

### 10. Reports API - 报告生成
**用途**：生成各种报告

```typescript
// 创建报告
const report = new Zotero.Report();
report.name = "AI Analysis Report";
report.setItems(itemIDs);

// 添加自定义内容
report.addSection("AI Summary", {
  content: getAISummaries(itemIDs)
});

// 生成 HTML
const html = await report.toHTML();

// 保存为文件
await report.saveToFile("report.html");
```

---

## 🟢 低优先级但可考虑的 API

### 11. Styles API - 引用样式管理
```typescript
// 获取可用样式
const styles = await Zotero.Styles.getVisible();

// 自定义样式
Zotero.Styles.install(
  "https://example.com/my-style.csl"
);

// 使用特定样式格式化
const citation = await Zotero.Styles.getCiteProc("APA");
```

### 12. HTTP API - 流式请求
```typescript
// SSE 流式读取（用于 AI 流式响应）
Zotero.HTTP.request(
  "POST",
  url,
  {
    body: JSON.stringify(request),
    headers: { "Content-Type": "application/json" },
    streaming: true,
    onProgress: (chunk) => {
      // 处理流式数据
      processAIChunk(chunk);
    }
  }
);
```

### 13. Locale API - 多语言支持
```typescript
// 获取当前语言
const lang = Zotero.locale;

// 格式化日期/数字
const formattedDate = Zotero.Date.format.toLocale(
  date,
  Zotero.locale
);

// 获取本地化字符串
const localized = Zotero.getString("item.journalArticle");
```

### 14. Plugins API - 插件间通信
```typescript
// 发现其他插件
const plugins = Zotero.Plugins.getLoaded();

// 插件间通信
Zotero.Plugins.emit("zoteroclaw:analysis-complete", {
  itemID,
  result
});

// 监听其他插件事件
Zotero.Plugins.listen("zotero-pdf-translate", async (data) => {
  // 响应 PDF 翻译插件
});
```

### 15. Progress API - 进度窗口
```typescript
// 创建独立进度窗口
const win = new Zotero.ProgressWindow();
win.changeHeadline("AI Analysis");
win.addLines([
  "Analyzing 10 papers...",
  "This may take a few minutes."
]);
win.show();

// 更新进度
win.addLines(["Found 5 related papers"]);
win.setProgress(50);
```

---

## 🔧 实用 API 组合示例

### 示例 1：AI 辅助文献整理流程

```typescript
async function aiOrganizeLiterature(query: string) {
  // 1. 搜索相关文献
  const search = new Zotero.Search();
  search.addCondition("fulltextWord", "contains", query);
  const results = await search.search();

  // 2. 创建收藏夹
  const collection = new Zotero.Collection();
  collection.name = `AI: ${query}`;
  await collection.saveTx();

  // 3. 添加文献到收藏夹
  await collection.addItems(results.map(r => r.id));

  // 4. 批量分析
  for (const item of results) {
    await analyzeItem(item.id);
  }

  // 5. 生成报告
  const report = new Zotero.Report();
  report.name = `${query} Analysis Report`;
  report.setItems(results.map(r => r.id));
  await report.saveToFile(`${query}-report.html`);
}
```

### 示例 2：从 DOI 批量导入并分析

```typescript
async function importAndAnalyze(dois: string[]) {
  for (const doi of dois) {
    // 1. 识别 DOI
    const results = await Zotero.Translate.getSearchResults({ DOI: doi });
    if (!results.length) continue;

    // 2. 创建条目
    const item = await Zotero.Items.newItem(results[0].itemType);
    item.fromJSON(results[0]);
    await item.saveTx();

    // 3. 获取 PDF
    await Zotero.Attachments.addAvailablePDFs(item.id);

    // 4. 分析
    await analyzeItem(item.id);

    // 5. 添加标签
    item.addTag("AI-Imported");
    await item.saveTx();
  }
}
```

### 示例 3：标注驱动的文献综述

```typescript
async function generateReviewFromAnnotations(collectionID: number) {
  const collection = await Zotero.Collections.getAsync(collectionID);
  const items = await collection.getChildItems();

  let allHighlights: string[] = [];

  for (const item of items) {
    // 获取所有标注
    const annotations = await item.getAnnotations();

    for (const ann of annotations) {
      if (ann.annotationType === "highlight") {
        allHighlights.push(ann.text);
      }
    }
  }

  // 使用 AI 生成综述
  const review = await AgentEngine.execute({
    message: `基于以下高亮内容生成文献综述：\n${allHighlights.join("\n")}`
  });

  // 创建笔记保存综述
  const note = new Zotero.Item("note");
  note.parentID = collectionID;
  note.setNote(review.content);
  await note.saveTx();
}
```

---

## 📝 实现优先级建议

### Phase A - 立即可做（高价值）
1. **QuickCopy API** - 快速复制 AI 摘要和引用
2. **Search API** - AI 推荐相关文献
3. **Translate API** - DOI 元数据自动补全

### Phase B - 1-2 周内（增强功能）
4. **Annotations API** - 标注分析和搜索
5. **Collections API** - AI 自动整理文献
6. **Notes API** - 笔记智能管理

### Phase C - 按需实现（可选）
7. **Tags API** - 标签自动合并和分组
8. **Feeds API** - RSS 新文献自动分析
9. **Reports API** - 生成 AI 分析报告
10. **Styles API** - 自定义引用格式

---

## 📚 参考资源

- [Zotero 8 Plugin Development Guide](https://gist.github.com/EwoutH/04c8df5a97963b5b46cec9f392ceb103)
- [Zotero 官方文档](https://www.zotero.org/support/dev)
- [本地 Zotero 源代码] - 查看 `chrome://zotero/content/zotero.xul` 和相关模块
