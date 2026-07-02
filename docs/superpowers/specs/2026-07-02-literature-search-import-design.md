# 文献搜索导入页面设计

**日期**：2026-07-02
**状态**：Approved
**作者**：Claude（brainstorming 协作产出）

---

## 1. 背景与目标

### 1.1 现状

Leadero 已有两套文献获取能力，但都存在使用门槛：

| 能力 | 入口 | 局限 |
|---|---|---|
| `search-online-papers` 工具 | 聊天对话中调用 | 需用户主动在聊天中描述需求 |
| `import-article` 工具 | 同上 | 同上，需 Agent 路由 |
| Semantic Search 窗口 | Tools → Leadero → 语义搜索 | 仅搜索本地文库（需先构建索引） |

用户缺少一个**直接可见、即时搜索、一键导入**的独立页面入口。

### 1.2 目标

提供一个独立的文献搜索导入窗口，让用户：
1. 输入关键词/DOI，聚合搜索 10+ 学术数据库
2. 浏览结构化结果列表（标题、作者、期刊、年份、引用数、PDF 状态）
3. 勾选感兴趣的结果，批量导入 Zotero 库

### 1.3 非目标

- ❌ Agent 对话功能（纯搜索驱动，不含聊天）
- ❌ 本地文库语义搜索（那是 Semantic Search 窗口的职责）
- ❌ 设置面板
- ❌ 拖拽文件导入

---

## 2. 总体架构

### 2.1 技术栈

遵循 Leadero 现有 Dashboard 窗口模式：

```
Tools → Leadero → Search Literature
  → WindowManager.openSearchLiterature()
    → openDialog() → XUL window (.xhtml + .js)
      → <iframe> → React HTML (literature-search.html)
        → LiteratureSearchDashboard (React component)
          ↔ LiteratureSearchBridge (BaseWindowBridge 子类)
            → 调用已有 search-online-papers + import-article 逻辑
```

### 2.2 复用关系

**不重新实现任何搜索或导入逻辑**，直接复用：

| 现有模块 | 复用方式 |
|---|---|
| `src/core/tool/builtin/handlers/academic-search/index.ts` | `callSearchAPI()` 聚合搜索 |
| `src/core/tool/builtin/handlers/academic-search/index.ts` | `deduplicateArticles()` DOI 去重 |
| `src/core/tool/builtin/handlers/academic-search/MetadataExtractor.ts` | 元数据提取 + Zotero item 创建 |
| `src/bridge/LeaderoAPI.ts` | Bridge API 注册 |
| `src/react/utils/bridge.ts` | `bridgeRequest` / `semanticRequest` 模式 |

---

## 3. 页面交互设计

### 3.1 核心用户场景

"我想找某篇论文/某个主题的文献，搜索后看到结果，选中有用的直接导入 Zotero"

### 3.2 页面状态

| 状态 | 用户看到什么 | 触发条件 |
|---|---|---|
| **初始态** | 搜索框 + 数据库选择 + 高级筛选折叠区 | 刚打开页面 |
| **搜索中** | 搜索框 + 聚合进度指示器 | 点击搜索后 |
| **结果态** | 搜索框 + 结果列表卡片 + 批量导入按钮 | 搜索完成 |
| **导入反馈** | 搜索框 + 结果列表 + 导入状态提示 | 点击导入后 |

### 3.3 页面布局

```
┌──────────────────────────────────────────────────────┐
│  🔍 搜索框（Enter 提交）          [搜索] [清除]       │
│  ──────────────────────────────────────────────────  │
│  ▸ 高级筛选（折叠）                                   │
│    年份: [____] - [____]  来源: [多选下拉]            │
│    排序: [相关度 ▾]  结果数: [20 ▾]                   │
│  ──────────────────────────────────────────────────  │
│  搜索结果 (24)              [全选] [导入选中 (3)]     │
│  ──────────────────────────────────────────────────  │
│  ┌────────────────────────────────────────────────┐ │
│  │ ☐  **论文标题 — 粗体, 主题色**                  │ │
│  │    作者 A, 作者 B — 次要文字色                  │ │
│  │    📄 Journal Name, 2024 — 辅助色              │ │
│  │    DOI: 10.xxx  [引用 42]                       │ │
│  │    🟢 PDF可用  🟠 开放获取                       │ │
│  │                               [导入]            │ │
│  └────────────────────────────────────────────────┘ │
│  ┌────────────────────────────────────────────────┐ │
│  │ ☐  另一篇论文标题...                             │ │
│  └────────────────────────────────────────────────┘ │
│  ──────────────────────────────────────────────────  │
│  已导入: 3  最后搜索: "GNN survey"                   │
└──────────────────────────────────────────────────────┘
```

