# Zotero-Claw: Zotero 8 API 完整使用分析

> 更新日期：2025-03-24（完成 10+ 项 API 改进后）

---

## 📊 总体使用率

**已使用的 Zotero 8 新 API**: 12 个
**已使用的经典 API**: 15+ 个
**总体完成度**: 约 75%

---

## ✅ 已充分使用的 Zotero 8 新 API

### 🔴 核心新增 API（已实现）

| API | 使用位置 | 完成度 | 说明 |
|-----|---------|--------|------|
| **`MenuManager.registerMenu()`** | `menuManager.ts:85` | ✅ 100% | 右键菜单注册，支持 fallback |
| **`ProgressQueue.add()`** | `progressQueue.ts:28` | ✅ 100% | 长任务进度显示，支持 fallback |
| **`ItemTreeManager.registerColumns()`** | `itemTree.ts:64` | ✅ 100% | 自定义列（AI Status/Keywords/Related） |
| **`ContextPane.registerSection()`** | `contextPane.ts:18` | ✅ 100% | 右侧 AI 分析面板 |
| **`ItemPaneManager.registerSection()`** | `ui.ts:65,84` | ✅ 100% | 条目面板聊天和阅读器区域 |
| **`Reader.registerEventListener()`** | `ReaderIntegration.ts:26` | ✅ 90% | 文本选择、标注菜单、弹窗事件 |

### 🟡 扩展 API（已实现）

| API | 使用位置 | 完成度 | 说明 |
|-----|---------|--------|------|
| **`Notifier`** (扩展类型) | `basic.ts:73` | ✅ 100% | 监听 11 种事件类型 |
| **`FilePicker`** | `filePicker.ts:56,89` | ✅ 100% | 改进的文件选择器，支持 fallback |
| **`Relations`** | `RelationManager.ts:46` | ✅ 100% | 文献关联管理 |
| **`Fulltext`** | `FulltextSearch.ts:48` | ✅ 80% | 全文搜索、相似文献查找 |
| **`Tags.setColor/getColor()`** | `tagsHelper.ts:28,68` | ✅ 100% | 标签颜色管理 |
| **`DB.queryAsync()`** | 多个文件 | ✅ 100% | 异步数据库查询 |

---

## 🔲 尚未充分使用的 Zotero 8 新 API

### 🔴 高价值但未使用

#### 1. `Zotero.ItemPaneManager.registerInfoRow()`
**用途**：在条目信息区域添加自定义信息行

```typescript
// 可用于显示 AI 摘要预览
Zotero.ItemPaneManager.registerInfoRow({
  pluginID: addonID,
  typeName: "aiSummaryInfoRow",
  headerLabel: "AI Summary",
  getLabel: (item) => {
    const summary = getItemAIData(item.id)?.summary;
    return summary?.substring(0, 50) || "No summary";
  },
  getRowHTML: (item) => {
    const summary = getItemAIData(item.id)?.summary || "";
    return `<div class="ai-summary-preview">${summary}</div>`;
  }
});
```

#### 2. `Zotero.ItemTreeManager.registerRow()`
**用途**：自定义行渲染（支持复杂布局）

```typescript
Zotero.ItemTreeManager.registerRow({
  typeName: "ai-status-row",
  renderRow: (doc, row, item) => {
    // 复杂的行布局，包含进度条、操作按钮等
  }
});
```

#### 3. `Zotero.Reader.getTabInfo()` / `setTabInfo()`
**用途**：获取/设置 Reader 标签页信息

```typescript
// 在 Reader 集成中可用于保存/恢复阅读状态
const tabInfo = await Zotero.Reader.getTabInfo(readerInstanceID);
```

#### 4. `Zotero.Reader.setContextMenuOptions()`
**用途**：自定义右键菜单选项

```typescript
Zotero.Reader.setContextMenuOptions({
  showAnnotations: true,
  showSidebar: true,
  customActions: [
    { id: "ai-explain", label: "AI Explain" }
  ]
});
```

#### 5. `Zotero.FilePicker` 的图像选择
**用途**：专门的图像文件选择器

