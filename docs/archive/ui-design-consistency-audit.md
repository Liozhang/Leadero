# Leadero UI 设计语言一致性分析报告

> 分析日期：2026-06-10 | 项目：Leadero (Zotero 9 Plugin)
> 范围：`addon/content/chat/react/*.css` + `src/react/**/*.tsx`

---

## 一、总体评价

项目设计意图清晰：**书籍质感、学术风格、accent-blue (#2ea8e5) 单色调**。Token 系统骨架完整（`leadero-tokens.css`），定义了一套完善的设计变量。但在跨组件落地执行中存在多项不一致，主要体现为：两套按钮系统并存、表单元素样式分裂、非 token 变量/硬编码颜色泄漏、以及大量功能重复的动画定义。

---

## 二、设计 Token 系统（已有资产）

`leadero-tokens.css` —— 定义完善，是项目最核心的设计基础设施：

| 类别 | Token | 取值/范围 |
|------|-------|-----------|
| 字体族 | `--font-sans`, `--font-mono` | 系统字体栈 |
| 字号 | `--text-2xs` ~ `--text-3xl` | 7 级 (10px ~ 28px, 15px base) |
| 圆角 | `--radius-xs` ~ `--radius-xl` | 6 级 (3px ~ 20px) |
| 间距 | `--space-0-5` ~ `--space-8` | 4px 网格 (2px ~ 32px) |
| 图标 | `--icon-xs` ~ `--icon-xl` | 5 级 (10px ~ 24px) |
| 阴影 | `--shadow-sm` ~ `--shadow-panel` | 4 级 |
| 过渡 | `--transition-fast` / `--transition-normal` | 0.12s / 0.2s |
| 语义色 | `--accent-blue/red/green/yellow-*` | 含 bg/ring 衍生色 |
| Zotero 桥接 | `--fill-primary` ~ `--fill-senary` | 自动适配 Zotero 主题 |
| 气泡 | `--bubble-bg/border`, `--user-bubble-*` | 对话 UI 专用 |

---

## 三、一致性问题详析

### 3.1 两套并行按钮系统（高）

| 系统 | 定义文件 | 变体 |
|------|----------|------|
| `variant-*` | `leadero-header.css` | solid / surface / surface-light / outline / subtle / ghost / ghost-secondary / ghost-tertiary / thread-menu（9 种） |
| `brain-btn-*` | `leadero-shared.css` + `leadero-brain.css` | default / primary / danger / sm（4 种） |

两套系统在 padding、hover 行为、disabled 处理上各自独立，没有共享基类。`variant-*` 用于聊天窗口，`brain-btn-*` 用于独立面板（Brain/Discovery/Research），但选择哪套的标准未文档化。

**建议**：提取共享 button base，或至少统一 token 引用（padding/radius/transition）。

---

### 3.2 Focus Ring 三种实现（高）

实测 grep `:focus` 结果：

| 模式 | 样式 | 出现位置（文件:行号） |
|------|------|----------------------|
| **双层 ring** | `0 0 0 1.5px accent-blue, 0 0 0 3px accent-blue-bg` | input.css:285, discovery.css:713/743/764, brain.css:286/332, research-dash.css:274/297 |
| **单层 ring** | `0 0 0 2px accent-blue-ring` | cards.css:14, thread.css:83 |
| **仅边框变色** | `border-color: accent-blue`（无 shadow） | input.css:239, cards.css:113/126/180, discovery.css:831, sidebar.css:64/75, sidebar.css:259 |

**核心问题**：sidebar 内所有输入框（搜索、跳转、语言选择）只用边框变色，而其他窗口相同语义的输入框使用双层 ring。用户在不同窗口操作时焦点反馈不一致。

---

### 3.3 输入框圆角不统一（高）

| 输入框 | 圆角 | 文件:行号 |
|--------|------|-----------|
| `.chat-input` | `var(--radius-lg)` 10px | input.css:272 |
| `.sidebar-search-input` | `var(--radius-md)` 6px | sidebar.css:72 |
| `.sidebar-jump-input` | `var(--radius-sm)` 4px | sidebar.css:61 |
| `.brain-search-input` | `var(--radius-lg)` 10px | brain.css:278 |
| `.discovery-form-input` | `var(--radius-md)` 6px | discovery.css:639 |
| `.research-dash-form-textarea` | `var(--radius-lg)` 10px | research-dash.css:262 |
| `.message-search-input` | `var(--radius-md)` 6px | thread.css:74 |
| `.search-bar-input` | `var(--radius-lg)` 10px | cards.css:11 |

同为搜索框：sidebar 用 md(6px)、cards 用 lg(10px)、brain 用 lg(10px)、thread 用 md(6px)。
同一 sidebar 内：搜索框用 md(6px)、跳转框用 sm(4px)。没有可识别的选择规则。

---

### 3.4 输入框背景色不统一（中）

| 输入框 | 背景 |
|--------|------|
| `.chat-input` | `var(--fill-senary)` 灰底 |
| `.sidebar-search-input` | `var(--material-sidepane)` 白底 |
| `.brain-search-input` | `var(--fill-senary)` 灰底 |
| `.discovery-form-input` | `var(--material-sidepane)` 白底 |
| `.research-dash-form-*` | `var(--material-sidepane)` 白底 |
| `.setup-wizard-input` | `var(--fill-senary)` 灰底 |

同一类交互元素，有的白底有的灰底。对话中的输入区和表单输入区视觉上不一致。

---

### 3.5 硬编码颜色值（中）

`leadero-discovery.css` 中存在 **20 处** 硬编码 hex 颜色，不通过 token 系统，暗色模式下不自动适配：

```
Line 502-503:  #dcfce7 / #166534    ← entity-lib-badge
Line 513-514:  #fef3c7 / #92400e    ← manual source badge
Line 518-519:  #dbeafe / #1e40af    ← AI source badge
Line 903-917:  #f0f9ff / #bae6fd    ← wizard info card
               #0369a1 / #0c4a6e
Line 1236-1253: #f3f4f6 / #6b7280   ← legacy status badges (×5组)
               #dbeafe / #1e40af
               #dcfce7 / #166534
               #fef3c7 / #92400e
               #f3f4f6 / #9ca3af
```

另有 2 个引用不存在 token 的变量（永远回退）：

```css
Line 29:  --discovery-warning-text: var(--accent-yellow-text, #92400e);
```

`--accent-yellow-text` 和 `--accent-yellow-bg` 未在 `leadero-tokens.css` 中定义，始终使用 fallback。

---

### 3.6 不存在的间距 Token（中）

`leadero-discovery.css` 使用 8 处未定义的 token：

```
var(--space-3-5) → 实际使用 fallback 14px
var(--space-4-5) → 实际使用 fallback 18px
```

Token 系统只有 `3: 12px`、`4: 16px`、`5: 20px`。这两个中间值不存在。

---

### 3.7 等宽字体硬编码（中）

Token 定义了 `--font-mono`，但 **5 处** 直接写死：

```
leadero-markdown.css:61,77   'SF Mono', Monaco, 'Cascadia Code', 'Consolas', monospace
leadero-timeline.css:198,413,443  同上
```

缺少 token 中的 `ui-monospace, SFMono-Regular` 系统字体的更好回退层次。

---

### 3.8 Spinner 动画重复定义（低）

**7 个不同名字，完全相同功能**（`to { transform: rotate(360deg) }`）：

```
leadero-agent.css:279       leadero-spin
leadero-cards.css:210        research-spin
leadero-brain.css:1066       brain-spin       ← 在 2 个文件中各定义一次
leadero-shared.css:96        brain-spin       ← 同上
leadero-discovery.css:1212   leadero-discovery-spin
leadero-sidebar.css:285      translate-spin
leadero-sidebar.css:338      pg-spin
```

`brain-spin` 重复定义可能导致加载顺序问题。

---

### 3.9 过渡时间不统一（低）

Token 系统提供 `--transition-fast`(0.12s) / `--transition-normal`(0.2s)，但大量使用硬编码：

```
transition: all 0.2s ease-in-out      ← header-btn, button variants
transition: all 0.15s ease-in-out     ← action-card
transition: background-color 0.1s     ← recent-chats-item
transition: var(--transition-fast)    ← 推荐方式
```

---

### 3.10 相同语义元素字号不一致（低）

| 元素 | 字号 | 位置 |
|------|------|------|
| 侧边导航项 | `var(--text-xs)` = 12px | discovery-detail-nav |
| 侧边导航项 | `var(--text-sm)` = 13px | brain-nav |

---

### 3.11 图标系统 — 一致（无问题）

这是项目中**一致性最好的部分**：

- 统一 Lucide 风格：`strokeWidth={2}`, `strokeLinecap="round"`, `strokeLinejoin="round"`
- 统一 `Svg` 包装器（`icons.tsx`），默认尺寸 16px
- 所有 icon 通过 `currentColor` 继承颜色
- 注册表完整，按名称查找

---

## 四、问题汇总

| 编号 | 问题 | 优先级 | 影响范围 | 核实状态 |
|------|------|--------|----------|----------|
| 1 | 两套按钮系统 | 高 | 全局交互一致性 | ✅ |
| 2 | Focus ring 三种实现 | 高 | 全局交互反馈 | ✅ |
| 3 | 输入框圆角不统一 | 高 | 全局视觉一致性 | ✅ |
| 4 | 输入框背景色不统一 | 中 | 表单视觉 | ✅ |
| 5 | Discovery 20处硬编码颜色 | 中 | 暗色模式适配 | ✅ |
| 6 | 不存在的 spacing token | 中 | Discovery 布局 | ✅ |
| 7 | 等宽字体硬编码(5处) | 中 | 代码/工具名渲染 | ✅ |
| 8 | Spinner 动画重复(7个名) | 低 | 代码冗余 | ✅ |
| 9 | 过渡时间不统一 | 低 | 微交互感知 | ✅ |
| 10 | 侧边导航项字号不一致 | 低 | 跨窗口视觉 | ✅ |

---

## 五、优先修复建议

1. **统一 Focus ring**：将 sidebar 输入框和 setup-wizard/research-input 的 focus 样式升级到双层 ring 标准，或至少统一到一个标准
2. **统一表单输入框样式**：制定搜索框/文本域/输入框的圆角+背景色+focus 规则表
3. **消除 Discovery 硬编码颜色**：所有 20 处迁移到 token，利用 CSS 变量自动适配暗色
4. **补全或替换不存在 token**：`--space-3-5`/`--space-4-5` 替换为标准 token 或补充定义
5. **合并 Spinner 动画**：统一定义一个 `--leadero-spin` 动画
6. **统一等宽字体引用**：5 处硬编码替换为 `var(--font-mono)`
7. **合并按钮系统**：`variant-*` 和 `brain-btn-*` 提取共享基类