---

## 4. 结果卡片设计

### 4.1 视觉规格（使用现有 design tokens）

每张卡片复用 `leadero-cards.css` 的 `.leadero-card` 模式：

| 元素 | Token | 值 |
|---|---|---|
| 卡片背景 | `--fill-primary` | 跟随主题 |
| 标题文字 | `--accent-blue` | `#2ea8e5` |
| 作者/元数据 | `--fill-secondary` | 次要文字色 |
| 期刊/年份 | `--text-xs` + `--opacity-secondary` | 辅助信息 |
| PDF 标签 | `--tag-green-primary` | `#22c55ee5` |
| OA 标签 | `--tag-blue-primary` | `--accent-blue` |
| 卡片阴影 | `--shadow-sm` | `0 1px 6px rgba(0,0,0,0.06)` |
| 卡片圆角 | `--radius-md` | `6px` |
| 间距 | `--space-3` / `--space-4` | `12px` / `16px` |

### 4.2 卡片字段映射

| 字段 | 来源 | 显示规则 |
|---|---|---|
| 标题 | `article.title` | 粗体，截断到 120 字符 |
| 作者 | `article.authors` | 最多显示 3 位，超则 "+N more" |
| 期刊 | `article.journal` | 斜体 |
| 年份 | `article.year` | 括号标注 |
| DOI | `article.doi` | 完整显示，可点击跳转 |
| 引用数 | `article.citationCount` | 有则显示 |
| PDF 链接 | `article.pdfUrl` | 绿色标签 "PDF" |
| 开放获取 | `article.isOpenAccess` | 蓝色标签 "OA" |
| 摘要 | `article.abstract` | 可选折叠预览（100 字符） |

### 4.3 卡片交互

- 勾选框 → 选中/取消选中（支持跨页累积）
- 单卡 [导入] 按钮 → 立即导入单篇
- 顶部 [导入选中] → 批量导入已勾选
- 导入中 → 按钮显示 spinner + "导入中..."
- 导入完成 → 卡片显示 "✓ 已导入" 状态色
- 导入失败 → 红色提示 + 错误信息

---

## 5. Bridge API 设计

### 5.1 请求协议

```typescript
// 请求格式（与 BaseWindowBridge 一致）
{ type: 'leadero-req', id, method, payload }
// 响应格式
{ type: 'leadero-res', id, payload: { success, data?, error? } }
// 通知格式
{ type: 'leadero-notify', event, payload }
```

### 5.2 方法列表

| 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `literature.search` | `{ query, year?, sources?, maxResults?, sort?, author?, journal? }` | `SearchResult[]` | 聚合搜索 |
| `literature.import` | `{ identifiers: string[], type?: string }` | `ImportResult[]` | 单篇/批量导入 |
| `locale.getString` | `{ key, args? }` | `string` | 复用现有 |
| `locale.getAll` | `{}` | `Record<string,string>` | 复用现有 |

### 5.3 搜索参数映射

| UI 参数 | Bridge payload | 底层调用 |
|---|---|---|
| 搜索关键词 | `query` | `callSearchAPI(query, ...)` |
| 年份范围 | `year` (string, 如 "2022-2024") | 传入各 source |
| 来源选择 | `sources[]` | 传入 `callSearchAPI` |
| 结果数量 | `maxResults` (1-50, 默认 20) | 去重后截断 |
| 排序 | `sort` ("relevance" / "published" / "cited") | 传入 OpenAlex / CrossRef |
| 作者筛选 | `author` | 传入 CrossRef / OpenAlex / Semantic Scholar |
| 期刊筛选 | `journal` | 传入 CrossRef / OpenAlex |

### 5.4 ImportResult 格式

```typescript
interface ImportResult {
  success: boolean;
  itemId?: number;
  title: string;
  error?: string;
  imported: boolean;
}
```

---

## 6. 文件清单

### 6.1 新建文件

