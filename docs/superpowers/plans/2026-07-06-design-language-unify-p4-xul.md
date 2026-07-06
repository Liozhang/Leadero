# P4: T3 Component Token + cron/preferences XUL 接入 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development or superpowers:executing-plans. Steps use `- [ ]` tracking.

**Goal:** T3 组件 token 化（empty/pagination/tag-input/searchable-select/context-menu/section-title/icon-button）；cron/preferences 两个 XUL 窗口接入主 token + shared，删自有 token 与自写按钮/表单；`.cron-*`→`.leadero-cron-*`。

**Architecture:** XUL 窗口通过 `xml-stylesheet`/`linkset` 直引 tokens+shared，根加 `.leadero-root`；shared 类在 XUL 下的 HTML 假设需实测验证（R2）；`--pref-*` 260 处迁移是最大工作量。

**Tech Stack:** CSS, XUL, React className.

**Spec:** `docs/superpowers/specs/2026-07-06-design-language-unify-design.md` §3(T3) + §5
**依赖:** P2 完成（shared 已就绪）

**验证基线:** `npx tsc --noEmit` + cron/preferences 在 Zotero 实际运行渲染/交互正常（XUL 验证不可省）。

**用户提示:** T3 部分可按需中止（spec §3）。

---

### Task 1: 定义 T3 Component token + shared 改引

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css`（Component 区块续）
- Modify: `addon/content/chat/react/leadero-shared.css`（empty/pagination/tag-input/searchable-select/context-menu/section-title/icon-button 各类）

- [ ] **Step 1: 追加 T3 token**

  **注**：`--fill-*`（含 `--fill-secondary`）是 **Zotero 原生 CSS 变量**，不在 tokens.css 定义（`utilities.css:389` 为其写 fallback 即反证），XUL 与 iframe 上下文均可用——下方 `--icon-btn-fg: var(--fill-secondary)` 等引用合法，无需在 tokens.css 补定义。

```css
  /* Empty state */
  --empty-padding: var(--space-8) var(--space-4);
  --empty-icon-size: var(--icon-2xl);
  --empty-title-size: var(--text-lg);
  --empty-fg: var(--fill-tertiary);
  /* Pagination */
  --pagination-gap: var(--space-2);
  --pagination-btn-padding: var(--space-1-5) var(--space-3);
  --pagination-active-bg: var(--accent-caramel-bg);
  --pagination-active-fg: var(--accent-caramel);
  /* Tag input */
  --taginput-border: var(--fill-quinary);
  --taginput-radius: var(--radius-md);
  --taginput-chip-bg: var(--accent-blue-bg);
  --taginput-chip-fg: var(--accent-blue);
  /* Searchable select */
  --combo-radius: var(--radius-lg);
  --combo-border: var(--fill-quinary);
  --combo-option-hover-bg: var(--accent-blue-bg);
  /* Context menu */
  --menu-bg: var(--material-sidepane);
  --menu-border: var(--fill-quinary);
  --menu-radius: var(--radius-md);
  --menu-item-hover-bg: var(--fill-senary);
  --menu-item-danger-fg: var(--accent-red);
  --menu-item-danger-hover-bg: var(--accent-red-bg);
  /* Section title */
  --section-title-size: var(--text-lg);
  /* Icon button */
  --icon-btn-radius: var(--radius-sm);
  --icon-btn-fg: var(--fill-secondary);
  --icon-btn-hover-bg: var(--fill-quinary);