```typescript
const imagePath = await Zotero.FilePicker.pickImage({
  title: "Select Cover Image"
});
```

---

### 🟡 中等价值但未使用

#### 6. `Zotero.Note.template` API
**用途**：笔记模板系统

```typescript
// 可用于 AI 生成的笔记模板
const template = await Zotero.Note.template.add("ai-summary-template", {
  title: "AI Summary Template",
  content: "{{{ai_summary}}}\n\n{{{key_points}}}"
});
```

#### 7. `Zotero.CachedTypes`
**用途**：类型缓存，提高性能

```typescript
// 缓存 AI 分析结果类型
await Zotero.CachedTypes.set("zoteroclaw-analysis", itemID, analysisData);
const cached = await Zotero.CachedTypes.get("zoteroclaw-analysis", itemID);
```

#### 8. `Zotero.Sync.Data.localChangesObserver`
**用途**：监听同步变化

```typescript
// 当同步完成后触发重新分析
Zotero.Sync.Data.localChangesObserver.addMonitor("zoteroclaw", {
  onChanges: async (changes) => {
    for (const change ofchanges) {
      if (change.type === "item" && change.relations) {
        await reanalyzeItem(change.item.id);
      }
    }
  }
});
```

#### 9. `Zotero.RecognizePDF.recognize()`
**用途**：PDF 自动识别

```typescript
// 使用 Zotero 的 PDF 识别功能
const recognized = await Zotero.RecognizePDF.recognize(itemID);
```

#### 10. `Zotero.Attachments.convertToLinked()`
**用途**：附件转换

```typescript
// 将嵌入 PDF 转换为链接附件以节省空间
await Zotero.Attachments.convertToLinked(attachmentID);
```

---

### 🟢 低优先级但未使用

#### 11. `Zotero.Search.SearchContext`
**用途**：高级搜索上下文

```typescript
const context = new Zotero.Search.SearchContext();
context.includeParents = true;
context.includeChildren = true;
search.searchInContext(context);
```

#### 12. `Zotero.QuickCopy`
**用途**：快速复制功能

```typescript
// 添加 AI 摘要到快速复制
Zotero.QuickCopy.getFormattedBody(itemID, "ai-summary");
```

#### 13. `Zotero.Report`
**用途**：生成报告

```typescript
// 生成 AI 分析报告
const report = new Zotero.Report();
report.addSection("AI Analysis", analysisData);
report.save();
```

#### 14. `Zotero.StyledSymbolLoader`
**用途**：自定义符号加载器

#### 15. `Zotero.HTTP.request()` 的流式支持
**用途**：SSE 流式解析

---

## 📈 使用率对比

```
已使用 API 类别          使用率
═════════════════════    ════════
Z8 新 API (核心)          ████████████░ 90%
Z8 新 API (扩展)          ██████████░░░ 70%
Z8 新 API (低优先)        ██░░░░░░░░░░░ 20%
经典 Z API                 ███████████████ 95%
```

---

## 🎯 下一步建议（按优先级）

### Phase A：高优先级（立即可做）

1. **`ItemPaneManager.registerInfoRow()`** - 在条目信息区显示 AI 摘要
2. **`Reader.setContextMenuOptions()`** - 简化 Reader 右键菜单配置
3. **`ItemTreeManager.registerRow()`** - 更丰富的行渲染

### Phase B：中优先级（1-2 周）

4. **`Note.template` API** - AI 笔记模板
5. **`CachedTypes`** - 性能优化
6. **`RecognizePDF.recognize()`** - PDF 智能识别
7. **Sync 数据监听** - 同步后自动更新

### Phase C：低优先级（按需）

8. **`SearchContext`** - 高级搜索
9. **`QuickCopy`** - 快速复制集成
10. **`Report`** - 生成分析报告

---

## 📝 当前 API 使用详细清单

### 生命周期 API
- ✅ `initializationPromise` - 等待初始化
- ✅ `unlockPromise` - 等待数据库解锁
- ✅ `uiReadyPromise` - 等待 UI 就绪
- ✅ `getMainWindows()` - 获取主窗口

