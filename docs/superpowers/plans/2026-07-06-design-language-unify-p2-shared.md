# P2: shared.css 改引 Component Token + 提取 badge/scroll/spinner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development or superpowers:executing-plans. Steps use `- [ ]` tracking.

**Goal:** `leadero-shared.css` 所有组件类从直引 Semantic 改为引 Component token；新增 `.leadero-badge`/`.leadero-scroll`；`@keyframes leadero-spin` 移入 shared 唯一定义；各页迁移 badge/scrollbar/keyframes 引用。

**Architecture:** shared.css 是消费方主战场；token 已在 P1 定义，本 plan 只改消费方 + 提取重复；各页迁移用"grep 定位 → 替换 → 验证"。

**Tech Stack:** CSS, React className.

**Spec:** `docs/superpowers/specs/2026-07-06-design-language-unify-design.md` §3
**依赖:** P1 完成（Component token 已定义）

**验证基线:** `npx tsc --noEmit` + 受影响窗口视觉无回归。

---

### Task 1: 按钮变体改引 Component token（13 变体）

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:21-214`

- [ ] **Step 1: `.variant-solid`（:21-36）改引**

```css
.leadero-root .variant-solid {
  cursor: pointer; border: none;
  border-radius: var(--btn-radius);
  transition: background-color var(--transition-fast), color var(--transition-fast);
  font-size: var(--btn-font-size);
  background-color: var(--btn-solid-bg);
  color: var(--btn-solid-fg);
  padding: var(--btn-padding-compact);
  display: inline-flex; align-items: center; gap: var(--btn-gap);
}
.leadero-root .variant-solid:hover { background-color: var(--btn-solid-hover-bg); }
.leadero-root .variant-solid:active { background-color: var(--btn-solid-active-bg); }
.leadero-root .variant-solid:disabled { cursor: not-allowed; opacity: var(--btn-disabled-opacity); filter: none; }
```

- [ ] **Step 2: 其余 12 变体按同模式改引（每个变体把直引 Semantic 换成对应 --btn-* token）**

  映射表：
  | 变体 | 行号 | 用 token |
  |---|---|---|
  | `.variant-surface` | 38-53 | `--btn-surface-bg/-fg/-hover-bg/-active-bg` + 共享 `--btn-radius/-font-size/-gap/-disabled-opacity` + `--btn-padding-compact` |
  | `.variant-surface-light` | 55-70 | `--btn-surface-light-bg/-hover-bg` + `--btn-surface-fg`；padding 直引 `var(--space-1-5) var(--space-2)` 保留 |
  | `.variant-outline` | 72-87 | `--btn-outline-bg/-fg/-hover-bg` |
  | `.variant-subtle` | 89-104 | `--btn-subtle-bg/-fg/-hover-bg` |
  | `.variant-ghost` | 106-122 | `--btn-ghost-fg/-hover-bg` |
  | `.variant-ghost-secondary` | 124-138 | `--btn-ghost-fg`（hover 只改 color：`var(--fill-primary)`）|
  | `.variant-ghost-tertiary` | 140-154 | fg `var(--fill-tertiary)`（无 btn token，保留直引）|
  | `.variant-thread-menu` | 157-171 | 无 bg/color（结构类），只改 `--btn-radius/-font-size/-padding-compact/-gap` |
  | `.variant-error` | 174-175 | 仅 hover（保留 `--tag-red-quarternary`）|
  | `.variant-solid-red` | 178-193 | 保留 `--tag-red-primary`（红实心，语义独立）；改 `--btn-radius/-font-size/-padding-compact/-gap` |
  | `.variant-solid-green` | 195-210 | 同上，`--tag-green-primary` 保留 |
  | `.btn-size-md/-base` | 213-214 | `--btn-padding-md/-base` |

- [ ] **Step 3: 验证 + commit**

  Run: `npx tsc --noEmit`；视觉：各页按钮 light/dark 无回归
  ```bash
  git commit -am "refactor(shared): 按钮变体改引 Component token"
  ```

---

### Task 2: 表单/card 改引 Component token

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:443-503`（stat-card）、`:593-689`（表单）、`:601-665`（input/select/textarea）

