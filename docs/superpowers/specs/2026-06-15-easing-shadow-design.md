# Easing Curves & Soft-Focus Shadow System

**Date**: 2026-06-15
**Scope**: Global CSS token layer — all panels, dialogs, menus, components

## Problem

All current transitions use browser-default `ease`/`ease-out`, and all shadows use tight blur + high opacity, producing hard-edged, mechanical-feeling visuals that don't match Leadero's book-like, academic aesthetic.

## Solution

Extend `leadero-tokens.css` with a 3-tier custom easing system and rewrite the 4-level shadow tokens with soft-focus values. Update all `@keyframes` animation timing to reference the new easing tokens. No new files, no JS libraries.

## Design

### 1. Easing Curves

Three custom cubic-bezier curves replacing all default easing:

| Token | Value | Purpose |
|-------|-------|---------|
| `--ease-decelerate` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | Element entrance — fast start, soft landing |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | General interaction — Material-style deceleration |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Micro-interaction — slight overshoot for liveliness |

Updated transition tokens:

```css
--transition-instant: 0.05s var(--ease-standard);
--transition-fast: 0.12s var(--ease-decelerate);
--transition-normal: 0.2s var(--ease-decelerate);
--transition-spring: 0.35s var(--ease-spring);
```

### 2. Shadow Tokens (Soft-Focus)

Larger blur radius + lower opacity = wider, more transparent shadow resembling natural paper shadow under ambient light.

| Token | Old Value | New Value |
|-------|-----------|-----------|
| `--shadow-sm` | `0 1px 3px rgba(0,0,0,0.08)` | `0 1px 6px rgba(0,0,0,0.06)` |
| `--shadow-md` | `0 2px 8px rgba(0,0,0,0.10)` | `0 2px 12px rgba(0,0,0,0.07)` |
| `--shadow-lg` | `0 4px 16px rgba(0,0,0,0.12)` | `0 4px 24px rgba(0,0,0,0.09)` |
| `--shadow-panel` | `-4px 0 20px rgba(0,0,0,0.12)` | `-4px 0 32px rgba(0,0,0,0.08)` |

### 3. @keyframes Animation Mapping

Entrance animations (→ `--ease-decelerate`):
- `leadero-fade-in`
- `leadero-message-fade-in`
- `leadero-session-slide-in`
- `leadero-slide-in-right`
- `leadero-menu-in`
- `leadero-dialog-fade-in`

Micro-interactions (→ `--ease-spring`):
- `leadero-tooltip-in`
- `leadero-toast-in`
- `leadero-chip-in`
- `leadero-attachment-in`
- `leadero-cmd-suggest-in`
- `leadero-accordion-in`

Unchanged (loop/pulse animations keep `linear` or `ease-in-out`):
- `leadero-spin`, `leadero-shimmer`, `leadero-cursor-blink`, `leadero-drag-pulse`, `leadero-live-pulse`, `leadero-send-glow`, `leadero-send-glow-steer`, `leadero-quote-pulse`, `leadero-search-highlight`, `discovery-mining-pulse`, `profile-pulse`

## Files Modified

- `addon/content/chat/react/leadero-tokens.css` — new easing + shadow token definitions
- `addon/content/chat/react/leadero-timeline.css` — animation timing (fade-in, message-fade-in, shimmer, live-pulse)
- `addon/content/chat/react/leadero-sidebar.css` — animation timing (session-slide-in)
- `addon/content/chat/react/leadero-utilities.css` — animation timing (menu-in, slide-in-right, drag-pulse, search-highlight, cursor-blink)
- `addon/content/chat/react/leadero-shared.css` — animation timing (dialog-fade-in)
- `addon/content/chat/react/leadero-header.css` — animation timing (tooltip-in)
- `addon/content/chat/react/leadero-input.css` — animation timing (toast-in, accordion-in, chip-in, attachment-in, cmd-suggest-in, send-glow, send-glow-steer, quote-pulse)
- `addon/content/chat/react/leadero-discovery.css` — animation timing (discovery-mining-pulse)
- `addon/content/chat/react/leadero-usage.css` — animation timing (profile-pulse)

No new files created. No deleted files.

## Constraints

- All changes are CSS-only; no JS runtime cost
- Backward-compatible: only easing curves and shadow values change, no layout shifts
- Dark mode: shadows use `rgba(0,0,0,...)` which adapts to any background
