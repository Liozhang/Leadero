# Easing Curves & Soft-Focus Shadow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace all browser-default easing with a 3-tier custom cubic-bezier system and rewrite shadow tokens with soft-focus values, making Leadero's interactions feel like paper under natural light.

**Architecture:** Pure CSS token change. New easing tokens and updated shadow tokens in `leadero-tokens.css` propagate to all components automatically. Animation `timing-function` declarations in 8 component CSS files are updated to reference the new tokens.

**Tech Stack:** CSS custom properties (variables), cubic-bezier easing functions

---

## File Map

| File | Responsibility |
|------|---------------|
| `addon/content/chat/react/leadero-tokens.css` | Define 3 easing tokens + 1 new transition token + rewrite 4 shadow tokens |
| `addon/content/chat/react/leadero-timeline.css` | Update 3 animation timing declarations |
| `addon/content/chat/react/leadero-sidebar.css` | Update 1 animation timing declaration |
| `addon/content/chat/react/leadero-utilities.css` | Update 6 animation timing declarations |
| `addon/content/chat/react/leadero-shared.css` | Update 1 animation timing declaration |
| `addon/content/chat/react/leadero-header.css` | Update 1 animation timing declaration |
| `addon/content/chat/react/leadero-input.css` | Update 9 animation timing declarations |
| `addon/content/chat/react/leadero-discovery.css` | Verify only loop/pulse (unchanged) |
| `addon/content/chat/react/leadero-usage.css` | Verify only loop/pulse (unchanged) |
| `addon/content/chat/react/leadero-agent.css` | Update 2 animation timing declarations |
| `addon/content/chat/react/leadero-layout.css` | Update 1 animation timing declaration |
| `addon/content/chat/react/leadero-cards.css` | Update 1 animation timing declaration |
| `addon/content/chat/react/leadero-brain.css` | Update 1 animation timing declaration |

---

### Task 1: Add easing tokens and update shadow tokens

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css:79-83` (shadow tokens)
- Modify: `addon/content/chat/react/leadero-tokens.css:173-176` (transition tokens)

- [ ] **Step 1: Add 3 easing tokens after the Transitions section**

Insert after line 176 (`--transition-normal: 0.2s ease;`):

```css
  /* ── Easing curves ── */
  --ease-decelerate: cubic-bezier(0.05, 0.7, 0.1, 1);   /* entrance: fast start, soft landing */
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);           /* interaction: Material-style decel */
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);    /* micro: slight overshoot */
```

- [ ] **Step 2: Update transition tokens to reference new easing**

Replace lines 174-176:

```css
  /* ── Transitions ── */
  --transition-instant: 0.05s var(--ease-standard);
  --transition-fast: 0.12s var(--ease-decelerate);
  --transition-normal: 0.2s var(--ease-decelerate);
  --transition-spring: 0.35s var(--ease-spring);
```

- [ ] **Step 3: Rewrite shadow tokens with soft-focus values**

Replace lines 80-83:

```css
  /* ── Shadows: soft-focus (larger blur, lower opacity = natural paper shadow) ── */
  --shadow-sm: 0 1px 6px rgba(0,0,0,0.06);
  --shadow-md: 0 2px 12px rgba(0,0,0,0.07);
  --shadow-lg: 0 4px 24px rgba(0,0,0,0.09);
  --shadow-panel: -4px 0 32px rgba(0, 0, 0, 0.08);
