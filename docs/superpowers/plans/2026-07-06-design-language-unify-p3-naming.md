# P3: 命名/作用域统一 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development or superpowers:executing-plans. Steps use `- [ ]` tracking.

**Goal:** 选择器统一为 `.leadero-<feature>-*` kebab-case；cross-domain camelCase→kebab；`.brain-*`/`.pg-*` 前缀对齐；tsx className 同步。

**Architecture:** 每个 feature 一组 task：CSS 选择器改名 + tsx className 同步改名；用 grep 保证全引用覆盖；`.leadero-root` 作用域保留。

**Tech Stack:** CSS, React className (tsx).

**Spec:** `docs/superpowers/specs/2026-07-06-design-language-unify-design.md` §4
**依赖:** P2 完成（避免与 badge/scrollbar 迁移的 className 改动冲突）

**验证基线:** `npx tsc --noEmit` + 受影响窗口渲染正常（样式不丢）。

---

### Task 1: cross-domain camelCase → kebab（css + 4 tsx）

**Files:**
- Modify: `addon/content/chat/react/leadero-cross-domain.css`（全文 camelCase 选择器）
- Modify: `src/react/components/CrossDomain/` 全部 7 个 tsx：`AnalysisReportView.tsx`、`CandidateCard.tsx`、`ProblemInputView.tsx`、`CrossDomainPane.tsx`、`ReasoningChain.tsx`、`SessionListPanel.tsx`、`DiscussionView.tsx`

- [ ] **Step 1: 列出全量 camelCase 选择器映射**

  Run: `grep -oE "\.[a-z][a-zA-Z]+" addon/content/chat/react/leadero-cross-domain.css | sort -u`
  预期命中：`.cdPane`、`.candidateCard`、`.analysisReport`、`.sessionList`、`.sessionListHeader`、`.newBtn`、`.sessionListItems`、`.sessionItem`、`.empty`、`.layout`、`.sidebar`、`.main`、`.problemTextarea`、`.submitBtn`、`.domainBadge`、`.constraintTag`、`.saveEntityBtn`、`.discussionInput`...

- [ ] **Step 2: 按映射规则转换（cross-domain.css 实测 72 个 camelCase 选择器，逐一列表不可行，用规则机械映射）**

  **规则**：`.camelCase` → `.leadero-cd-<kebab-case>`
  - camelCase 转 kebab：`candidateCard`→`candidate-card`、`sessionListHeader`→`session-list-header`、`feasibilityScore`→`feasibility-score`
  - 统一加前缀 `leadero-cd-`
  - 示例：`.cdPane`→`.leadero-cd-pane`、`.candidateCard`→`.leadero-cd-candidate-card`、`.analysisProgress`→`.leadero-cd-analysis-progress`、`.scoreBadge`→`.leadero-cd-score-badge`、`.coreIdea`→`.leadero-cd-core-idea`

  **状态类裁定（单一方案，消除歧义）**：`.active`/`.analyzing`/`.draft`/`.completed`/`.archived` 等状态修饰类 → `.is-active`/`.is-analyzing`/`.is-draft`/`.is-completed`/`.is-archived`（`.is-*` 前缀，与 spec §4 BEM modifier 一致），保留为独立状态类，不并入父类。

  作用域前缀同步：`.leadero-root.cdPane` → `.leadero-root.leadero-cd-pane`。

- [ ] **Step 3: 改 CSS 选择器（全局替换）**

  cross-domain.css 内每个选择器按映射改名。`.leadero-root.cdPane` → `.leadero-root.leadero-cd-pane`。

- [ ] **Step 4: 同步改 7 个 tsx 的 className**

  Run: `grep -rnE 'className="[^"]*[a-z][A-Z]|className=["'\''][^"'\'']* (active|analyzing|draft|completed|archived)\b' src/react/components/CrossDomain/`
  （列出所有 camelCase className + 状态类）
  每处按 Step 2 规则改（camelCase → `leadero-cd-kebab`，状态类 → `.is-*`）。

