# Tool Approval Bypass Mode Design

Date: 2026-06-20

## Summary

Add user-configurable tool approval bypass settings: a global toggle to skip all tool confirmations, and an optional whitelist mode to bypass only selected tools.

## Data Layer

### New Preference Keys

| Key | Type | Default | Purpose |
|---|---|---|---|
| `security.bypassMode` | boolean | false | Global bypass toggle |
| `security.bypassWhitelist` | string (JSON) | `"[]"` | Tool IDs to bypass (empty = bypass all) |

### Behavior Rules

- `bypassMode = false`: existing behavior, no changes
- `bypassMode = true` + empty whitelist: **all tools** (including ALWAYS_CONFIRM) skip confirmation
- `bypassMode = true` + non-empty whitelist: **only whitelisted tools** skip confirmation

## Core Logic

### PermissionManager Short-Circuit

In `src/core/security/PermissionManager.ts`, at the very top of `checkToolApproval()` (before the existing 6-step decision chain), add:

```typescript
if (getPref('security.bypassMode') ?? false) {
  const whitelistRaw = getPref('security.bypassWhitelist') ?? '[]';
  const whitelist = new Set(safeJsonParse(whitelistRaw, []));
  if (whitelist.size === 0 || whitelist.has(skillId)) {
    return true;
  }
  // bypass ON but not in whitelist → fall through to normal decision chain
}
```

- Reads prefs in real-time (no caching), consistent with existing `autoApproveReadOps` pattern
- Zero performance overhead: short-circuit return avoids entire decision chain
- `execute-code` shell command checks in `PromptToolExecutor.ts:132` remain independent

### Files Modified

| File | Change |
|---|---|
| `src/core/security/PermissionManager.ts` | Add bypass short-circuit at top of `checkToolApproval()` |

## Settings UI

### Location

New **"Tool Approval"** groupbox in the `automation` category, below Code Execution group.

### Layout

```
┌─ Tool Approval ─────────────────────────────────┐
│ ☐ Bypass Tool Approval                            │
│   Warning: all tools execute without confirmation │
│                                                    │
│ Mode (shown when bypass ON):                      │
│   ○ Bypass All                                    │
│   ○ Custom Whitelist                              │
│                                                    │
│ [Tool list - visible in Custom Whitelist mode]   │
│   ☑ search-papers        Search Papers             │
│   ☐ create-note          Create Note              │
│   ...                                              │
└────────────────────────────────────────────────────┘
```

### Implementation

- **Bypass toggle**: declarative `<input type="checkbox">` with `preference="..."` attribute
- **Mode radio**: two `<radio>` elements, imperative JS binding
- **Tool list**: reuse `prefTools.ts` richlistitem + checkbox pattern, grouped by category
- **Cascade gating**: bypass OFF disables whitelist area; "Bypass All" disables tool list

### New Module

`src/modules/prefs/prefToolApproval.ts` — keeps under 500 lines.

### 6 Standard Places for Each New Pref

1. `addon/prefs.js` — default value registration
2. `typings/prefs.d.ts` — type declaration
3. `addon/content/preferences.xhtml` — UI markup
4. `addon/locale/{en-US,zh-CN,zh-TW}/preferences.ftl` — i18n strings
5. `typings/i10n.d.ts` — StringKey union
6. `src/modules/prefs/prefToolApproval.ts` — module logic

## Chat UI Feedback

When bypass mode is active, show a status indicator in the chat UI:

- Read pref from iframe via `prefsGetDynamic('security.bypassMode')`
- Display "🔓 Bypass Mode" badge near the message input area
- Alert user visually that confirmations are being skipped

## Safety

- First-time enable triggers `Services.prompt.confirm` warning dialog
- `PromptToolExecutor.ts` shell command permission checks remain independent (OS-level execution)
- No caching of bypass state — reads pref each time to avoid stale state

## Out of Scope

- Per-agent bypass configuration (exists separately via `AgentConfig.permissions.autoApprove`)
- Pipeline bypass changes (already auto-approves via `onToolApproval` callback)
- React-side preference editing (settings live in XUL preferences panel)
