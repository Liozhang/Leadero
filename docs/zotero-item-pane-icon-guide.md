# Zotero Item Pane Section 图标设计指南

> 供 Leadero 二次开发参考，基于 Zotero 7 源码分析。

## 1. 内置 Section 列表

Zotero 共有 **11 个内置 item pane section**（定义于 `itemPaneManager.js:288-298`）：

| Leadero Section | 用途 | 图标文件 |
|---|---|
| `leadero-translate` | 翻译 | `translate.svg` (16px header) + `translate-20.svg` (20px sidenav) |
| `leadero-paper-graph` | 引文图谱 | `citation-graph.svg` (16px header) + `citation-graph-20.svg` (20px sidenav) |

## 2. Zotero 内置 Section 列表

Zotero 共有 **11 个内置 item pane section**（定义于 `itemPaneManager.js:288-298`）：

| Section ID | 中文名 | 色彩变量 | 说明 |
|---|---|---|---|
| `info` | 基本信息 | `--accent-blue` | 默认首项，显示标题/作者等字段 |
| `abstract` | 摘要 | `--accent-azure` | 文献摘要内容 |
| `attachments` | 附件 | `--accent-green` | PDF 等附件列表 |
| `notes` | 笔记 | `--accent-yellow` | 子笔记列表 |
| `note-info` | 笔记详情 | `--accent-yellow` | 单条笔记编辑区 |
| `attachment-info` | 附件详情 | `--accent-green` | 单个附件的元数据 |
| `attachment-preview` | 附件预览 | `#926d70` | 附件缩略图预览 |
| `attachment-annotations` | 标注 | `--tag-purple` | PDF 高亮/标注列表 |
| `libraries-collections` | 库与收藏 | `--accent-teal` | 所属库和收藏夹 |
| `tags` | 标签 | `--accent-orange` | 标签管理 |
| `related` | 相关文献 | `--accent-wood` | 手动关联的相关条目 |

## 2. 图标规格

### 2.1 尺寸

图标提供 **两套尺寸**，分别用于不同位置：

| 用途 | 尺寸 | 目录 | 渲染方式 |
|---|---|---|---|
| Section header（标题栏左侧） | **16x16 px** | `chrome/skin/default/zotero/itempane/16/` | CSS `::before` 伪元素 |
| Sidenav（侧边导航栏按钮） | **20x20 px** | `chrome/skin/default/zotero/itempane/20/` | CSS `background-image` |

### 2.2 格式

- **格式**：独立 SVG 文件（非 sprite sheet）
- **viewBox**：`0 0 16 16`（16px）/ `0 0 20 20`（20px）
- **填充方式**：`fill="context-fill"` 或 `stroke="context-stroke"`（不硬编码颜色）
- **命名**：与 section ID 一一对应，如 `info.svg`、`tags.svg`

### 2.3 SVG 结构规范

```xml
<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
  <g id="section-name">
    <path id="Vector" d="..." fill="context-fill" />
  </g>
</svg>
```

关键点：
- `fill="none"` 在 `<svg>` 根元素上（防止整个画布被填充）
- 实际图形使用 `fill="context-fill"` 或 `stroke="context-stroke"`（line-cap round）
- 可选 `<clipPath>` 防止路径溢出 viewBox
- `fill-rule="evenodd"` + `clip-rule="evenodd"` 用于复杂形状

## 3. 配色系统

### 3.1 内置色彩映射（`_variables.scss:86-98`）

```scss
$item-pane-sections: (
    "info":                    var(--accent-blue),
    "abstract":                var(--accent-azure),
    "attachments":             var(--accent-green),
    "notes":                   var(--accent-yellow),
    "note-info":               var(--accent-yellow),
    "attachment-info":         var(--accent-green),
    "attachment-preview":      #926d70,              // 唯一硬编码色值（灰棕色）
    "attachment-annotations":  var(--tag-purple),
    "libraries-collections":   var(--accent-teal),
    "tags":                    var(--accent-orange),
    "related":                 var(--accent-wood),
);
```

### 3.2 CSS 变量对应色值（参考值，取自 Zotero 默认主题）

| 变量名 | 大致色值 | 色调 |
|---|---|---|
| `--accent-blue` | ~#2EA8E5 | 蓝 |
| `--accent-azure` | ~#4FC3F7 | 天蓝 |
| `--accent-green` | ~#5FB236 | 绿 |
| `--accent-yellow` | ~#F9A825 | 黄 |
| `--accent-orange` | ~#FF8C19 | 橙 |
| `--accent-wood` | ~#A08060 | 木棕 |
| `--accent-teal` | ~#009980 | 青绿 |
| `--tag-purple` | ~#A28AE5 | 紫 |

> 注意：以上色值通过 Zotero 代码中的 tag color 映射推断，具体值依赖主题。实际使用 CSS 变量即可。

### 3.3 配色规律

- **相关功能使用相同色系**：`attachments` = `attachment-info` = 绿色，`notes` = `note-info` = 黄色
- **每个 section 独立色彩**，便于视觉快速区分
- 色彩覆盖彩虹光谱（蓝→天蓝→绿→黄→橙→棕→青绿→紫），互不混淆
- `attachment-preview` 是唯一使用硬编码色值（`#926d70`）而非 CSS 变量的 section

## 4. 渲染机制

### 4.1 内置 Section（CSS 伪元素）