```

- [ ] **Step 4: Verify build includes changes**

Run: `npm run build` (or project build command)
Expected: Build succeeds, token file in build output contains new easing tokens and updated shadow values.

- [ ] **Step 5: Commit**

```bash
git add addon/content/chat/react/leadero-tokens.css
git commit -m "feat(tokens): add 3-tier easing curves and soft-focus shadows"
```

---

### Task 2: Update entrance animation timing (ease-decelerate group)

All `leadero-fade-in`, `leadero-message-fade-in`, `leadero-session-slide-in`, `leadero-slide-in-right`, `leadero-menu-in`, `leadero-dialog-fade-in` declarations.

**Files:**
- Modify: `leadero-agent.css` (2 declarations)
- Modify: `leadero-shared.css` (1 declaration)
- Modify: `leadero-utilities.css` (5 declarations: fade-in x4, menu-in x1)
- Modify: `leadero-timeline.css` (2 declarations: message-fade-in, fade-in)
- Modify: `leadero-sidebar.css` (1 declaration)
- Modify: `leadero-layout.css` (1 declaration)
- Modify: `leadero-cards.css` (1 declaration)
- Modify: `leadero-brain.css` (1 declaration)

For each file, replace `ease-out` with `var(--ease-decelerate)` and `ease` with `var(--ease-decelerate)` in the animation declarations listed below:

- [ ] **Step 1: Update leadero-agent.css**

Line 20: `animation: leadero-fade-in 0.2s ease-out;` → `animation: leadero-fade-in 0.2s var(--ease-decelerate);`
Line 255: `animation: leadero-fade-in 0.2s ease-out;` → `animation: leadero-fade-in 0.2s var(--ease-decelerate);`

- [ ] **Step 2: Update leadero-shared.css**

Line 196: `animation: leadero-dialog-fade-in 0.12s ease-out;` → `animation: leadero-dialog-fade-in 0.12s var(--ease-decelerate);`

- [ ] **Step 3: Update leadero-utilities.css (entrance group only)**

Line 185: `ease-out` → `var(--ease-decelerate)`
Line 217: `ease-out` → `var(--ease-decelerate)`
Line 312: `ease-out` → `var(--ease-decelerate)`
Line 352: `ease-out` → `var(--ease-decelerate)`
Line 400: `animation: leadero-menu-in 0.12s ease-out;` → `animation: leadero-menu-in 0.12s var(--ease-decelerate);`
Line 985: `animation: leadero-slide-in-right 0.2s ease-out;` → `animation: leadero-slide-in-right 0.2s var(--ease-decelerate);`
Line 988: `animation: leadero-slide-in-right 0.2s ease-out;` → `animation: leadero-slide-in-right 0.2s var(--ease-decelerate);`
Line 991: `ease-out` → `var(--ease-decelerate)`

Note: Lines 493 (drag-pulse) and 86 (search-highlight) and 138 (cursor-blink) are loop/pulse — do NOT change these.

- [ ] **Step 4: Update leadero-timeline.css**

Line 77: `animation: leadero-message-fade-in 0.2s ease;` → `animation: leadero-message-fade-in 0.2s var(--ease-decelerate);`
Line 479: `animation: leadero-fade-in 0.2s ease-out;` → `animation: leadero-fade-in 0.2s var(--ease-decelerate);`

Note: Lines 373 (shimmer) and 502 (live-pulse) are loop/pulse — do NOT change.

- [ ] **Step 5: Update leadero-sidebar.css**

Line 87: `animation: leadero-session-slide-in 0.2s ease;` → `animation: leadero-session-slide-in 0.2s var(--ease-decelerate);`

- [ ] **Step 6: Update leadero-layout.css**

Line 136: `animation: leadero-fade-in 0.15s ease;` → `animation: leadero-fade-in 0.15s var(--ease-decelerate);`

- [ ] **Step 7: Update leadero-cards.css**

Line 41: `animation: leadero-fade-in 0.2s ease-out;` → `animation: leadero-fade-in 0.2s var(--ease-decelerate);`

- [ ] **Step 8: Update leadero-brain.css**

Line 372: `animation: leadero-fade-in 0.12s ease-out;` → `animation: leadero-fade-in 0.12s var(--ease-decelerate);`

- [ ] **Step 9: Commit**

```bash
git add addon/content/chat/react/leadero-agent.css addon/content/chat/react/leadero-shared.css addon/content/chat/react/leadero-utilities.css addon/content/chat/react/leadero-timeline.css addon/content/chat/react/leadero-sidebar.css addon/content/chat/react/leadero-layout.css addon/content/chat/react/leadero-cards.css addon/content/chat/react/leadero-brain.css
git commit -m "feat(motion): apply decelerate easing to entrance animations"
```

---

### Task 3: Update micro-interaction animation timing (ease-spring group)

All `leadero-tooltip-in`, `leadero-toast-in`, `leadero-chip-in`, `leadero-attachment-in`, `leadero-cmd-suggest-in`, `leadero-accordion-in` declarations.

**Files:**
- Modify: `leadero-header.css` (1 declaration)
- Modify: `leadero-input.css` (9 declarations)

- [ ] **Step 1: Update leadero-header.css**

Line 334: `animation: leadero-tooltip-in 0.2s ease-in-out forwards;` → `animation: leadero-tooltip-in 0.2s var(--ease-spring) forwards;`

- [ ] **Step 2: Update leadero-input.css**

Line 22: `animation: leadero-toast-in var(--transition-normal) ease-out;` → `animation: leadero-toast-in var(--transition-spring);`
Line 138: `animation: leadero-accordion-in 0.15s ease-out;` → `animation: leadero-accordion-in 0.15s var(--ease-spring);`
Line 222: `animation: leadero-chip-in 0.15s ease-out;` → `animation: leadero-chip-in 0.15s var(--ease-spring);`
Line 363: `animation: leadero-attachment-in 0.2s ease-out;` → `animation: leadero-attachment-in 0.2s var(--ease-spring);`
Line 411: `animation: leadero-attachment-in 0.2s ease-out, leadero-quote-pulse 0.8s ease-out 0.2s;` → `animation: leadero-attachment-in 0.2s var(--ease-spring), leadero-quote-pulse 0.8s ease-out 0.2s;`
Line 422: `animation: leadero-attachment-in 0.2s ease-out;` → `animation: leadero-attachment-in 0.2s var(--ease-spring);`
Line 469: `animation: leadero-cmd-suggest-in 0.3s ease-out;` → `animation: leadero-cmd-suggest-in 0.3s var(--ease-spring);`

Note: Lines with only `leadero-fade-in` in this file (106, 197, 235) were already handled in Task 2. Lines 342/348 (send-glow) and 405 (quote-pulse) are loop/pulse — do NOT change.

- [ ] **Step 3: Commit**

```bash
git add addon/content/chat/react/leadero-header.css addon/content/chat/react/leadero-input.css
git commit -m "feat(motion): apply spring easing to micro-interaction animations"
```

---

### Task 4: Build verification

- [ ] **Step 1: Run full build**

Run: `npm run build`
Expected: Build succeeds with no errors.

- [ ] **Step 2: Verify built CSS contains new tokens**

Check the built `leadero-tokens.css` in the build output contains:
- `--ease-decelerate: cubic-bezier(0.05, 0.7, 0.1, 1);`
- `--shadow-sm: 0 1px 6px rgba(0,0,0,0.06);`
- At least one `var(--ease-decelerate)` reference in component CSS

- [ ] **Step 3: Final commit (if any remaining changes)**

```bash
git add -A
git commit -m "chore: build verification for easing and shadow update"
```
