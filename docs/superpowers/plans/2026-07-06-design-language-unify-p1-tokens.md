# P1: Token 三层重构 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `leadero-tokens.css` 从两层（Primitive+Semantic 混合）重构为显式三层（Primitive → Semantic → Component），消除 token 多源与 dark 值冲突，定义 T1/T2 Component token 供 P2 消费。

**Architecture:** tokens.css 内按三层重组；Semantic 全部改引 Primitive；同义命名收敛（红 4→2）；legacy alias 直接删（grep→迁移→删三步）；utilities.css fallback 块**分层处理而非整块删**（fill 兜底保留、accent 对齐、重复 dark 删）；Component 层定义 T1/T2。

**Tech Stack:** CSS custom properties, Zotero 7/8/9 iframe + XUL.

**Spec:** `docs/superpowers/specs/2026-07-06-design-language-unify-design.md`

**验证基线（每个 task 都跑）:** `npx tsc --noEmit` 零错误 + dark/light 视觉对比无回归。

---

### Task 1: 新增 Primitive 层 + Semantic 改引

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css:89-137`（accent 区）+ `:150-163`（graph 色）

- [ ] **Step 1: 在 `.leadero-root {` 开头（行 22 前）插入 Primitive 区块**

```css
  /* ── Layer 1: Primitive（原始值；只被 Semantic 引用）── */
  --color-blue-500: #2ea8e5;
  --color-red-600:  #dc2626;
  --color-green-500:#22c55e;
  --color-amber-500:#f59e0b;
  --color-brand:    #b5343a;
  --color-caramel:  #b45309;
  /* graph level/edge primitives */
  --color-level-L1: #dc2626;
  --color-level-L2: #f59e0b;
  --color-level-L3: #2ea8e5;
  --color-level-L4: #7c3aed;
```

- [ ] **Step 2: Semantic 改引 Primitive（替换直赋 hex）**

  把 `:90` `--accent-blue: #2ea8e5;` → `--accent-blue: var(--color-blue-500);`
  把 `:91` `--accent-yellow: #f59e0b;` → `--accent-yellow: var(--color-amber-500);`
  把 `:133` `--accent-red: #dc2626;` → `--accent-red: var(--color-red-600);`
  把 `:134` `--accent-green: #22c55e;` → `--accent-green: var(--color-green-500);`
  把 `:159` `--level-L1..L4` 四个 → `var(--color-level-L1..L4)`
  把 `:297` `--leadero-brand: #b5343a;` → `var(--color-brand)`
  把 `:302` `--accent-caramel: #b45309;` → `var(--color-caramel)`

  **不改**：`--usage-segment-*`、`--discovery-*`、`--adapter-*`、`--type-*`（一次性使用，留 Semantic 直赋，spec §2.2 选项 A）

- [ ] **Step 3: dark 块同步改引**

  `:356` `--accent-blue: #5cc4f0;` 保留（dark 直接赋原值，不再经 primitive——dark 是 primitive 层的 override 候选，但选项 A 下允许 dark 直赋）
  `:358` `--accent-green: #4ade80;` 保留
  `:360` `--accent-red: #f87171;` 保留
  `:387` `--accent-caramel: #d97706;` 保留
  `:396` `--leadero-brand: #d97078;` 保留

- [ ] **Step 4: 验证 + commit**

  Run: `npx tsc --noEmit` → Expected: 零错误
  视觉：打开 chat 窗口 light/dark 切换，accent 蓝/红/绿/brand/caramel 颜色不变
  ```bash
  git add addon/content/chat/react/leadero-tokens.css
  git commit -m "refactor(tokens): 拆 Primitive 层，Semantic 改引 primitive"
  ```

---

### Task 2: 修 P0 — `--accent-blue` dark 对齐 + `--text-base` cron 重命名

**Files:**
- Modify: `addon/content/chat/react/leadero-utilities.css:428`
- Modify: `addon/content/cron/cronDialog.css:13,348`

- [ ] **Step 1: utilities.css dark fallback 的 accent 对齐主源**

  `:428` `--accent-blue: #4db8e8;` → `--accent-blue: #5cc4f0;`（对齐 tokens.css:356）
  同块 `:429` 附近若有 `--accent-green`/`--accent-red` dark fallback 值，逐一核对对齐 tokens.css dark 块（`:358` `#4ade80`、`:360` `#f87171`）

- [ ] **Step 2: cron 的 `--text-base` 覆盖重命名**

  `cronDialog.css:13` `--text-base: 15px;` → `--text-base-dialog: 15px;`
  Run: `grep -rn "var(--text-base" addon/content/cron/` → 确认 cron 内引用点，全部改 `var(--text-base-dialog)`

- [ ] **Step 3: cron dark 块 accent 对齐**

  `cronDialog.css:348` `--accent-blue: #4db8e8;` → `#5cc4f0;`（对齐主源）

- [ ] **Step 4: 验证 + commit**

  Run: `npx tsc --noEmit` → 零错误
  视觉：chat iframe 与 cron dialog 同处 dark，蓝主色一致
  ```bash
  git add addon/content/chat/react/leadero-utilities.css addon/content/cron/cronDialog.css
  git commit -m "fix(tokens): 对齐 accent-blue dark 单一源 #5cc4f0，重命名 cron --text-base-dialog"
  ```

---

### Task 3: utilities.css fallback 块分层处理（修正 spec §2.4）

**Files:**
- Modify: `addon/content/chat/react/leadero-utilities.css:402-416`（dark 重复块）

- [ ] **Step 1: 删 dark 块里与主源重复的项**

  `:402-416` 的 `@media dark { .leadero-root { ... } }` 块内，删除：
  - `--color-scrollbar` / `--color-scrollbar-background`（tokens.css:235-236 已有，但 dark override 主源未定义——**保留这两行**，移到 tokens.css dark 块）
  - `--shadow-sm/md/lg/panel`（:407-410）→ **删**，移到 tokens.css dark 块（主源 dark 未覆盖 shadow，本次补上）
  - `--doc-table-alt-bg`（:411）→ 删，移 tokens.css dark
  - `--accent-red-bg` / `--accent-green-bg` / `--accent-yellow-bg`（:412-414）→ **删**（tokens.css:359-361 dark 块已有）
  - `--accent-yellow-text`（:415）→ 删（tokens.css:365 dark 已有）

- [ ] **Step 2: 把该保留的 dark override 搬进 tokens.css dark 块**

  在 `tokens.css:342 @media dark { .leadero-root { ... } }` 内补：
  ```css
    --color-scrollbar: rgba(255, 255, 255, 0.3);
    --color-scrollbar-background: transparent;
    --shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.2);
    --shadow-md: 0 2px 8px rgba(0, 0, 0, 0.25);
    --shadow-lg: 0 4px 16px rgba(0, 0, 0, 0.3);
    --shadow-panel: -4px 0 20px rgba(0, 0, 0, 0.3);
    --doc-table-alt-bg: rgba(255, 255, 255, 0.03);
  ```

- [ ] **Step 3: 保留 `:not(.theme-injected)` fallback 块（行 387-400, 419-435）**

  **不动**——这是"非 Zotero 上下文"兜底（fill/material/accent 的 standalone 值）。仅确认 `:428` `--accent-blue` 已在 Task 2 对齐。

- [ ] **Step 4: 验证 + commit**

  Run: `npx tsc --noEmit`；视觉：dark 模式 shadow/scrollbar 无回归
  ```bash
  git add addon/content/chat/react/leadero-tokens.css addon/content/chat/react/leadero-utilities.css
  git commit -m "refactor(tokens): utilities dark 重复项归并主源，保留 theme-injected fallback"
  ```

---

### Task 4: 同义清理 — 红 4→2

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css:106-108`
- Migrate: 11 处 legacy alias 引用（见 Task 5 同批处理，本 task 只删红别名）

- [ ] **Step 1: 精确定位 `--fill-danger` / `--color-danger` 引用**

  Run: `grep -rn "var(--fill-danger)\|var(--color-danger)" addon/ src/`
  记录每处文件:行号

- [ ] **Step 2: 迁移引用 → `var(--color-error)`**

  每处 `var(--fill-danger)` / `var(--color-danger)` → `var(--color-error)`（`--color-error` 已在 tokens.css:107 定义为 `var(--accent-red)`）

- [ ] **Step 3: 删冗余别名定义**

  `tokens.css:106` `--fill-danger: var(--accent-red);` → 删
  `tokens.css:108` `--color-danger: var(--accent-red);` → 删
  保留 `:107` `--color-error: var(--accent-red);`

- [ ] **Step 4: 验证 + commit**

  Run: `grep -rn "fill-danger\|color-danger" addon/ src/` → Expected: 零命中
  Run: `npx tsc --noEmit`
  ```bash
  git commit -am "refactor(tokens): 红 4→2 收敛，删 --fill-danger/--color-danger"
  ```

---

### Task 5: legacy alias 直接删（8 个，grep→迁移→删 三步）

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css:102-110`
- Migrate: Task 5 实际 4 处/3 文件（`leadero-agent.css:347` `--border-primary`、`leadero-semantic.css:130` `--fill-warning`、`leadero-tool-display.css:499` `--bg-primary` + `:534` `--accent-primary`）。**注**：`--fill-danger`（`leadero-sidebar.css:136`）与 `--color-danger`（`preferences.css:529`/`:539`/`:1098`、`prefUtils.ts:26`、`prefProviderFieldSave.ts:22`）是红别名，归 **Task 4** 处理（迁移到 `--color-error`）。

- [ ] **Step 1: 逐个 grep 定位（每个 alias 一条命令）**

  ```bash
  for a in color-background bg-primary accent-primary fill-warning border-primary; do
    echo "=== $a ==="; grep -rn "var(--$a)" addon/ src/
  done
  ```

- [ ] **Step 2: 按映射迁移引用**

  | 旧 alias | 迁移到 |
  |---|---|
  | `--color-background` | `--fill-primary` |
  | `--bg-primary` | `--material-sidepane` |
  | `--accent-primary` | `--accent-blue` |
  | `--fill-warning` | `--accent-yellow-text` |
  | `--border-primary` | `--fill-quarternary` |

  每处 `var(--<old>)` → `var(--<new>)`。`leadero-tool-display.css` × 2、`leadero-agent.css`、`leadero-semantic.css` 逐一改（preferences.css 与 2 个 ts 文件是红别名，归 Task 4）。

- [ ] **Step 3: 删 alias 定义**

  `tokens.css:102-110` 删除 `--color-background`/`--bg-primary`/`--accent-primary`/`--fill-warning`/`--border-primary` 五行（保留 `--color-error`/`--accent-red`）

- [ ] **Step 4: 验证 + commit**

  Run: `grep -rn "var(--color-background)\|var(--bg-primary)\|var(--accent-primary)\|var(--fill-warning)\|var(--border-primary)" addon/ src/` → 零命中
  Run: `npx tsc --noEmit`
  视觉：chat/preferences 各页无色块丢失
  ```bash
  git commit -am "refactor(tokens): 删 5 个 legacy alias，消费方迁移到规范 token"
  ```

---

### Task 6: 定义 Component token T1（按钮/badge/表单/card）

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css`（在 Semantic 后、`:337 }` 前新增 Component 区块）

- [ ] **Step 1: 追加 T1 Component token**

```css
  /* ── Layer 3: Component（T1）── */
  /* Button shared */
  --btn-radius: var(--radius-md);
  --btn-font-size: var(--text-base);
  --btn-gap: var(--space-1-5);
  --btn-disabled-opacity: var(--opacity-disabled);
  --btn-padding-compact: var(--space-0-5) var(--space-1-5);
  --btn-padding-md: var(--space-1-5) var(--space-3);
  --btn-padding-base: var(--space-2) var(--space-4);
  /* Button: solid */
  --btn-solid-bg: var(--accent-caramel);
  --btn-solid-fg: var(--text-on-accent);
  --btn-solid-hover-bg: var(--accent-caramel-hover);
  --btn-solid-active-bg: var(--accent-caramel-active);
  /* Button: surface */
  --btn-surface-bg: var(--fill-quarternary);
  --btn-surface-fg: var(--fill-secondary);
  --btn-surface-hover-bg: var(--fill-tertiary);
  --btn-surface-active-bg: var(--fill-quinary);
  /* Button: surface-light */
  --btn-surface-light-bg: var(--fill-quinary);
  --btn-surface-light-hover-bg: var(--fill-quarternary);
  /* Button: outline */
  --btn-outline-bg: transparent;
  --btn-outline-fg: var(--fill-secondary);
  --btn-outline-hover-bg: var(--fill-quinary);
  /* Button: subtle */
  --btn-subtle-bg: var(--fill-senary);
  --btn-subtle-fg: var(--fill-secondary);
  --btn-subtle-hover-bg: var(--fill-quinary);
  /* Button: ghost */
  --btn-ghost-fg: var(--fill-secondary);
  --btn-ghost-hover-bg: var(--fill-senary);
  /* Badge */
  --badge-padding: var(--space-0-5) var(--space-1-5);
  --badge-radius: var(--radius-sm);
  --badge-font-size: var(--text-2xs);
  --badge-font-weight: 500;
  --badge-blue-bg: var(--accent-blue-bg);
  --badge-blue-fg: var(--accent-blue);
  --badge-green-bg: var(--accent-green-bg);
  --badge-green-fg: var(--accent-green);
  --badge-red-bg: var(--accent-red-bg);
  --badge-red-fg: var(--accent-red);
  --badge-caramel-bg: var(--accent-caramel-bg);
  --badge-caramel-fg: var(--accent-caramel);
  --badge-brand-bg: var(--leadero-brand-bg);
  --badge-brand-fg: var(--leadero-brand);
  --badge-neutral-bg: var(--fill-quinary);
  --badge-neutral-fg: var(--fill-secondary);
  /* Form input */
  --input-bg: var(--material-sidepane);
  --input-border: var(--fill-quinary);
  --input-fg: var(--fill-primary);
  --input-placeholder-fg: var(--fill-tertiary);
  --input-focus-border: var(--accent-blue);
  --input-focus-ring: var(--focus-ring);
  --input-radius: var(--radius-md);
  --input-padding: var(--space-2) var(--space-2-5);
  /* Card */
  --card-bg: var(--fill-senary);
  --card-border: var(--fill-quinary);
  --card-radius: var(--radius-md);
  --card-padding: var(--space-4);
  --card-hover-border: var(--fill-tertiary);
  --card-hover-shadow: var(--shadow-md);
