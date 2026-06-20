import { getString } from "../../utils/locale";
import { getPref, setPref } from "../../utils/prefs";
import ToolManager from "../../core/tool/ToolManager";
import { PREFIX, NULL_WIN, safeJsonParse, createXUL } from "./prefUtils";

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
  const warningContainer = doc.getElementById(`${PREFIX}-bypass-warning-container`) as HTMLElement | null;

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
    if (warningContainer) {
      warningContainer.style.display = enabled ? "" : "none";
    }
  };
  bypassCheckbox.addEventListener("change", () => {
    if (bypassCheckbox.checked) {
      // Enabling Bypass Mode is a destructive action — require explicit confirm
      const confirmed = Services.prompt.confirm(
        NULL_WIN,
        "Leadero",
        getString("pref-tool-approval-enable-confirm" as any),
      );
      if (!confirmed) {
        bypassCheckbox.checked = false;
        return;
      }
      // First-time enable with empty whitelist: default to safe "Custom Whitelist"
      // (empty list = nothing bypassed). User must explicitly opt into "Bypass All".
      if (currentWhitelist.length === 0 && radioWhitelist) {
        radioWhitelist.checked = true;
        if (radioAll) radioAll.checked = false;
        setPref("security.bypassWhitelist", "[]");
        updateBypassWhitelistList(doc);
      }
    }
    updateOptionsState();
  });
  updateOptionsState();

  // Radio button handlers
  const handleRadioChange = () => {
    if (radioAll?.checked) {
      setPref("security.bypassWhitelist", "[]");
      updateBypassWhitelistList(doc);
    } else if (radioWhitelist?.checked) {
      // Start with empty whitelist — user must actively select tools to bypass.
      // (Empty list under "Custom Whitelist" = nothing bypassed, safe default.)
      setPref("security.bypassWhitelist", "[]");
      updateBypassWhitelistList(doc);
    }
  };

  if (radioAll) radioAll.addEventListener("change", handleRadioChange);
  if (radioWhitelist) radioWhitelist.addEventListener("change", handleRadioChange);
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