| 文件 | 说明 |
|---|---|
| `src/ui/literature-search/LiteratureSearchWindowManager.ts` | 单例管理器，遵循 Brain/Semantic 模式 |
| `src/ui/literature-search/LiteratureSearchWindowBridge.ts` | 扩展 BaseWindowBridge，实现 search + import |
| `addon/content/literature-search/literatureSearchWindow.xhtml` | XUL 窗口定义 |
| `addon/content/literature-search/literatureSearchWindow.js` | 窗口初始化 + iframe 创建 + 主题变量注入 |
| `addon/content/literature-search/literature-search.html` | iframe HTML 入口 |
| `src/react/components/LiteratureSearch/LiteratureSearchDashboard.tsx` | React 主组件 |
| `src/react/components/LiteratureSearch/types.ts` | 类型定义 |
| `addon/content/chat/react/leadero-literature-search.css` | 样式 |

### 6.2 修改文件

| 文件 | 改动 |
|---|---|
| `src/modules/menuManager.ts` | Tools 菜单添加 `search-literature` 项 |
| `src/shortcuts/window.ts` | 添加 `openSearchLiterature` handler |
| `src/react/index.tsx` | 注册 `leadero-literature-search-init` 消息 → mount LiteratureSearchDashboard |
| `src/bridge/LeaderoAPI.ts` | 添加 `literature` 命名空间（search + import） |
| `addon/locale/zh-CN/addon.ftl` | 新增 locale 字符串 |
| `addon/locale/en-US/addon.ftl` | 新增 locale 字符串 |
| `typings/i10n.d.ts` | 新增 key 类型定义 |
| `src/locale-keys.generated.ts` | 重新生成 |

---

## 7. 实施阶段

### 阶段 1：基础设施（XUL 窗口 + Bridge + 管理器）

| 步骤 | 文件 | 内容 |
|---|---|---|
| 1.1 | `menuManager.ts` + `shortcuts/window.ts` | 菜单项 + 快捷键 handler |
| 1.2 | `LiteratureSearchWindowManager.ts` | 单例，openDialog + nsIWindowMediator focus 保护 + unload 清理 |
| 1.3 | `literatureSearchWindow.xhtml` | XUL 窗口定义，`windowtype="leadero:literature"` |
| 1.4 | `literatureSearchWindow.js` | 窗口初始化，iframe 创建，主题变量注入，onUnload destroy |
| 1.5 | `literature-search.html` | iframe 入口，加载 reactBundle.js |
| 1.6 | `LiteratureSearchWindowBridge.ts` | BaseWindowBridge 子类，实现 `literature.search` + `literature.import` |
| 1.7 | `LeaderoAPI.ts` | 注册 `literature` 命名空间 |
| 1.8 | `src/react/index.tsx` | 注册 `leadero-literature-search-init` |
| **验证** | — | `npx tsc --noEmit` 通过，打开窗口能正常显示 |

### 阶段 2：React UI（搜索 + 结果展示）

| 步骤 | 文件 | 内容 |
|---|---|---|
| 2.1 | `types.ts` | SearchResult、ImportResult 等类型定义 |
| 2.2 | `LiteratureSearchDashboard.tsx` | 主组件：搜索表单 + 结果列表 + 导入逻辑 |
| 2.3 | `leadero-literature-search.css` | 样式：搜索框、筛选区、结果卡片 |
| **验证** | — | 搜索能返回结果，卡片正确渲染，设计 token 生效 |

### 阶段 3：i18n + 完善

| 步骤 | 文件 | 内容 |
|---|---|---|
| 3.1 | `addon.ftl` (zh-CN + en-US) | 所有 UI 字符串 |
| 3.2 | `i10n.d.ts` + `locale-keys.generated.ts` | 类型同步 |
| 3.3 | 导入确认弹窗 + 错误处理 + 空状态 | 完善 UX |
| **验证** | — | 中英文切换正常，无裸 id |

---

## 8. 代码模式约定

### 8.1 WindowManager 模式（与 Semantic 一致）

```typescript
class LiteratureSearchWindowManager {
  private searchWin: Window | null = null;
  private bridge: LiteratureSearchWindowBridge | null = null;

  async openSearchLiterature(): Promise<void> {
    // 1. nsIWindowMediator focus 保护
    // 2. 唯一 name: leadero-literature-search-window-${Date.now()}
    // 3. bridge.initialize(win) 同步
    // 4. unload listener + target 检查
  }
}
```