```

- [ ] **Step 2: shared.css 对应类改引上述 token**

  - `.leadero-empty*`（:381-420）→ `--empty-*`
  - `.leadero-pagination*`（:506-544）→ `--pagination-*`
  - `.leadero-tag-input*`（:737-786）→ `--taginput-*`
  - `.searchable-select*`（:803-906）→ `--combo-*`
  - `.leadero-context-*`（:909-953）→ `--menu-*`
  - `.leadero-section-title`（:728-734）→ `--section-title-size`
  - `.icon-only`/`.icon-button`（:270-299）→ `--icon-btn-*`

- [ ] **Step 3: 验证 + commit**

  Run: `npx tsc --noEmit`
  ```bash
  git commit -am "feat(tokens+shared): T3 组件 token 化"
  ```
  **（用户可选中止点：T3 完成，若觉过度可停在此 task 后）**

---

### Task 2: cronDialog.xhtml 接入主 token + shared

**Files:**
- Modify: `addon/content/cron/cronDialog.xhtml`（xml-stylesheet + 根类）
- Modify: `addon/content/cron/cronDialog.css`（删自有 token/dark/按钮表单，改 `.leadero-cron-*`）
- Modify: `addon/content/cron/cronDialog.js`（根容器加 `.leadero-root` 类，className 引用同步）

- [ ] **Step 1: xhtml 补引 shared.css**

  `cronDialog.xhtml:6-7` 已有 tokens.css 的 `<?xml-stylesheet?>`，紧接补：
  ```xml
  <?xml-stylesheet href="chrome://leadero/content/chat/react/leadero-shared.css" type="text/css"?>
  ```

- [ ] **Step 2: 确认根容器已有 `.leadero-root` 类（无需新增）**

  `cronDialog.xhtml:23` 已是 `<html:div id="leadero-cron-root" class="leadero-root">`。**跳过此步**，仅确认存在（审核修正：plan 原写的"加类"是已完成项）。

- [ ] **Step 3: 删 cronDialog.css 重复 token + dark 块**

  - `:11-18` 的 `--text-base`/`--accent-blue` 等 token 定义（`--text-base` 真实在 `:17`）：已在 P1 Task 2 处理 `--text-base-dialog`；其余 token 定义全删（由主 token 提供）
  - `:339-351` dark 块全删（主 token dark 块覆盖）
  - `:152-191` `.cron-btn`/`.cron-btn--primary`/`--danger`/`--header` 全删 → 换 shared 的 `.variant-solid`/`.variant-outline`/`.variant-error` 等
  - `:224-297` `.cron-form-input`/`.cron-select`/`.cron-time-input`/`.cron-number-input` 全删 → 换 `.leadero-form-input`/`.leadero-form-select`

- [ ] **Step 4: `.cron-*` → `.leadero-cron-*`（保留的语义类）**

  cronDialog.css 内剩余的 `.cron-*`（非按钮表单的结构类）改名 `.leadero-cron-*`；同步 xhtml/js 的 class 引用。**含 `cron-form-feedback`/`cron-form-feedback--error`/`--success`**（css `:321-333` 定义，`cronDialog.js:548,557` 动态生成）—— css 改名 + js 字符串改名两处都要改。

- [ ] **Step 5: 验证 + commit**

  Run: `npx tsc --noEmit`
  **XUL 实测**（R2 关键）：在 Zotero 打开 cron 定时对话框，验证：
  - 按钮/表单渲染正常（shared 类在 XUL 下生效）
  - `:focus-visible` 焦点环是否显示（XUL `<button>` 与 HTML `<button>` 行为差异）
  - dark 模式切换
  若 shared 类在 XUL 不生效，加 XUL 适配注释块（隔离，不污染 shared 主体）。
  ```bash
  git commit -am "refactor(cron): 接入主 token+shared，删自有 token/按钮表单，.cron-*→.leadero-cron-*"
  ```

---

### Task 3: preferences.xhtml 接入主 token + shared

**Files:**
- Modify: `addon/content/preferences.xhtml`（linkset + 根类）
- Modify: `addon/content/css/preferences.css`（迁移 260 处 `--pref-*`）
- Modify: 相关 pref js/xul 的 class 引用

- [ ] **Step 1: xhtml linkset 加 tokens + shared**

  `preferences.xhtml:1-3` 的 `<linkset>` 内补：
  ```xml
  <html:link rel="stylesheet" href="chrome://leadero/content/chat/react/leadero-tokens.css"/>
  <html:link rel="stylesheet" href="chrome://leadero/content/chat/react/leadero-shared.css"/>
  ```

- [ ] **Step 2: 根容器加 `.leadero-root` 类**

  定位 preferences 根元素（`<prefpane>` 或 `<vbox>`），class 加 `leadero-root`。

- [ ] **Step 3: 迁移 `--pref-*` token（全量 260 处 = preferences.css 232 + preferences.xhtml 27 + leadero-itemtree.css 1）**

  先建映射表：
  ```bash
  grep -oE "\-\-pref-[a-z0-9-]+" addon/content/css/preferences.css | sort -u
  ```
  按语义映射到主 token：
  | `--pref-*` | 主 token |
  |---|---|
  | `--pref-radius-sm/base/lg`（错位） | `--radius-xs/sm/md`（按 spec §1.1 错位修正） |
  | `--pref-space-*` | `--space-*`（主源同名） |
  | `--pref-text-*` | `--text-*` |
  | `--pref-accent-*` | `--accent-*` |
  | `--pref-fill-*` | `--fill-*` |
  | XUL 特有（无主 token 对应） | 保留为 `--leadero-pref-*`（加 leadero- 前缀，明示 XUL 域专属） |

  preferences.css 内每个 `var(--pref-xxx)` → `var(--<主 token>)`；删 `:1-83` 的 `--pref-*` 定义块（保留 XUL 特有项并改名）。
  preferences.xhtml 的 27 处 `--pref-*` 同步替换；`leadero-itemtree.css` 的 1 处同样替换。
  **补删 dark 块**（spec §2.4）：`preferences.css:87-105` 的 `@media (prefers-color-scheme: dark) { :root { --pref-danger-color ... } }` 整块删（主 token 的 dark 已覆盖）。

- [ ] **Step 4: 自写按钮/表单换 shared 类**

  preferences.css 内自写按钮/表单样式（若有）删，xhtml 元素 class 换 `.variant-*`/`.leadero-form-*`（XUL 实测验证）。

- [ ] **Step 5: 验证 + commit**

  Run: `npx tsc --noEmit`
  Run: `grep -c "\-\-pref-" addon/content/css/preferences.css addon/content/preferences.xhtml` → 仅剩 XUL 特有项
  **XUL 实测**：Zotero 偏好窗打开 Leadero 页，验证布局/间距/圆角/字号无回归
  ```bash
  git commit -am "refactor(preferences): 接入主 token+shared，迁移 --pref-* 到主 token"
  ```

---

### Task 4: P4 独立审核 + 整体收尾

- [ ] **Step 1: 派独立子 agent 审核 P4**

  范围：① cron/preferences 接入后 XUL 渲染正常 ② `--pref-*` 迁移无遗漏 ③ `.cron-*` 改名完整 ④ XUL 适配块（若有）是否隔离
  审核依据：本 plan + spec §5

- [ ] **Step 2: 整体回归（P1-P4 全量）**

  - `npx tsc --noEmit` 零错误
  - 全部 13 窗口（11 React iframe + cron + preferences）light/dark 视觉过一遍
  - 独立子 agent 做全量设计语言一致性审核

- [ ] **Step 3: 更新 CLAUDE.md / memory（如有新规范需记录）**

  如三层 token 架构、命名规范成为长期约定，写入 `memory/` 或 CLAUDE.md 对应章节。

- [ ] **Step 4: P4 完成，设计语言统一收工**
