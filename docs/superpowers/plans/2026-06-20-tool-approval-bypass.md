# Tool Approval Bypass Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a user-configurable bypass mode that skips tool approval confirmations, with optional whitelist support.

**Architecture:** PermissionManager receives a bypass short-circuit at the top of `checkToolApproval()`. Two new preferences (`security.bypassMode`, `security.bypassWhitelist`) drive the behavior. A new XUL preferences groupbox provides the UI in the automation category.

**Tech Stack:** TypeScript, XUL preferences panel, Zotero prefs API

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `addon/prefs.js` | Modify | Register default values for 2 new prefs |
| `typings/prefs.d.ts` | Modify | Add 2 entries to `PluginPrefsMap` |
| `addon/content/preferences.xhtml` | Modify | Add Tool Approval groupbox after Code Execution |
| `addon/locale/en-US/preferences.ftl` | Modify | Add i18n strings |
| `addon/locale/zh-CN/preferences.ftl` | Modify | Add i18n strings |
| `addon/locale/zh-TW/preferences.ftl` | Modify | Add i18n strings |
| `typings/i10n.d.ts` | Modify | Add StringKey entries |
| `src/modules/prefs/prefToolApproval.ts` | Create | UI logic for Tool Approval groupbox |
| `src/modules/preferenceScript.ts` | Modify | Register new module in `safeInit` |
| `src/core/security/PermissionManager.ts` | Modify | Add bypass short-circuit |

---

### Task 1: Register Default Preference Values

**Files:**
- Modify: `addon/prefs.js:139`
- Modify: `typings/prefs.d.ts:95`

- [ ] **Step 1: Add default values in `addon/prefs.js`**

After line 139 (`pref("security.autoApproveReadOps", true);`), add:

```javascript
// Tool Approval Bypass
pref("security.bypassMode", false);
pref("security.bypassWhitelist", "[]");
```

- [ ] **Step 2: Add type declarations in `typings/prefs.d.ts`**

After line 95 (`"security.autoApproveReadOps": boolean;`), add:

```typescript
"security.bypassMode": boolean;
"security.bypassWhitelist": string;
```

- [ ] **Step 3: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add addon/prefs.js typings/prefs.d.ts
git commit -m "feat: register bypass mode preference defaults and types"
```

---

### Task 2: Add i18n Strings

**Files:**
- Modify: `addon/locale/en-US/preferences.ftl` (after `pref-code-exec-max-output` line ~595)
- Modify: `addon/locale/zh-CN/preferences.ftl` (after `pref-code-exec-max-output` line ~595)
- Modify: `addon/locale/zh-TW/preferences.ftl` (after `pref-code-exec-max-output` line ~595)
- Modify: `typings/i10n.d.ts:1029` (after `pref-code-exec-title`)

- [ ] **Step 1: Add en-US strings in `preferences.ftl`**

After `pref-code-exec-max-output = Max Output Length`, add:

```ftl
pref-tool-approval-title = Tool Approval
pref-tool-approval-desc = Configure tool call confirmation behavior. When bypass is enabled, selected tools will execute without requiring user confirmation.
pref-tool-approval-bypass-label = Bypass Tool Approval
pref-tool-approval-bypass-warning = Warning: enabling this will skip all confirmation dialogs for the selected tools.
pref-tool-approval-mode-all = Bypass All
pref-tool-approval-mode-whitelist = Custom Whitelist
pref-tool-approval-whitelist-desc = Select which tools should bypass confirmation when Bypass Mode is active.
```

- [ ] **Step 2: Add zh-CN strings in `preferences.ftl`**

After `pref-code-exec-max-output = 最大输出长度`, add:

```ftl
pref-tool-approval-title = 工具审批
pref-tool-approval-desc = 配置工具调用的确认行为。启用跳过模式后，所选工具将无需用户确认即可执行。
pref-tool-approval-bypass-label = 跳过工具审批
pref-tool-approval-bypass-warning = 警告：启用后所选工具将跳过所有确认对话框。
pref-tool-approval-mode-all = 跳过全部
pref-tool-approval-mode-whitelist = 自定义白名单
pref-tool-approval-whitelist-desc = 选择在跳过模式下哪些工具无需确认即可执行。
```

- [ ] **Step 3: Add zh-TW strings in `preferences.ftl`**

After `pref-code-exec-max-output = 最大輸出長度`, add:

```ftl
pref-tool-approval-title = 工具審批
pref-tool-approval-desc = 配置工具調用的確認行為。啟用跳過模式後，所選工具將無需使用者確認即可執行。
pref-tool-approval-bypass-label = 跳過工具審批
pref-tool-approval-bypass-warning = 警告：啟用後所選工具將跳過所有確認對話方塊。
pref-tool-approval-mode-all = 跳過全部
pref-tool-approval-mode-whitelist = 自訂白名單
pref-tool-approval-whitelist-desc = 選擇在跳過模式下哪些工具無需確認即可執行。
```

- [ ] **Step 4: Add StringKey entries in `typings/i10n.d.ts`**

After line 1030 (`| 'pref-code-exec-title'`), add:

```typescript
  | 'pref-tool-approval-title'
  | 'pref-tool-approval-desc'
  | 'pref-tool-approval-bypass-label'
  | 'pref-tool-approval-bypass-warning'
  | 'pref-tool-approval-mode-all'
  | 'pref-tool-approval-mode-whitelist'
  | 'pref-tool-approval-whitelist-desc'