```

- [ ] **Step 2: 验证 + commit**

  Run: `npx tsc --noEmit`（定义不影响现有消费方，shared 仍直引 Semantic）
  ```bash
  git commit -am "feat(tokens): 定义 T1 Component token（按钮/badge/表单/card）"
  ```

---

### Task 7: 定义 Component token T2（scrollbar/spinner/dialog）

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css`（Component 区块续）

- [ ] **Step 1: 追加 T2 token**

```css
  /* Scrollbar */
  --scrollbar-width: 6px;
  --scrollbar-thumb: var(--fill-quinary);
  --scrollbar-thumb-hover: var(--fill-quarternary);
  --scrollbar-radius: 3px;
  /* Spinner */
  --spinner-size: var(--icon-md);
  --spinner-border: var(--fill-quinary);
  --spinner-top: var(--accent-blue);
  /* Dialog */
  --dialog-overlay-bg: var(--overlay-bg);
  --dialog-bg: var(--material-sidepane);
  --dialog-radius: var(--radius-xl);
  --dialog-padding: var(--space-6);
```

- [ ] **Step 2: 验证 + commit**

  Run: `npx tsc --noEmit`
  ```bash
  git commit -am "feat(tokens): 定义 T2 Component token（scrollbar/spinner/dialog）"
  ```

---

### Task 8: P1 独立审核

- [ ] **Step 1: 派独立子 agent 审核（不同 agent，禁止自写自审）**

  审核范围：① 三层划分是否纯净（Primitive 只被 Semantic 引用、Semantic 只被 Component 引用）② dark 是否只落 Semantic ③ legacy alias 是否删净且消费方无遗漏 ④ utilities fallback 保留是否合理
  审核依据：本 plan + spec §2

- [ ] **Step 2: 修复审核发现的问题，重新验证**

- [ ] **Step 3: P1 完成，进入 P2**
