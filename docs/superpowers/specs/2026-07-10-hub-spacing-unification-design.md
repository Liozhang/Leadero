# Hub Spacing Unification — Design Spec

## Context

Hub 各 pane 内容区间距不统一（Brain space-6、Following space-4、Search 无 padding），且独立窗口中 Semantic/LiteratureSearch 用 space-4 与其他 4 个窗口的 space-6 不一致。Hub toolbar 层也存在 `hub-research-filters` 用 space-3 而其余用 space-4 的偏差。

目标：统一所有页面/pane 内容区为 `space-6 (24px)`，通过语义 token `--page-content-padding` 驱动，一处修改全局生效。

## Token Definition

**File**: `addon/content/chat/react/leadero-tokens.css`

在组件语义区（`--card-padding` 旁，约 line 403）新增：

```css
--page-content-padding: var(--space-6);  /* 页面/pane 内容区统一间距 */
```

## Changes

### 1. 独立窗口 — 引用 token（视觉不变，Semantic/LiteratureSearch 加宽）

| File | Selector | Current | New |
|------|----------|---------|-----|
| `leadero-brain.css` | `.leadero-brain-content` | `padding: var(--space-6)` | `padding: var(--page-content-padding)` |
| `leadero-usage.css` | `.usage-dashboard` | `padding: var(--space-6)` | `padding: var(--page-content-padding)` |
| `leadero-research-dash.css` | `.research-dash-content` | `padding: var(--space-6)` | `padding: var(--page-content-padding)` |
| `leadero-tracking.css` | `.tracking-dashboard` | `padding: var(--space-4) var(--space-6) var(--space-6)` | `padding: var(--space-4) var(--page-content-padding) var(--page-content-padding)` |
| `leadero-semantic.css` | `.semantic-dashboard` | `padding: var(--space-4)` | `padding: var(--page-content-padding)` |
| `leadero-literature-search.css` | `.literature-search-dashboard` | `padding: var(--space-4)` | `padding: var(--page-content-padding)` |

### 2. Hub pane — 引用 token / 补齐 padding

| File | Selector | Current | New |
|------|----------|---------|-----|
| `leadero-hub.css` | `.hub-brain-content` | `padding: var(--space-6)` | `padding: var(--page-content-padding)` |
| `leadero-hub.css` | `.hub-following-domain-content` | `padding: var(--space-2) var(--space-4)` | `padding: var(--space-2) var(--page-content-padding)` |
| `leadero-hub.css` | `.hub-research-method-selector` | `padding: var(--space-5) var(--space-6)` | `padding: var(--space-5) var(--page-content-padding)` |

### 3. Hub toolbar 层统一

| File | Selector | Current | New |
|------|----------|---------|-----|
| `leadero-hub.css` | `.hub-research-filters` | `padding: var(--space-1) var(--space-3)` | `padding: var(--space-1) var(--space-4)` |

### 4. 不改动

- **Graph pane**: 全幅画布，内容区无 padding（合理特例）
- **Search pane `hub-search-mode-content`**: 无 padding，由子 dashboard 通过新 token 自带
- **Stats pane `hub-stats-pane`**: UsageDashboard 通过新 token 自带，不重复设
- **JSX**: 零改动

## Visual Impact

- Semantic / LiteratureSearch 内容区 16px → 24px（加宽 8px）
- 其余所有位置视觉不变（值相同，只是引用方式从硬编码改为 token）

## Files Modified (6)

1. `addon/content/chat/react/leadero-tokens.css` — 新增 token
2. `addon/content/chat/react/leadero-hub.css` — 3 处 pane + 1 处 toolbar
3. `addon/content/chat/react/leadero-brain.css` — 1 处
4. `addon/content/chat/react/leadero-usage.css` — 1 处
5. `addon/content/chat/react/leadero-research-dash.css` — 1 处
6. `addon/content/chat/react/leadero-tracking.css` — 1 处
7. `addon/content/chat/react/leadero-semantic.css` — 1 处
8. `addon/content/chat/react/leadero-literature-search.css` — 1 处

## Verification

1. `npm run build` 构建通过
2. `npm run rebuild` 部署后逐一检查：
   - Hub Brain/Research/Following 内容区与边缘有 24px 间距
   - Hub Research filters toolbar 水平间距与其他 toolbar 一致
   - 独立 Brain/Usage/Research 窗口视觉无变化
   - 独立 Semantic/LiteratureSearch 窗口内容区比之前更宽松
   - Graph pane 全幅画布无变化