```

- [ ] **Step 5: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add addon/locale/en-US/preferences.ftl addon/locale/zh-CN/preferences.ftl addon/locale/zh-TW/preferences.ftl typings/i10n.d.ts
git commit -m "feat: add i18n strings for tool approval bypass settings"
```

---

### Task 3: Add UI Markup in Preferences XUL

**Files:**
- Modify: `addon/content/preferences.xhtml:1246` (after Code Execution groupbox closing tag)

- [ ] **Step 1: Add Tool Approval groupbox**

After the Code Execution `</groupbox>` (line 1246), before `</html:div>` (line 1248), add:

```xml
    <!-- ==================== Tool Approval ==================== -->
    <groupbox aria-label="Tool Approval">
      <label><html:h2 class="groupbox-title" data-l10n-id="pref-tool-approval-title"></html:h2></label>
      <description class="pref-description" data-l10n-id="pref-tool-approval-desc"></description>

      <html:div class="form-grid">
        <html:label class="pref-checkbox">
          <html:input type="checkbox" id="zotero-prefpane-__addonRef__-bypass-mode"
            preference="extensions.zotero.leadero.security.bypassMode" />
          <html:span data-l10n-id="pref-tool-approval-bypass-label"></html:span>
        </html:label>
      </html:div>

      <html:div id="zotero-prefpane-__addonRef__-bypass-options" style="margin-top: 4px;">
        <html:div class="form-grid" style="margin-bottom: 4px;">
          <html:label class="pref-radio">
            <html:input type="radio" name="__addonRef__-bypass-mode-radio" id="zotero-prefpane-__addonRef__-bypass-mode-all" value="all" />
            <html:span data-l10n-id="pref-tool-approval-mode-all"></html:span>
          </html:label>
        </html:div>
        <html:div class="form-grid">
          <html:label class="pref-radio">
            <html:input type="radio" name="__addonRef__-bypass-mode-radio" id="zotero-prefpane-__addonRef__-bypass-mode-whitelist" value="whitelist" />
            <html:span data-l10n-id="pref-tool-approval-mode-whitelist"></html:span>
          </html:label>
        </html:div>
        <html:div class="form-grid" style="margin-top: 4px;">
          <description style="font-size: 12px; color: var(--fill-secondary);" data-l10n-id="pref-tool-approval-whitelist-desc"></description>
        </html:div>
        <html:input type="text"
          id="zotero-prefpane-__addonRef__-bypass-filter"
          class="pref-list-filter" data-filter-target="zotero-prefpane-__addonRef__-bypass-whitelist-list"
          data-l10n-id="prefs-filter-placeholder" />
        <richlistbox id="zotero-prefpane-__addonRef__-bypass-whitelist-list" flex="1" style="height: 200px;" />
      </html:div>
    </groupbox>
```

- [ ] **Step 2: Verify the XUL structure is valid**

Check: groupbox opens and closes properly, all IDs use `__addonRef__` placeholder, `data-l10n-id` references match Task 2 FTL keys.

- [ ] **Step 3: Commit**

```bash
git add addon/content/preferences.xhtml
git commit -m "feat: add Tool Approval groupbox markup in preferences"
```

---

### Task 4: Create prefToolApproval Module

**Files:**
- Create: `src/modules/prefs/prefToolApproval.ts`

This module handles:
1. Radio button state persistence (stored as `security.bypassWhitelist`: empty `[]` = "all", non-empty = "whitelist")
2. Tool whitelist list rendering (reuses `prefTools.ts` pattern)
3. Cascading disable: bypass checkbox OFF → disable entire options section

- [ ] **Step 1: Create `src/modules/prefs/prefToolApproval.ts`**

