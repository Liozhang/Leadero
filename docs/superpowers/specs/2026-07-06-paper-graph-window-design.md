# Paper Graph 独立窗口设计规格

> 日期: 2026-07-06 | 状态: Approved | 关联: `CitationGraphBuilder`, `PaperGraph`, `BrainWindowManager`

---

## 1. 目标

让用户可以从 item/collection 上下文打开 Paper Graph 的独立窗口，以力导向网络图 + 关联文献列表 + 文献详情三栏布局展示引用网络，支持节点点击跳转和 DOI 外链。

## 2. 架构

```
PaperGraphWindow.xhtml (XUL window, windowtype="leadero:paper-graph")
└── html:div#leadero-pg-iframe-container
    └── iframe (brain.html)
        └── root#root
            └── PaperGraphWindow (React)
                └── .pg-layout (flex row)
                    ├── .pg-left-panel  (280px, 关联文献列表)
                    ├── .pg-graph-area  (flex:1, 力导向图)
                    └── .pg-right-panel (320px, 文献详情)
```

## 3. 组件结构

| 组件 | 文件 | 职责 |
|------|------|------|
| `PaperGraphWindow` | `src/react/components/PaperGraph/PaperGraphWindow.tsx` | 三栏布局主组件，持有 graphData + selectedNodeId 状态 |
| `RelatedPanel` | `src/react/components/PaperGraph/RelatedPanel.tsx` | 左栏：从 graphData.edges 推导关联文献列表，显示边类型标签 |
| `DetailPanel` | `src/react/components/PaperGraph/DetailPanel.tsx` | 右栏：读取 Zotero item 元数据，显示标题/作者/年份/摘要/DOI 链接 |
| `PaperGraphWindowManager` | `src/ui/paperGraph/PaperGraphWindowManager.ts` | 窗口生命周期管理（复制 BrainWindowManager 模式） |
| `PaperGraphWindowBridge` | `src/ui/paperGraph/PaperGraphWindowBridge.ts` | Bridge，仅暴露 citation.buildGraph API |

### 已有组件复用

| 已有组件 | 新窗口中的角色 |
|-----------|---------------|
| `PaperGraph` (`src/react/components/Brain/PaperGraph.tsx`) | 中栏力导向图，直接复用 |
| `useForceGraphInteraction` | 交互层（拖拽/缩放/hover/click），直接复用 |
| `CitationGraphBuilder.buildGraph()` | 数据源，直接复用 |
| `mountElement()` / `mountDashboard()` (`src/react/index.tsx`) | React 挂载，新增 `leadero-paper-graph-init` 消息类型 |

## 4. 交互

| 操作 | 行为 |
|------|------|
| 单击图节点 / 左栏条目 | 选中 → 高亮邻居 + 右栏显示详情 |
| 双击图节点 | 以该节点为新 seed 重建图谱 |
| 双击左栏条目 | Zotero 主窗口 `selectItem` 跳转 |
| 右栏「在 Zotero 中打开」按钮 | `Zotero.getActiveZoteroPane().selectItem(id)` |
| 右栏 DOI 链接 | 打开 `https://doi.org/{doi}` |

## 5. 入口

| 入口 | 实现 |
|------|------|
| Tools 菜单 | `tools-open-paper-graph` → `openPaperGraph` shortcut |
| 右键菜单 | 文献 context menu 新增「构建知识图谱」(menuitem-build-graph) |
| item pane header | Paper Graph section header 新增弹出窗口按钮（Phase 2） |
| Brain Dashboard | Insights tab 网络图新增「独立窗口」按钮（Phase 2） |

## 6. Design Token

### 复用已有 token

| 用途 | Token |
|------|-------|
| 面板背景 | `--material-sidepane` |
| 图区域背景 | `--fill-senary` + vignette `inset box-shadow` |
| 悬停 | `--fill-quinary` |
| 选中 | `--accent-blue-bg` + `--accent-blue` border-left |
| 边框/分割线 | `--fill-quarternary` |
| 主文字 | `--fill-primary` |
| 次要/辅助文字 | `--fill-secondary` / `--fill-tertiary` |
| 交互色 | `--accent-blue` / `--accent-red` |
| 按钮 | `--accent-blue` bg + `--text-on-accent` text |
| 阴影/圆角/间距/字号/过渡 | `--shadow-*` / `--radius-*` / `--space-*` / `--text-*` / `--transition-*` |
| Focus ring | `--focus-ring-subtle` |

### 新增 token（添加到 `leadero-tokens.css`）

```css
--pg-left-width: 280px;
--pg-right-width: 320px;
--pg-item-hover: var(--fill-quinary);
--pg-item-selected: var(--accent-blue-bg);
--pg-item-selected-border: var(--accent-blue);
--pg-detail-divider: var(--fill-quarternary);
```

### 面板样式

- 左右栏: `--material-sidepane` bg, 分割线 `1px solid var(--fill-quarternary)`
- 中栏: `--fill-senary` bg + `inset 0 0 80px 0 var(--fill-senary)` vignette（同 `brain-force-container`）
- 列表项 hover/selected 同 sidebar session item 模式
- 边类型标签: cites → `--accent-blue` bg, cited-by → `--accent-red` bg, similar → `--fill-quinary` bg

## 7. 新建文件清单

```
src/
  ui/paperGraph/
    PaperGraphWindowManager.ts
    PaperGraphWindowBridge.ts
  react/components/PaperGraph/
    PaperGraphWindow.tsx
    RelatedPanel.tsx
    DetailPanel.tsx
    PaperGraphWindow.css
addon/content/
  paperGraph/paperGraphWindow.xhtml
  paperGraph/paperGraphWindow.js
```

## 8. 实现顺序

1. `PaperGraphWindowManager` + `PaperGraphWindowBridge`（窗口骨架）
2. `PaperGraphWindow` + `RelatedPanel` + `DetailPanel`（三栏布局 + 数据流）
3. 入口集成（Tools menu + context menu + init.tsx）
