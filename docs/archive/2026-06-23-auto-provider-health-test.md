# Auto Provider Health Test Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove manual per-provider test buttons from preferences UI; instead, automatically run provider health checks in the background when the settings dialog closes after API key changes.

**Architecture:** The preferences panel currently has academic/patent groups with per-provider "Test" buttons and a "Test All" button. These are replaced by: (1) a dirty-tracking mechanism on `addon.data.prefs` that marks when API keys change, (2) an `unload` handler on the prefs panel that fires `runAllTests()` on `ProviderHealthChecker` only when dirty, (3) deletion of all UI test button elements and their CSS/bindings/i18n keys.

**Tech Stack:** TypeScript, XUL/XHTML, FTL (Fluent), CSS

---

### Task 1: Remove test buttons from preferences.xhtml (Academic + Patent groups)

**Files:**
- Modify: `addon/content/preferences.xhtml:902-938` (academic group)
- Modify: `addon/content/preferences.xhtml:1013-1049` (patent group)

- [ ] **Step 1: Remove academic provider-test-bar and provider-test-grid (lines 902-938)**

Delete the entire `<html:div class="provider-test-bar">` through the closing `</html:div>` of `provider-test-grid` (lines 902-938). This removes:
- The "Test All Connections" button
- 5 per-provider "Test" buttons (CORE, Semantic Scholar, Dimensions, PubMed, GitHub)
- All associated status/message spans

The resulting code should end with the GitHub token `</html:input>` on line 900-901 followed directly by `</html:div>` (the form-grid closing tag).

- [ ] **Step 2: Remove patent provider-test-bar and provider-test-grid (lines 1013-1049)**

Delete the entire `<html:div class="provider-test-bar">` through the closing `</html:div>` of `provider-test-grid` (lines 1013-1049). This removes:
- The "Test All Connections" button
- 5 per-provider "Test" buttons (USPTO ODP, EPO OPS, Lens.org, PQAI, KIPRIS)
- All associated status/message spans

The resulting code should end with the KIPRIS API key `</html:input>` on line 1010-1011 followed directly by `</html:div>`.

- [ ] **Step 3: Verify no remaining data-test-provider or data-test-all attributes**

Run: `grep -n 'data-test-provider\|data-test-all' addon/content/preferences.xhtml`
Expected: No matches (these were the only two locations)

- [ ] **Step 4: Commit**

```bash
git add addon/content/preferences.xhtml
git commit -m "chore(prefs): remove manual provider test buttons from academic/patent groups"
```

---

### Task 2: Delete prefProviderTest.ts and remove its import

**Files:**
- Delete: `src/modules/prefs/prefProviderTest.ts`
- Modify: `src/modules/prefs/prefApiKeys.ts:5,162-166`

- [ ] **Step 1: Remove import and binding calls from prefApiKeys.ts**

In `src/modules/prefs/prefApiKeys.ts`:

1. Remove line 5: `import { bindProviderTestButtons } from "./prefProviderTest";`
2. Remove lines 162-166 (the for loop that calls bindProviderTestButtons):
```typescript
  // ── Provider test buttons (academic + patent) ──
  for (const cat of ["academic", "patent"] as const) {
    const groupContent = doc.querySelector(`[data-api-group-content="${cat}"]`) as HTMLElement | null;
    if (groupContent) bindProviderTestButtons(doc, cat, groupContent);
  }
```

- [ ] **Step 2: Delete prefProviderTest.ts**

Delete file: `src/modules/prefs/prefProviderTest.ts`

- [ ] **Step 3: Verify no remaining imports of prefProviderTest**

Run: `grep -rn 'prefProviderTest' src/`
Expected: No matches

- [ ] **Step 4: Commit**

```bash
git add src/modules/prefs/prefApiKeys.ts
git rm src/modules/prefs/prefProviderTest.ts
git commit -m "chore(prefs): delete prefProviderTest.ts and remove its bindings"
```

---

### Task 3: Remove provider-test CSS rules

**Files:**
- Modify: `addon/content/css/preferences.css:540-562`

- [ ] **Step 1: Remove the Provider Test Grid CSS block (lines 540-562)**

Delete lines 540-562 which contain:
```css
/* ========== Provider Test Grid ========== */
.provider-test-bar { ... }
.provider-test-grid { ... }
.provider-test-row { ... }
.provider-test-row .provider-name { ... }
```