```typescript
import { getString } from "../../utils/locale";
import { getPref, setPref } from "../../utils/prefs";
import ToolManager from "../../core/tool/ToolManager";
import { PREFIX, safeJsonParse, createXUL } from "./prefUtils";

/**
 * Initialize Tool Approval preference UI:
 * - Radio buttons (Bypass All / Custom Whitelist)
 * - Whitelist tool list with checkboxes
 * - Cascading disable when bypass is off
 */
export function initToolApprovalUI(doc: Document) {
  const bypassCheckbox = doc.getElementById(`${PREFIX}-bypass-mode`) as HTMLInputElement | null;
  const optionsDiv = doc.getElementById(`${PREFIX}-bypass-options`) as HTMLElement | null;
  const radioAll = doc.getElementById(`${PREFIX}-bypass-mode-all`) as HTMLInputElement | null;
  const radioWhitelist = doc.getElementById(`${PREFIX}-bypass-mode-whitelist`) as HTMLInputElement | null;
  const filterInput = doc.getElementById(`${PREFIX}-bypass-filter`) as HTMLInputElement | null;

  if (!bypassCheckbox || !optionsDiv) return;

  // Read current whitelist to determine radio state
  const currentWhitelist: string[] = safeJsonParse<string[]>(
    (getPref("security.bypassWhitelist") as string | null) ?? "[]", [],
  );

  // Initialize radio state
  const isWhitelistMode = currentWhitelist.length > 0;
  if (radioAll) radioAll.checked = !isWhitelistMode;
  if (radioWhitelist) radioWhitelist.checked = isWhitelistMode;

  // Render whitelist list
  updateBypassWhitelistList(doc);

  // Cascading disable: bypass off → disable options
  const updateOptionsState = () => {
    const enabled = bypassCheckbox.checked;
    optionsDiv.style.opacity = enabled ? "1" : "0.5";
    optionsDiv.style.pointerEvents = enabled ? "auto" : "none";
    if (filterInput) filterInput.disabled = !enabled;
  };
  bypassCheckbox.addEventListener("change", updateOptionsState);
  updateOptionsState();

  // Radio button handlers
  const handleRadioChange = () => {
    if (radioAll?.checked) {
      setPref("security.bypassWhitelist", "[]");
      updateBypassWhitelistList(doc);
    } else if (radioWhitelist?.checked) {
      // Initialize with all write tools pre-selected
      const allTools = ToolManager.listTools().map(t => t.id);
      setPref("security.bypassWhitelist", JSON.stringify(allTools));
      updateBypassWhitelistList(doc);
    }
  };

  if (radioAll) radioAll.addEventListener("change", handleRadioChange);
  if (radioWhitelist) radioWhitelist.addEventListener("change", handleRadioChange);

  // Filter handler
  if (filterInput) {
    filterInput.addEventListener("input", () => {
      reapplyListFilter(doc, `${PREFIX}-bypass-whitelist-list`);
    });
  }
}

function updateBypassWhitelistList(doc: Document) {
  const listEl = doc.getElementById(`${PREFIX}-bypass-whitelist-list`);
  if (!listEl) return;

  // Clear existing items
  while (listEl.firstChild) {
    listEl.removeChild(listEl.firstChild);
  }

  const whitelist: string[] = safeJsonParse<string[]>(
    (getPref("security.bypassWhitelist") as string | null) ?? "[]", [],
  );
  const whitelistSet = new Set(whitelist);

  const tools = ToolManager.listTools();
  if (tools.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("prefs-no-tools-loaded");
    emptyItem.appendChild(emptyDiv);
    listEl.appendChild(emptyItem);
    return;
  }

  // Group by category (same pattern as prefTools.ts)
  const grouped = new Map<string, typeof tools>();
  for (const tool of tools) {
    const cat = tool.category || getString("pref-tools-category-other");
    if (!grouped.has(cat)) {
      grouped.set(cat, []);
    }
    grouped.get(cat)!.push(tool);
  }

  for (const [category, items] of grouped) {
    // Category header
    const headerItem = createXUL(doc, "richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerDiv = doc.createElement("div");
    headerDiv.className = "list-empty";
    headerDiv.style.fontWeight = "600";
    headerDiv.textContent = category;
    headerItem.appendChild(headerDiv);
    listEl.appendChild(headerItem);

    // Tool items
    for (const tool of items) {
      const item = createXUL(doc, "richlistitem");
      (item as any).value = tool.id;

      const wrapper = doc.createElement("div");
      wrapper.style.display = "flex";
      wrapper.style.alignItems = "center";

      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = whitelistSet.has(tool.id);
      checkbox.style.cssText = "width: 24px; margin: 0;";
      checkbox.addEventListener("change", () => {
        toggleBypassWhitelistTool(tool.id, checkbox.checked);
      });

      const nameSpan = doc.createElement("span");
      nameSpan.textContent = tool.name;
      nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

      wrapper.appendChild(checkbox);
      wrapper.appendChild(nameSpan);
      item.appendChild(wrapper);
      listEl.appendChild(item);
    }
  }
}

function toggleBypassWhitelistTool(toolId: string, checked: boolean) {
  const whitelist: string[] = safeJsonParse<string[]>(
    (getPref("security.bypassWhitelist") as string | null) ?? "[]", [],
  );
  if (checked) {
    if (!whitelist.includes(toolId)) whitelist.push(toolId);
  } else {
    const idx = whitelist.indexOf(toolId);
    if (idx >= 0) whitelist.splice(idx, 1);
  }
  setPref("security.bypassWhitelist", JSON.stringify(whitelist));
}
```

