# Hub Spacing Unification — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unify all page/pane content area padding to `space-6 (24px)` via a new semantic token `--page-content-padding`, and fix Hub toolbar layer inconsistency.

**Architecture:** Add one semantic token to `leadero-tokens.css`, then replace hardcoded `var(--space-6)` / `var(--space-4)` padding values across 7 CSS files with `var(--page-content-padding)`. Also fix one toolbar padding inconsistency.

**Tech Stack:** CSS custom properties, existing design token system.

**Spec:** `docs/superpowers/specs/2026-07-10-hub-spacing-unification-design.md`

---

### Task 1: Add semantic token

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css` (near line 403, alongside `--card-padding`)

- [ ] **Step 1: Add `--page-content-padding` token**

In `leadero-tokens.css`, in the component semantic tokens section (after `--card-padding: var(--space-4);` around line 403), add:

```css
--page-content-padding: var(--space-6);  /* 页面/pane 内容区统一间距 */
```

- [ ] **Step 2: Build to verify no syntax error**

Run: `npm run build`
Expected: Build succeeds (exit 0)

- [ ] **Step 3: Commit**

```bash
git add addon/content/chat/react/leadero-tokens.css
git commit -m "feat(tokens): add --page-content-padding semantic token"
```

---

### Task 2: Replace hardcoded padding in independent window CSS files

**Files:**
- Modify: `addon/content/chat/react/leadero-brain.css` (line 139)
- Modify: `addon/content/chat/react/leadero-usage.css` (line 20)
- Modify: `addon/content/chat/react/leadero-research-dash.css` (line 197)
- Modify: `addon/content/chat/react/leadero-tracking.css` (line 15)
- Modify: `addon/content/chat/react/leadero-semantic.css` (line 7)
- Modify: `addon/content/chat/react/leadero-literature-search.css` (line 13)

- [ ] **Step 1: Replace all 6 files**

Each replacement is a direct `var(--space-6)` → `var(--page-content-padding)` or `var(--space-4)` → `var(--page-content-padding)`:

| File | Line | Before | After |
|------|------|--------|-------|
| `leadero-brain.css` | 139 | `padding: var(--space-6);` | `padding: var(--page-content-padding);` |
| `leadero-usage.css` | 20 | `padding: var(--space-6);` | `padding: var(--page-content-padding);` |
| `leadero-research-dash.css` | 197 | `padding: var(--space-6);` | `padding: var(--page-content-padding);` |
| `leadero-tracking.css` | 15 | `padding: var(--space-4) var(--space-6) var(--space-6);` | `padding: var(--space-4) var(--page-content-padding) var(--page-content-padding);` |
| `leadero-semantic.css` | 7 | `padding: var(--space-4);` | `padding: var(--page-content-padding);` |
| `leadero-literature-search.css` | 13 | `padding: var(--space-4);` | `padding: var(--page-content-padding);` |

- [ ] **Step 2: Build to verify**

Run: `npm run build`
Expected: Build succeeds

- [ ] **Step 3: Commit**

```bash
git add addon/content/chat/react/leadero-brain.css addon/content/chat/react/leadero-usage.css addon/content/chat/react/leadero-research-dash.css addon/content/chat/react/leadero-tracking.css addon/content/chat/react/leadero-semantic.css addon/content/chat/react/leadero-literature-search.css
git commit -m "refactor(tokens): use --page-content-padding in independent window CSS"
```

---

### Task 3: Replace hardcoded padding in Hub CSS + fix toolbar inconsistency

**Files:**
- Modify: `addon/content/chat/react/leadero-hub.css`

- [ ] **Step 1: Replace 3 pane content paddings + fix 1 toolbar padding**

| Selector | Line | Before | After |
|----------|------|--------|-------|
| `.hub-brain-content` | 1104 | `padding: var(--space-6);` | `padding: var(--page-content-padding);` |
| `.hub-following-domain-content` | 889 | `padding: var(--space-2) var(--space-4);` | `padding: var(--space-2) var(--page-content-padding);` |
| `.hub-research-method-selector` | 662 | `padding: var(--space-5) var(--space-6);` | `padding: var(--space-5) var(--page-content-padding);` |
| `.hub-research-filters` | 620 | `padding: var(--space-1) var(--space-3);` | `padding: var(--space-1) var(--space-4);` |

- [ ] **Step 2: Build to verify**

Run: `npm run build`
Expected: Build succeeds

- [ ] **Step 3: Commit**

```bash
git add addon/content/chat/react/leadero-hub.css
git commit -m "refactor(hub): unify pane content padding + fix research-filters toolbar spacing"
```

---

### Task 4: Visual verification

- [ ] **Step 1: Deploy and manually verify**

Run: `npm run rebuild` (Zotero must be closed first)

Verify in Hub:
- [ ] Brain pane: content has 24px padding from edges
- [ ] Research pane: method selector has 24px horizontal padding; filters toolbar matches other toolbars
- [ ] Following pane: domain list has 24px horizontal padding
- [ ] Graph pane: full-bleed canvas unchanged
- [ ] Search pane: Semantic/LiteratureSearch content areas have 24px padding

Verify in standalone windows:
- [ ] Brain/Usage/Research/Tracking windows: visual unchanged (same 24px)
- [ ] Semantic/LiteratureSearch windows: content areas slightly more spacious than before (16px → 24px)