Note: Keep the `.connection-status` and `.connection-message` rules (lines 522-538, 563) — they are still used by the AI provider test button (`prefProviderConnection.ts`), embedding test, backup progress, and many other UI elements.

- [ ] **Step 2: Commit**

```bash
git add addon/content/css/preferences.css
git commit -m "chore(css): remove provider-test-grid styles (no longer needed)"
```

---

### Task 4: Remove unused i18n keys

**Files:**
- Modify: `addon/locale/en-US/preferences.ftl:727-729`
- Modify: `addon/locale/zh-CN/preferences.ftl:727-729`
- Modify: `addon/locale/zh-TW/preferences.ftl:726-728`
- Modify: `typings/i10n.d.ts:1193-1195`

Note: `pref-provider-testing` (FTL lines 377/378/356) is defined but NOT used anywhere in TS code. However, it may be used in XHTML — check before removing. Since we removed the provider-test-bar which is the only UI using it, it is safe to remove.

- [ ] **Step 1: Remove i18n keys from en-US/preferences.ftl**

Delete lines 727-729:
```ftl
# ── Provider connectivity tests ──
pref-provider-test-all = Test All Connections
pref-provider-test-single = Test
```

Also delete line 377:
```ftl
pref-provider-testing = Testing...
```

- [ ] **Step 2: Remove i18n keys from zh-CN/preferences.ftl**

Delete lines 727-729:
```ftl
# ── Provider 连通性测试 ──
pref-provider-test-all = 测试所有连接
pref-provider-test-single = 测试
```

Also delete line 378:
```ftl
pref-provider-testing = 测试中...
```

- [ ] **Step 3: Remove i18n keys from zh-TW/preferences.ftl**

Delete lines 726-728:
```ftl
# ── Provider 連線測試 ──
pref-provider-test-all = 測試所有連線
pref-provider-test-single = 測試
```

Also delete line 356:
```ftl
pref-provider-testing = 測試中...
```

- [ ] **Step 4: Remove type definitions from i10n.d.ts**

Delete lines 1193-1195:
```typescript
  | 'pref-provider-test-all'
  | 'pref-provider-test-single'
  | 'pref-provider-testing'
```

- [ ] **Step 5: Verify no remaining references**

Run: `grep -rn 'pref-provider-test-all\|pref-provider-test-single\|pref-provider-testing' addon/ typings/ src/`
Expected: No matches

- [ ] **Step 6: Commit**

```bash
git add addon/locale/en-US/preferences.ftl addon/locale/zh-CN/preferences.ftl addon/locale/zh-TW/preferences.ftl typings/i10n.d.ts
git commit -m "chore(i18n): remove unused provider-test i18n keys and type definitions"
```

---

### Task 5: Add dirty-tracking and auto health check on prefs close

**Files:**
- Modify: `addon/content/preferences.xhtml:5-6` (add onunload handler)
- Modify: `src/modules/preferenceScript.ts:21-29` (add dirty field)
- Modify: `src/modules/prefs/prefApiKeys.ts:68-73,137-166` (mark dirty on change)
- Modify: `src/hooks/prefsEventHandler.ts:15-30` (add "close" case)

- [ ] **Step 1: Add `_dirty` field to `addon.data.prefs`**

In `src/modules/preferenceScript.ts`, modify the prefs data initialization (lines 21-29):

Change:
```typescript
  if (!addon.data.prefs) {
    addon.data.prefs = {
      window: _window,
      columns: [],
      rows: [],
    };
```

To:
```typescript
  if (!addon.data.prefs) {
    addon.data.prefs = {
      window: _window,
      columns: [],
      rows: [],
      _healthDirty: false,
    };
```

And after the else branch (line 28-29), add:
```typescript
  } else {
    addon.data.prefs.window = _window;
    addon.data.prefs._healthDirty = false; // Reset on each panel open
  }
```

- [ ] **Step 2: Add onunload handler to preferences.xhtml**

In `addon/content/preferences.xhtml`, modify the root `<vbox>` tag (lines 5-6):

Change:
```xml
<vbox id="leadero-prefs-container"
  onload="Zotero.__addonInstance__.hooks.onPrefsEvent('load', { window });">
```

To:
```xml
<vbox id="leadero-prefs-container"
  onload="Zotero.__addonInstance__.hooks.onPrefsEvent('load', { window });"
  onunload="Zotero.__addonInstance__.hooks.onPrefsEvent('unload', { window });">
```

- [ ] **Step 3: Add "unload" case in prefsEventHandler.ts**