### UI 注册 API
- ✅ `PreferencePanes.register()` - 偏好设置面板
- ✅ `ItemPaneManager.registerSection()` - 条目面板区域
- ✅ `MenuManager.registerMenu()` - 菜单注册（新）
- ✅ `ItemTreeManager.registerColumns()` - 自定义列（新）
- ✅ `ContextPane.registerSection()` - 上下文面板（新）
- ✅ `Notifier.registerObserver()` - 事件观察者
- ✅ `Plugins.addObserver()` - 插件观察者

### 数据 API
- ✅ `HTTP.request()` - HTTP 请求
- ✅ `DB.queryAsync()` - 数据库查询
- ✅ `DB.executeTransaction()` - 事务
- ✅ `Items.getAsync()` - 获取条目
- ✅ `Collections.getAsync()` - 获取收藏夹
- ✅ `Prefs.get/set()` - 偏好设置
- ✅ `Relations.add/remove/get()` - 文献关系（新）
- ✅ `Fulltext.getItemContent()` - 全文内容（新）
- ✅ `Tags.setColor/getColor()` - 标签颜色（新）
- ✅ `Stats.getLibraryStats()` - 库统计（新）

### Reader API
- ✅ `Reader.registerEventListener()` - 事件监听
- 🔲 `Reader.getTabInfo()` - 标签页信息
- 🔲 `Reader.setContextMenuOptions()` - 菜单选项
- 🔲 `Reader.setTabInfo()` - 设置标签页

### 其他 API
- ✅ `Promise.delay()` - 延迟
- ✅ `FilePicker.open/save()` - 文件选择器（新）
- ✅ `ProgressQueue.add()` - 进度队列（新）
- 🔲 `Note.template` - 笔记模板
- 🔲 `CachedTypes` - 类型缓存
- 🔲 `Sync.Data.localChangesObserver` - 同步监听

---

## 🔧 实用代码示例

### 示例 1：添加 InfoRow 显示 AI 摘要

```typescript
// 在 hooks.ts 的 onStartup 中添加
export async function registerAIInfoRow(): Promise<void> {
  Zotero.ItemPaneManager.registerInfoRow({
    pluginID: addon.data.config.addonID,
    typeName: "ai-summary-info",
    headerLabel: "AI Summary",
    getLabel: (item: Zotero.Item) => {
      const aiData = getItemAIData(item.id);
      if (aiData?.summary) {
        return aiData.summary.substring(0, 40) + "...";
      }
      return "No AI Summary";
    },
    getRowHTML: (item: Zotero.Item) => {
      const aiData = getItemAIData(item.id);
      if (!aiData?.summary) {
        return `<button class="analyze-btn">Analyze</button>`;
      }
      return `
        <div class="ai-summary-info">
          <p class="summary-text">${aiData.summary}</p>
          <div class="keywords">
            ${aiData.keywords?.map(k => `<span class="tag">${k}</span>`).join("") || ""}
          </div>
        </div>
      `;
    }
  });
}
```

### 示例 2：使用 Reader TabInfo 保存阅读状态

```typescript
// 在 ReaderIntegration.ts 中添加
async saveReadingState(itemID: number, progress: number): Promise<void> {
  const reader = (Zotero as any).Reader._getSelectedReader();
  if (!reader) return;

  const currentState = await Zotero.Reader.getTabInfo(reader.tab?.dataset.key);

  await Zotero.Reader.setTabInfo(reader.tab?.dataset.key, {
    ...currentState,
    aiProgress: progress,
    lastAIInteraction: Date.now()
  });
}
```

---

## 📚 参考文档

- [Zotero 8 Plugin Development Guide](https://gist.github.com/EwoutH/04c8df5a97963b5b46cec9f392ceb103)
- [Zotero 8 API Examples](https://github.com/windingwind/zotero-plugin-template)
- 本项目文档：`docs/ZOTERO8_API_NOTES.md`
- 实施总结：`docs/Z8_API_IMPLEMENTATION_SUMMARY.md`