- [ ] **Step 1: 表单类改引**

  `.leadero-form-input`（:601-624）：`background: var(--input-bg)`、`border: 1px solid var(--input-border)`、`color: var(--input-fg)`、`border-radius: var(--input-radius)`、`padding: var(--input-padding)`
  `:focus` → `border-color: var(--input-focus-border); box-shadow: var(--input-focus-ring);`
  `::placeholder` → `color: var(--input-placeholder-fg);`
  `.leadero-form-select`（:626-644）、`.leadero-form-textarea`（:646-668）同模式改引

- [ ] **Step 2: stat-card 改引**

  `.leadero-stat-card`（:443-453）：`background: var(--card-bg)`、`border: 1px solid var(--card-border)`、`border-radius: var(--card-radius)`、`padding: var(--card-padding)`
  `:hover`（:460-463）：`border-color: var(--card-hover-border); box-shadow: var(--card-hover-shadow);`

- [ ] **Step 3: 验证 + commit**

  ```bash
  git commit -am "refactor(shared): 表单/card 改引 Component token"
  ```

---

### Task 3: scrollbar/spinner/dialog 改引 + spinner keyframes 移入

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:332-378`（spinner）、`:546-590`（dialog）

- [ ] **Step 1: spinner 改引 + keyframes 定义**

  `.leadero-spinner`（:332-340）：
  ```css
  .leadero-root .leadero-spinner {
    display: inline-block;
    width: var(--spinner-size); height: var(--spinner-size);
    border: 2px solid var(--spinner-border);
    border-top-color: var(--spinner-top);
    border-radius: 50%;
    animation: leadero-spin 0.6s linear infinite;
  }
  ```
  `.leadero-spinner-ring`（:369-378）width/height 改引 `--spinner-size`、border 改 `--spinner-border`、border-top-color 改 `--spinner-top`。`tokens.css:322` 的 `--leadero-spinner-size` 改为别名 `--leadero-spinner-size: var(--spinner-size);`（保持 ring 现有 `var(--leadero-spinner-size)` 引用不破，渐进迁移）。
  **在 shared.css 顶部新增唯一定义**（原散落在 agent.css:217、literature-search.css:439）：
  ```css
  @keyframes leadero-spin { to { transform: rotate(360deg); } }
  ```

- [ ] **Step 2: dialog 改引**

  `.leadero-dialog-overlay`（:547-556）：`background: var(--dialog-overlay-bg)`
  `.leadero-dialog`（:558-565）：`background: var(--dialog-bg); border-radius: var(--dialog-radius); padding: var(--dialog-padding);`

- [ ] **Step 3: 验证 + commit**

  ```bash
  git commit -am "refactor(shared): spinner/dialog 改引 token，移入 leadero-spin keyframes"
  ```

---

### Task 4: 新增 `.leadero-badge` + `.leadero-scroll`

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css`（追加到文件末尾，:964 后）

- [ ] **Step 1: 追加 badge 基类 + 配色 modifier**

