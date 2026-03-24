# Zotero 8 API 使用分析与改进建议

## 已使用的 Zotero 8 API

### ✅ 核心生命周期
| API | 用途 | 位置 |
|-----|------|------|
| `Zotero.initializationPromise` | 等待初始化 | `hooks.ts:41` |
| `Zotero.unlockPromise` | 等待数据库解锁 | `hooks.ts:42` |
| `Zotero.uiReadyPromise` | 等待 UI 就绪 | `hooks.ts:43` |
| `Zotero.getMainWindows()` | 获取主窗口 | `hooks.ts:131` |

### ✅ Z8 新 UI API
| API | 用途 | 位置 |
|-----|------|------|
| `Zotero.ItemPaneManager.registerSection()` | **Z8 新** 注册条目面板 | `ui.ts:65,84` |
| `Zotero.PreferencePanes.register()` | 偏好设置面板 | `basic.ts:4` |

### ✅ 数据访问
| API | 用途 | 位置 |
|-----|------|------|
| `Zotero.HTTP.request()` | HTTP 请求 | 各 AI Provider |
| `Zotero.DB.queryAsync()` | 数据库查询 | `MemoryStore.ts` |
| `Zotero.DB.executeTransaction()` | 数据库事务 | `MemoryStore.ts:15` |
| `Zotero.Items.get()/getAsync()` | 获取条目 | `registry.ts` |
| `Zotero.Collections.getAsync()` | 获取收藏夹 | `registry.ts:355` |
| `Zotero.Prefs.get()/set()` | 偏好设置 | `prefs.ts`, `logger.ts` |

### ✅ Reader API（部分使用）
| API | 用途 | 位置 |
|-----|------|------|
| `Zotero.Reader.registerEventListener()` | Reader 事件 | `MenuRegistration.ts:9` |

---

## 未充分使用的 Zotero 8 新 API

### 🔲 高优先级（建议实现）

#### 1. `Zotero.MenuManager`（Z8 新 API）
**当前问题**：使用旧方式手动创建 XUL 菜单
**改进**：
```typescript
// src/modules/menu.ts
Zotero.MenuManager.registerMenu({
  id: "zoteroclaw-item-menu",
  popup: {
    id: "zoteroclaw-popup",
    onCommand: (event) => {
      const action = event.target.dataset.action;
      addon.hooks.onShortcuts(action);
    }
  },
  children: [
    {
      id: "ask-claw",
      label: getString("menuitem-ask-claw"),
      data: { action: "askClaw" },
      icon: "chrome://zotero/skin/16/universal/chat.svg"
    },
    // ... 更多菜单项
  ]
});
```

#### 2. `Zotero.ItemTreeManager`（Z8 新 API）
**用途**：在条目标题列表添加自定义列
```typescript
// 显示 AI 分析状态、标签建议等
Zotero.ItemTreeManager.registerColumns({
  dataKey: "zoteroclaw-status",
  label: "AI Status",
  pluginID: addon.data.config.addonID,
  dataProvider: (item, data) => {
    return data[item.id]?.aiStatus || "";
  },
  // 支持单元格渲染
  renderCell: (doc, cell, item) => {
    const status = item.getField("zoteroclaw-status");
    cell.textContent = status || "";
    if (status === "analyzed") {
      cell.classList.add("analyzed");
    }
  }
});
```

#### 3. `Zotero.ContextPane`（Z8 新 API）
**用途**：右侧面板显示 AI 分析结果
```typescript
Zotero.ContextPane.registerSection({
  paneID: "zoteroclaw-analysis",
  pluginID: addon.data.config.addonID,
  header: {
    l10nID: "context-analysis-header",
    icon: "chrome://zotero/skin/16/universal/chat.svg"
  },
  onRender: ({ body, item }) => {
    body.innerHTML = `
      <div class="ai-analysis">
        <h4>摘要</h4>
        <p>${item.getField("abstract")}</p>
        <h4>AI 关键词</h4>
        <div class="tags">${aiKeywords}</div>
        <h4>相关文献</h4>
        <ul>${relatedItems}</ul>
      </div>
    `;
  }
});
```

#### 4. `Zotero.ProgressQueue`（Z8 新 API）
**用途**：长任务进度显示（命令模式执行时）
```typescript
// src/core/command/ExecutionCoordinator.ts
const queue = Zotero.ProgressQueue.add({
  title: "AI 命令执行中",
  totalSteps: plan.steps.length,
  icon: "chrome://zoterero-claw/content/icons/icon.svg"
});

// 在执行步骤时更新
queue.setProgress(curStep, totalSteps);
queue.setText(`步骤 ${curStep}: ${step.description}`);
```

### 🔲 中优先级（可选择性实现）

#### 5. `Zotero.Reader` 更多事件
```typescript
// 当前只用了 renderTextSelectionPopup
// 可添加：
Zotero.Reader.registerEventListener("createAnnotationContextMenu", (event) => {
  const { doc, annotation, popup } = event;
  // 添加 "用 AI 解释此标注" 选项
});

Zotero.Reader.registerEventListener("renderAnnotationPopup", (event) => {
  // 在标注弹窗显示 AI 分析
});
```