- [ ] **Step 2: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/modules/prefs/prefToolApproval.ts
git commit -m "feat: add Tool Approval preferences module"
```

---

### Task 5: Register Module in preferenceScript.ts

**Files:**
- Modify: `src/modules/preferenceScript.ts`

- [ ] **Step 1: Add import**

After line 11 (`import { getString } from "../utils/locale";`), add:

```typescript
import { initToolApprovalUI } from "./prefs/prefToolApproval";
```

- [ ] **Step 2: Add safeInit call**

After the existing `safeInit("toggle-code-exec", ...)` block (search for "code-exec-enabled" to find it), add:

```typescript
  safeInit("toolApproval", () => initToolApprovalUI(doc));
```

- [ ] **Step 3: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/modules/preferenceScript.ts
git commit -m "feat: register Tool Approval module in preferences script"
```

---

### Task 6: Implement PermissionManager Bypass Short-Circuit

**Files:**
- Modify: `src/core/security/PermissionManager.ts:166`

This is the core logic change. Add the bypass check at the very top of `checkToolApproval()`, before step 1 (ALWAYS_CONFIRM).

- [ ] **Step 1: Add bypass short-circuit**

At line 170 (right after `async checkToolApproval(` opening and before `const cacheKey = ...`), insert:

```typescript
    // 0. Bypass mode — user-configured, skips all subsequent checks
    if (getPref("security.bypassMode" as any) === true) {
      const whitelistRaw = (getPref("security.bypassWhitelist" as any) as string | null) ?? "[]";
      let parsed: string[];
      try { parsed = JSON.parse(whitelistRaw); } catch { parsed = []; }
      if (parsed.length === 0 || parsed.includes(skillId)) {
        return true;
      }
      // bypass ON but tool not in whitelist → fall through to normal decision chain
    }
```

Note: We use inline `JSON.parse` with try/catch instead of importing `safeJsonParse` from `prefUtils.ts` to avoid cross-module dependency. This is consistent with how `PermissionManager.ts` already handles JSON parsing internally (line 186).

- [ ] **Step 2: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Manual verification**

1. Open Zotero → Leadero preferences → Automation
2. Toggle "Bypass Tool Approval" ON
3. Verify options section becomes active
4. Select "Custom Whitelist" → tool list appears
5. Toggle some tools on/off
6. Start a chat → send a message that triggers a write tool
7. Verify: tools in whitelist execute without confirmation dialog
8. Verify: tools NOT in whitelist still show confirmation

- [ ] **Step 4: Commit**

```bash
git add src/core/security/PermissionManager.ts
git commit -m "feat: add bypass mode short-circuit in PermissionManager"
```

---

### Task 7: Review & Final Verification

- [ ] **Step 1: Run full build**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 2: Review all changes against spec**

Check:
- [ ] `security.bypassMode` and `security.bypassWhitelist` registered in prefs.js + prefs.d.ts
- [ ] XUL groupbox present in preferences.xhtml with correct IDs
- [ ] FTL strings in all 3 locales
- [ ] StringKey entries in i10n.d.ts
- [ ] prefToolApproval.ts module registered in preferenceScript.ts
- [ ] PermissionManager short-circuit at top of checkToolApproval()
- [ ] Bypass OFF: no change to existing behavior
- [ ] Bypass ON + empty whitelist: all tools skip confirmation
- [ ] Bypass ON + non-empty whitelist: only whitelisted tools skip

- [ ] **Step 3: Cross-module consistency check**

Verify the `reapplyListFilter` export from `prefUtils.ts` is used correctly (already exported at line 87). Verify `safeJsonParse` from `prefUtils.ts` matches the usage pattern in `prefToolApproval.ts`.

- [ ] **Step 4: Final commit (if any cleanup needed)**

```bash
git add -A
git diff --cached --check  # verify no whitespace errors
git commit -m "chore: cleanup and final review for tool approval bypass"
```