```css
/* ── Badge ── */
.leadero-root .leadero-badge {
  display: inline-flex; align-items: center; gap: var(--space-0-5);
  padding: var(--badge-padding);
  border-radius: var(--badge-radius);
  font-size: var(--badge-font-size);
  font-weight: var(--badge-font-weight);
  white-space: nowrap;
}
.leadero-badge--blue   { background: var(--badge-blue-bg);   color: var(--badge-blue-fg); }
.leadero-badge--green  { background: var(--badge-green-bg);  color: var(--badge-green-fg); }
.leadero-badge--red    { background: var(--badge-red-bg);    color: var(--badge-red-fg); }
.leadero-badge--caramel{ background: var(--badge-caramel-bg);color: var(--badge-caramel-fg); }
.leadero-badge--brand  { background: var(--badge-brand-bg);  color: var(--badge-brand-fg); }
.leadero-badge--neutral{ background: var(--badge-neutral-bg);color: var(--badge-neutral-fg); }

/* ── Scrollbar (webkit) ── */
.leadero-root .leadero-scroll::-webkit-scrollbar { width: var(--scrollbar-width); }
.leadero-root .leadero-scroll::-webkit-scrollbar-thumb {
  background: var(--scrollbar-thumb); border-radius: var(--scrollbar-radius);
}
.leadero-root .leadero-scroll::-webkit-scrollbar-thumb:hover { background: var(--scrollbar-thumb-hover); }
.leadero-root .leadero-scroll { scrollbar-width: thin; scrollbar-color: var(--scrollbar-thumb) transparent; }
```

- [ ] **Step 2: 验证 + commit**

  Run: `npx tsc --noEmit`
  ```bash
  git commit -am "feat(shared): 新增 .leadero-badge + .leadero-scroll 原子类"
  ```

---

### Task 5: 迁移"标准小色块 badge"（范围裁剪，discovery 等 feature 专属 badge 保留）

**范围裁定（修正审核发现 H1/H2）**：全量 grep badge 类约 30+ 处/20+ 文件，但多数是各 feature 专属状态 badge（带专属配色/动画）。**本 task 只迁移"标准小色块 badge"**（纯着色 pill，无专属语义/动画）：
- `StatusBadge.tsx`（ui 通用）、cross-domain 的 `.tag`/`.domainBadge`/`.constraintTag`、`RecommendItem.tsx` 的 `recommend-item-badge`

**保留不迁移**（spec §2.2 已裁定 discovery 等专属色留 Semantic）：
- `discovery-status-badge`（`.mining` 带 `discovery-mining-pulse` 动画 + `--discovery-mining-bg/-text` 专属配色，强行映射到 `.leadero-badge--caramel` 会丢动画与语义）
- `discovery-entity-type-badge`/`-lib-badge`/`-source-badge`/`discovery-timeline-type-badge`（discovery 专属）
- `tool-badge`/`tool-call-arg-badge`/`brain-nav-extraction-badge`/`research-dash-*badge`/`tracking-status-badge`/`lit-imported-badge`/`pg-related-badge`/`scoreBadge` 等 feature 专属 badge —— 各 feature 视觉自洽，留各 feature 自行决定或长期保留

**Files:**
- `leadero-cross-domain.css`（`.tag`/`.domainBadge`/`.constraintTag`）+ `CandidateCard.tsx`
- `leadero-sidebar.css`（`recommend-item-badge`）+ `RecommendItem.tsx`
- `StatusBadge.tsx`

- [ ] **Step 1: 精确定位本 task 范围内的 badge**

  ```bash
  grep -rnE "className=\"[^\"]*\b(tag|domainBadge|constraintTag|recommend-item-badge|statusBadge)\b|\.constraintTag\b|\.recommend-item-badge\b|\.domainBadge\b" src/react/components/ addon/content/chat/react/ | grep -viE "discovery|tool-badge|brain-nav|research-dash|tracking-status|lit-imported|pg-related"
  ```

- [ ] **Step 2: CSS 定义侧——删自写，改引 `.leadero-badge--*`**

  例：`leadero-cross-domain.css` 的 `.constraintTag.compatible`/`.incompatible` 删自写块，tsx className 换 `leadero-badge leadero-badge--green`/`leadero-badge--red`。
  `leadero-sidebar.css` 的 `.recommend-item-badge.in-library` → `.leadero-badge--blue`。
  `StatusBadge.tsx` 内联样式或自有类 → `.leadero-badge--<语义色>`。