#### 6. `Zotero.FilePicker`（Z8 新 API）
```typescript
// 导出功能使用更好的文件选择器
const filePath = await Zotero.FilePicker.save({
  title: "导出 AI 分析报告",
  defaultName: `analysis-${itemID}.md`,
  filters: [
    ["Markdown", "*.md"],
    ["PDF", "*.pdf"]
  ]
});
```

#### 7. `Zotero.Notifier` 更多事件类型
```typescript
// 当前只监听了基本事件
// 可监听标签变化自动更新 AI 分析
Zotero.Notifier.registerObserver({
  notify(event, type, ids, extraData) {
    if (type === "item-tag") {
      // 标签变化时重新分析
    }
    if (type === "item-annotation") {
      // 新增标注时触发分析
    }
  }
}, ["item-tag", "item-annotation"], "zoteroclaw");
```

#### 8. `Zotero.Relations` API
```typescript
// 管理文献间关系（AI 推荐的相关文献）
await Zotero.Relations.add(
  itemID,
  "dc:relation",
  `zotero://items/${relatedItemID}`
);

// 获取 AI 推荐的相关文献
const related = await Zotero.Relations.getByPredicate(
  itemID,
  "zoteroclaw:related"
);
```

### 🔲 低优先级（按需实现）

#### 9. `Zotero.Fulltext` API
```typescript
// 全文搜索功能
const results = await Zotero.Fulltext.findItemsInText(
  itemID,
  "machine learning"
);
```

#### 10. `Zotero.Tags` 更多 API
```typescript
// 获取标签颜色
const tagColors = Zotero.Tags.getColors(itemID);

// 自动分配颜色
Zotero.Tags.setColor(tagName, [red, green, blue]);
```

#### 11. `Zotero.Stats` API
```typescript
// 获取库统计信息
const stats = await Zotero.Stats.getLibraryStats();
// 可用于 AI 分析用户的阅读习惯
```

---

## 实现优先级建议

### 阶段 1：立即可改进（1-2 天）
1. ✅ 使用 `Zotero.MenuManager` 重构菜单注册
2. ✅ 添加 `Zotero.ProgressQueue` 支持长任务进度
3. ✅ 完善 Reader 事件处理

### 阶段 2：功能增强（3-5 天）
4. ✅ 实现 `Zotero.ItemTreeManager` 添加 AI 状态列
5. ✅ 实现 `Zotero.ContextPane` 显示分析结果
6. ✅ 使用 `Zotero.FilePicker` 改进导出功能

### 阶段 3：深度集成（1-2 周）
7. ✅ 添加 `Zotero.Relations` 支持文献关联
8. ✅ 扩展 `Zotero.Notifier` 监听更多事件
9. ✅ 集成 `Zotero.Fulltext` 实现智能搜索

---

## 代码示例

### 完整的 Z8 Menu Manager 实现
```typescript
// src/modules/menuManager.ts
export function registerMenus() {
  // 条目右键菜单
  Zotero.MenuManager.registerMenu({
    id: "zoteroclaw-item-menu",
    popup: {
      id: "zoteroclaw-popup",
      onCommand: handleMenuCommand
    },
    children: [
      {
        type: "separator",
        id: "zoteroclaw-sep"
      },
      {
        type: "menu",
        id: "zoteroclaw-menu",
        label: getString("menuitem-claw-label"),
        image: "chrome://zoteroclaw/content/icons/icon.svg",
        children: [
          {
            id: "ask-claw",
            label: getString("menuitem-ask-claw"),
            data: { action: "askClaw" }
          },
          {
            id: "summarize",
            label: getString("menuitem-summarize"),
            data: { action: "summarize" }
          },
          {
            id: "generate-notes",
            label: getString("menuitem-generate-notes"),
            data: { action: "generateNotes" }
          }
        ]
      }
    ]
  });
}
```

### ContextPane 实现
```typescript
// src/modules/contextPane.ts
export function registerContextPane() {
  Zotero.ContextPane.registerSection({
    paneID: "zoteroclaw-analysis",
    pluginID: addon.data.config.addonID,
    header: {
      l10nID: "context-pane-header",
      icon: "chrome://zotero/skin/16/universal/chat.svg"
    },
    sidenav: {
      l10nID: "context-pane-tooltip",
      icon: "chrome://zotero/skin/20/universal/chat.svg"
    },
    onItemChange: ({ item, setEnabled }) => {
      // 只对有 PDF 的条目启用
      setEnabled(!!item.getPDFAttachments().length);
    },
    onRender: async ({ body, item }) => {
      // 显示 AI 分析结果
      const analysis = await getAIAnalysis(item.id);

      body.innerHTML = `
        <div class="zoteroclaw-analysis">
          ${renderSummary(analysis.summary)}
          ${renderKeywords(analysis.keywords)}
          ${renderRelated(analysis.relatedItems)}
        </div>
      `;
    }
  });
}
```