In `src/hooks/prefsEventHandler.ts`, add a new case after the `case "load"` block (after line 30):

```typescript
    case "unload": {
      // Auto-run provider health checks if any API key changed while prefs was open
      if (addon.data.prefs?._healthDirty) {
        addon.data.prefs._healthDirty = false;
        import("../core/search/ProviderHealthChecker").then(({ default: hc }) => {
          hc.runAllTests().catch((e) => {
            Zotero.debug("[Leadero] auto health check on prefs close failed: " + e);
          });
        });
      }
      addon.data.prefs = undefined;
      break;
    }
```

- [ ] **Step 4: Mark dirty when API key fields change**

In `src/modules/prefs/prefApiKeys.ts`, modify the `bindApiKeyField` function to mark dirty when any API key changes:

Change the function from:
```typescript
function bindApiKeyField(doc: Document, elementId: string, prefKey: string) {
  const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;
  input.value = (getPrefDynamic(prefKey) as string) || "";
  input.addEventListener("change", () => setPrefDynamic(prefKey, input.value));
}
```

To:
```typescript
function bindApiKeyField(doc: Document, elementId: string, prefKey: string) {
  const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;
  input.value = (getPrefDynamic(prefKey) as string) || "";
  input.addEventListener("change", () => {
    setPrefDynamic(prefKey, input.value);
    if (addon.data.prefs) addon.data.prefs._healthDirty = true;
  });
}
```

- [ ] **Step 5: Also mark dirty for TDM fields (they clear PDF cache on change, health should also re-check)**

The TDM binding (lines 148-157 in prefApiKeys.ts) already has its own change handler. Add dirty marking there too:

Change line 155:
```typescript
    input.addEventListener("change", () => setPrefDynamic(prefKey, input.value));
```

To:
```typescript
    input.addEventListener("change", () => {
      setPrefDynamic(prefKey, input.value);
      if (addon.data.prefs) addon.data.prefs._healthDirty = true;
    });
```

- [ ] **Step 6: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 7: Commit**

```bash
git add addon/content/preferences.xhtml src/modules/preferenceScript.ts src/hooks/prefsEventHandler.ts src/modules/prefs/prefApiKeys.ts
git commit -m "feat(prefs): auto-run provider health checks on settings close when API keys changed"
```

---

### Task 6: Clean up unused export in ProviderHealthChecker

**Files:**
- Modify: `src/core/search/ProviderHealthChecker.ts`

- [ ] **Step 1: Evaluate unused methods**

The following methods on `providerHealthChecker` are no longer called after Task 2:
- `runSingleTest(id)` — was only called from deleted `prefProviderTest.ts`
- `getTestConfig(id)` — was only used by `runSingleTest` internally
- `getProvidersByCategory(category)` — was only used by deleted UI code

However, `runSingleTest` and `getTestConfig` are reasonable utility methods. Check if they're referenced anywhere else:

Run: `grep -rn 'runSingleTest\|getTestConfig\|getProvidersByCategory' src/`
Expected: Only matches in ProviderHealthChecker.ts itself.

Decision: Remove these three methods. Keep `invalidateStatus` even though it's currently unused — it's a clean API for future use and only 3 lines.

- [ ] **Step 2: Remove `runSingleTest` method (lines 387-414)**

Delete the `runSingleTest` method and the `_pending` Map field (line 359). Also remove `getTestConfig` (lines 426-428) and `getProvidersByCategory` (lines 431-433).

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/core/search/ProviderHealthChecker.ts
git commit -m "chore(health): remove unused runSingleTest/getTestConfig/getProvidersByCategory"
```

---

## Self-Review

### Spec coverage
- [x] Remove manual test buttons from academic group — Task 1
- [x] Remove manual test buttons from patent group — Task 1
- [x] Delete prefProviderTest.ts — Task 2
- [x] Remove provider-test CSS — Task 3
- [x] Remove i18n keys (3 locales + type defs) — Task 4
- [x] Auto-run health checks on settings close — Task 5
- [x] Only trigger when API keys actually changed — Task 5 (dirty flag)
- [x] Clean up dead code in ProviderHealthChecker — Task 6

### Placeholder scan
- [x] All code blocks contain actual content
- [x] All line numbers verified against source
- [x] No TBD/TODO items

### Type consistency
- [x] `addon.data.prefs._healthDirty` consistently typed as `boolean`
- [x] `prefProviderTest` references fully cleaned up across all files
- [x] i18n keys in FTL match i10n.d.ts union type entries