- [ ] **Step 3: 验证 + commit**

  Run: `grep -rn "constraintTag\|recommend-item-badge\|domainBadge" addon/content/chat/react/leadero-cross-domain.css addon/content/chat/react/leadero-sidebar.css` → 旧定义零命中
  视觉：cross-domain candidate/constraint、sidebar recommend、StatusBadge 显示正常
  ```bash
  git commit -am "refactor: 标准小色块 badge 迁移 .leadero-badge（discovery 等 feature 专属 badge 保留）"
  ```

**注**：未迁移的 feature 专属 badge 不强制，由各 feature 自行评估。

  Run: `grep -rn "discovery-status-badge\|domainBadge\|constraintTag\|recommend-item-badge" addon/ src/` → 旧类零命中（或仅剩注释）
  视觉：discovery/cross-domain/sidebar badge 显示正常
  ```bash
  git commit -am "refactor: 各页 badge 迁移到 .leadero-badge 原子类"
  ```

---

### Task 6: 各页迁移 scrollbar 引用（4 处 webkit）

**Files:**
- `leadero-thread.css:50-65`、`leadero-sidebar.css:120-123`、`leadero-literature-search.css:445-456`、`leadero-paper-graph-window.css:274-283`

- [ ] **Step 1: 每处删自写 `::-webkit-scrollbar` 块**

  四个文件各自删掉 scrollbar 的 `::-webkit-scrollbar*` 规则块。

- [ ] **Step 2: 在滚动容器选择器上加 `.leadero-scroll` 类**

  - thread：`.leadero-thread-view` → tsx 加 className `leadero-scroll`（或 CSS 写 `.leadero-thread-view.leadero-scroll`）
  - sidebar：`.sidebar-sessions` 同
  - literature：`.lit-results-list` 同
  - paper-graph：`.pg-related-list`/`.pg-right-panel` 同

  **优先**：tsx className 加 `leadero-scroll`（最干净）；若 tsx 不便改，CSS 写 `.leadero-root .leadero-thread-view { ... }` 保留，额外加一条 `.leadero-root .leadero-thread-view::-webkit-scrollbar { width: var(--scrollbar-width); }` 复用 token（不删选择器，只 token 化）。

- [ ] **Step 3: 验证 + commit**

  视觉：四处滚动条配色统一（消除 `--fill-quinary` vs `--fill-quarternary` 漂移）
  ```bash
  git commit -am "refactor: 4 处 scrollbar 迁移到 .leadero-scroll + token"
  ```

---

### Task 7: 删 keyframes 副本

**Files:**
- `leadero-agent.css:217-219`、`leadero-literature-search.css:439-441`、`leadero-cross-domain.css:248-250`（`spin` 别名）

- [ ] **Step 1: 删 agent.css / literature-search.css 的 `@keyframes leadero-spin`**

  Task 3 已在 shared 定义唯一份，这两处删。

- [ ] **Step 2: cross-domain 的 `@keyframes spin` + `.cdPane .spinner` 改引**

  `:248-250` 删 `@keyframes spin`；`:239-246` `.cdPane .spinner` 的 `animation: spin ...` → `animation: leadero-spin 0.6s linear infinite;`，并把该 spinner 改引 `--spinner-*` token（或直接换用 `.leadero-spinner` 类）。

- [ ] **Step 3: 验证 + commit**

  Run: `grep -rn "@keyframes leadero-spin\|@keyframes spin" addon/content/chat/react/` → 仅 shared.css 一处 `leadero-spin`，零 `spin`
  ```bash
  git commit -am "refactor: 删 keyframes 副本，统一 leadero-spin"
  ```

---

### Task 8: P2 独立审核

- [ ] **Step 1: 派独立子 agent 审核**

  范围：① shared.css 是否还有直引 Semantic 残留（应全引 Component token）② badge/scrollbar 迁移是否漏文件 ③ keyframes 是否真唯一 ④ 视觉有无回归
  审核依据：本 plan + spec §3

- [ ] **Step 2: 修复 + 验证**

- [ ] **Step 3: P2 完成，进入 P3**