### 8.2 Bridge 模式（与 Semantic 一致）

```typescript
class LiteratureSearchWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'literatureSearchBridge');
  }

  protected async handleRequest(method, payload, id, source): Promise<void> {
    switch (method) {
      case 'literature.search': /* 调用 callSearchAPI */ break;
      case 'literature.import':  /* 调用 importArticle */ break;
      case 'locale.getString':   /* 复用现有 */ break;
      case 'locale.getAll':      /* 复用现有 */ break;
      default: error = `Unknown method: ${method}`;
    }
    this.sendResponse(id, result, error, source);
  }
}
```

### 8.3 XUL JS 模式（与 Semantic 一致）

```javascript
// 1. injectThemeVars — Zotero theme CSS 变量注入 iframe
// 2. createSemanticIframe → createLiteratureSearchIframe
// 3. init retry loop (50ms, max 5s)
// 4. 10s fallback error display
// 5. onIframeMessage → bridge.handleIframeMessage
// 6. onUnload → destroy bridge + clear timers
```

### 8.4 React 入口模式（与 Semantic 一致）

```typescript
// src/react/index.tsx onInit handler:
if (e.data?.type === 'leadero-literature-search-init') {
  mountDashboard(root, store, cleanup, e, 'leadero-literature-search-init',
    <LiteratureSearchDashboard />, 'Literature Search failed to render');
  return;
}
```

---

## 9. 设计 Token 合规

| 要求 | 实现 |
|---|---|
| 所有组件用 CSS 变量 | ✅ 全部使用 `--fill-*` / `--accent-*` / `--space-*` / `--radius-*` |
| 禁止 `var(--xxx, fallback)` | ✅ 变量在 `leadero-tokens.css` 和 `leadero-literature-search.css` 中定义 |
| 禁止渐变/毛玻璃 | ✅ 纯色 + 阴影 |
| 学术/文雅风格 | ✅ 纸张感背景 + 内敛色彩 + 软阴影 |

---

## 10. CLAUDE.md 合规性自检

| 原则 | 实现 |
|---|---|
| 新组件同步 i18n | ✅ FTL + i10n.d.ts + LOCALE_KEYS 三层同步 |
| i18n 禁止模块顶层 getString | ✅ iframe locale 缓存异步加载，React 内 getString 安全 |
| `||` vs `??` | ✅ 结果数/年份等数值用 `??` |
| 用户操作有反馈 | ✅ 搜索 loading、导入成功/失败提示 |
| 子组件错误不污染父级 | ✅ ErrorBoundary 包裹 |
| 死代码立即删 | ✅ 不引入冗余兼容层 |
| 重复代码提取 | ✅ Bridge/Manager 复用现有模式 |
| UI 统一设计语言 | ✅ 全部使用 design tokens |
| 窗口 focus 用 nsIWindowMediator | ✅ 不依赖 `this.searchWin.closed` |
| openDialog 唯一 name | ✅ `leadero-literature-search-window-${Date.now()}` |
| unload 不调 destroy | ✅ XUL onUnload 处理，Manager 只清引用 |
| Bridge async handler setTimeout(0) | ✅ BaseWindowBridge 已实现 |
| iframe 兼容 runningInIframe() | ✅ react/index.tsx 自动检测 |

---

## 11. 风险与缓解

| 风险 | 概率 | 缓解 |
|---|---|---|
| 聚合搜索超时 | 中 | 30s timeout + 错误提示 + 允许用户重试 |
| 大结果集性能 | 低 | 默认 20 条，最大 50 条，分页/加载更多 |
| DOI 去重遗漏 | 低 | 复用现有 `deduplicateArticles`（已验证） |
| 导入冲突（已存在于 Zotero） | 中 | `importArticle` 内部处理，返回 `imported: false` |
| Bridge 消息序列化 | 低 | `replaceUndefined` / `restoreUndefined` 已处理 |

---

## 12. 不在范围内

- ❌ Agent 对话功能
- ❌ 本地文库语义搜索
- ❌ 设置面板
- ❌ 拖拽文件导入
- ❌ xlsx 解析
- ❌ 多用户协作