```scss
// _collapsibleSection.scss:98-110
@each $pane, $color in $item-pane-sections {
    &[data-pane="#{$pane}"] {
        & > .head .title::before {
            content: '';
            width: 16px;
            height: 16px;
            background: icon-url("itempane/16/#{$pane}.svg") no-repeat center;
            -moz-context-properties: fill, fill-opacity, stroke, stroke-opacity;
            fill: $color;
            stroke: $color;
        }
    }
}
```

要点：
- 通过 `::before` 伪元素渲染，不修改 DOM
- `-moz-context-properties` 使 SVG 内的 `context-fill` / `context-stroke` 受 CSS 控制
- `fill` 和 `stroke` 同时设置，兼容 fill-only 和 stroke-only 两种 SVG 风格

### 4.2 Section Header 布局（`_collapsibleSection.scss`）

```
┌─────────────────────────────────────────────┐
│ [16px icon] [标题文字] [摘要...]  [+]  [▼]  │
└─────────────────────────────────────────────┘
```

- `.title-box` 内 `gap: 8px`（图标与标题间距）
- `.title` 内 `gap: 4px`（标题内元素间距）
- 字体：`font-weight: 600`，颜色 `var(--fill-secondary)`
- `[+]` 按钮和 `[▼]` twisty 各 20x20px
- `[▼]` 展开/折叠时有 0.2s rotate 过渡动画

### 4.3 侧边栏导航（Sidenav）

```
┌──────┐
│  图  │ 20x20px 按钮
│  标  │
└──────┘
────────  分割线
┌──────┐
│  图  │
│  标  │
└──────┘
```

- 按钮尺寸：20x20px 图标区域
- 内置 section 使用 `@include svgicon-menu()` 渲染
- 分割线宽度：`var(--width-sidenav)` = **37px**（`_variables.scss:119`）

### 4.4 插件自定义 Section（CSS 变量注入）

```javascript
// itemPaneSidenav.js:494
button.style = `--custom-sidenav-icon-light: url('${icon}'); --custom-sidenav-icon-dark: url('${darkIcon}');`;
```

```scss
// _itemPaneSidenav.scss:140-150
&[custom] {
    @media (prefers-color-scheme: light) {
        background-image: var(--custom-sidenav-icon-light);
    }
    @media (prefers-color-scheme: dark) {
        background-image: var(--custom-sidenav-icon-dark);
    }
    fill: var(--fill-secondary);
    stroke: var(--fill-secondary);
    -moz-context-properties: fill, fill-opacity, stroke, stroke-opacity;
}
```

关键差异：
- 插件 section 的 sidenav 图标通过 **CSS 变量** 动态注入（`--custom-sidenav-icon-light/dark`）
- 支持 `prefers-color-scheme` 明暗切换
- 颜色统一使用 `var(--fill-secondary)`，不跟随 section 品牌色

## 5. 插件注册 API（`ItemPaneManager.registerSection`）

```typescript
Zotero.ItemPaneManager.registerSection({
    paneID: 'my-plugin-section',      // 不能与内置 ID 冲突
    pluginID: 'my-plugin@id',         // 插件 ID

    header: {
        l10nID: 'section-header',      // Fluent l10n ID
        icon: 'chrome://.../icon.svg',  // header 图标（建议 16px）
        darkIcon: 'chrome://.../icon-dark.svg', // 可选，深色模式
    },

    sidenav: {
        l10nID: 'section-tooltip',
        icon: 'chrome://.../icon20.svg', // sidenav 图标（建议 20px）
        darkIcon: 'chrome://.../icon20-dark.svg', // 可选
        orderable: true,                  // 可选，是否允许用户拖拽排序
    },

    onItemChange: ({ tabType, setEnabled }) => {
        setEnabled(tabType === 'library'); // 控制何时显示
    },

    onRender: ({ body, item }) => {
        // 渲染自定义内容到 body
    },

    onDestroy: ({ body }) => {
        // 清理
    },

    sectionButtons: [ // 可选，section header 右侧按钮
        {
            type: 'action',
            icon: 'chrome://.../btn.svg',
            l10nID: 'btn-label',
            onClick: () => {},
        }
    ],
});
```

## 6. 设计原则总结

1. **context-fill 机制**：SVG 不硬编码颜色，通过 CSS `-moz-context-properties` 动态着色，支持主题切换
2. **双尺寸体系**：16px 用于标题栏，20px 用于侧边导航
3. **独立色彩标识**：每个 section 一个品牌色，相关功能共享色系
4. **线条风格**：主要使用 fill 方式（实心），部分使用 stroke 方式（线描，如 attachments）
5. **16px viewBox 对齐**：路径贴合 0-16 整数坐标网格，保持锐利
6. **插件与内置一致**：插件 section 的图标应遵循同样的 context-fill + 双尺寸模式
7. **明暗适配**：通过 `darkIcon` 参数和 `prefers-color-scheme` 支持两套图标

## 7. 文件路径索引

| 文件 | 说明 |
|---|---|
| `chrome/skin/default/zotero/itempane/16/*.svg` | 16px 内置图标（11 个） |
| `chrome/skin/default/zotero/itempane/20/*.svg` | 20px 内置图标（14 个，含变体） |
| `scss/elements/_collapsibleSection.scss` | Section 样式 + 图标 CSS 渲染 |
| `scss/elements/_itemPaneSidenav.scss` | 侧边栏导航样式 |
| `scss/abstracts/_variables.scss` | 色彩变量定义（$item-pane-sections） |
| `chrome/content/zotero/xpcom/pluginAPI/itemPaneManager.js` | 插件注册 API + 校验 |
| `chrome/content/zotero/elements/itemPaneSidenav.js` | 侧边栏 JS 逻辑 |