- [ ] **Step 5: 验证 + commit**

  Run: `grep -rn "candidateCard\|cdPane\|analysisReport\|constraintTag\|submitBtn\|problemTextarea" addon/content/chat/react/leadero-cross-domain.css src/react/components/CrossDomain/` → 零命中（旧名）
  Run: `npx tsc --noEmit`
  视觉：cross-domain 窗口各视图样式不丢
  ```bash
  git add addon/content/chat/react/leadero-cross-domain.css src/react/components/CrossDomain/
  git commit -m "refactor(cross-domain): camelCase 选择器统一为 .leadero-cd-* kebab"
  ```

---

### Task 2: `.brain-*` → `.leadero-brain-*`（css + 8 tsx）

**Files:**
- Modify: `addon/content/chat/react/leadero-brain.css`、`leadero-brain-concept.css`、`leadero-brain-graph.css`
- Modify: `src/react/components/Brain/`（BrainDashboard、BrainOverview、BrainInsightsTab、BrainConceptsTab、BrainLensTab、ForceGraph、ExtractionPanel、PaperGraph）

- [ ] **Step 1: 全量定位 brain- 选择器与 className**

  Run: `grep -oE "\.brain-[a-z-]+" addon/content/chat/react/leadero-brain*.css | sort -u`
  Run: `grep -rn "className=\"[^\"]*brain-" src/react/components/Brain/`

- [ ] **Step 2: 改 CSS 选择器**

  三个 brain css 文件内每个 `.brain-xxx` → `.leadero-brain-xxx`。
  **注意**：`:18-43` 的 `--brain-*` 局部 token 变量名**保留**（是 token 不是 class，spec §2.2 允许的局部语义层）。

- [ ] **Step 3: 同步改 8 个 tsx className**

  每个 `className="brain-xxx ..."` → `className="leadero-brain-xxx ..."`

- [ ] **Step 4: 验证 + commit**

  Run: `grep -rn "className=\"[^\"]*\bbrain-" src/react/components/Brain/` → 零命中
  Run: `grep -c "\.brain-" addon/content/chat/react/leadero-brain*.css` → 仅 `--brain-*` 变量行（无选择器）
  Run: `npx tsc --noEmit`
  视觉：brain 窗口各 tab 样式不丢
  ```bash
  git commit -am "refactor(brain): .brain-* → .leadero-brain-* 前缀对齐"
  ```

---

### Task 3: `.pg-*` → `.leadero-pg-*`（css + 4 tsx）

**Files:**
- Modify: `addon/content/chat/react/leadero-paper-graph-window.css`
- Modify: `src/react/components/PaperGraph/`（PaperGraphWindow、DetailPanel、RelatedPanel）、`src/react/components/Graph/PaperGraphSection.tsx`

- [ ] **Step 1: 全量定位 pg- 选择器与 className**

  Run: `grep -oE "\.pg-[a-z-]+" addon/content/chat/react/leadero-paper-graph-window.css | sort -u`
  Run: `grep -rn "className=\"[^\"]*\bpg-" src/react/components/PaperGraph/ src/react/components/Graph/`

- [ ] **Step 2: 改 CSS 选择器**

  `.pg-xxx` → `.leadero-pg-xxx`。
  **注意**：`--pg-*` token 变量（如 `--pg-left-width`，tokens.css:315-316）保留（是 token）。

- [ ] **Step 3: 同步改 tsx className**

- [ ] **Step 4: 验证 + commit**

  Run: `grep -rn "className=\"[^\"]*\bpg-" src/react/components/PaperGraph/ src/react/components/Graph/` → 零
  Run: `npx tsc --noEmit`
  视觉：paper-graph 窗口样式不丢
  ```bash
  git commit -am "refactor(paper-graph): .pg-* → .leadero-pg-* 前缀对齐"
  ```

---

### Task 4: P3 独立审核

- [ ] **Step 1: 派独立子 agent 审核**

  范围：① CSS 选择器与 tsx className 是否一一对应（无漏改、无悬空选择器）② `.leadero-root` 作用域是否保留 ③ 状态类（.active 等）是否合理处理 ④ 三个 feature 视觉无回归
  审核依据：本 plan + spec §4

- [ ] **Step 2: 修复 + 验证**

- [ ] **Step 3: P3 完成，进入 P4**
